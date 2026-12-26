// Store de visibilidade do banner de cookies (#1605).
//
// Vive fora de components/CookieConsentBanner.tsx porque é estado de módulo, não do
// componente: precisa sobreviver a remontagens e ser tocado pela ponte de clique
// pré-hidratação de index.html. Manter isso num arquivo .tsx também obrigaria o componente
// a exportar não-componentes, o que atrapalha o Fast Refresh.
import {
  type ConsentChoice,
  clearUnregisteredMarketing,
  getConsent,
  getOrCreateConsentSubject,
  hasRegisteredAdsConsent,
  markConsentRegistered,
  setConsent,
} from './consent';
import { hasAnalyticsOptOut, persistAnalyticsOptOut, writeAnalyticsOptOut } from './analytics-opt-out';
import { clearAnalyticsTrackingIdentifiers } from './marketing-tracking';
import { registerAdsConsent } from './consent-registration';
import { clearPendingRevocation, resendPendingRevocation, revokeAdsConsent } from './pending-revocation';

declare global {
  interface Window {
    // Definida pela ponte de clique pré-hidratação em index.html. Ausente quando o documento
    // não veio desse template (ex.: testes que montam o componente isolado).
    __anhangaConsentHandoff?: () => string | null;
    /** Query de campanha retirada da URL antes dos coletores, até o recibo chegar. */
    __anhangaPendingAttribution?: Record<string, string>;
  }
}

// Visibilidade do banner como store externa em vez de estado local (#1605).
//
// O banner agora é renderizado no HTML pré-renderizado, então o primeiro render do cliente
// precisa produzir exatamente o mesmo markup — ler o localStorage ali quebraria a hidratação.
// `useSyncExternalStore` resolve isso pela porta da frente: durante a hidratação o React usa
// `getServerSnapshot` (sempre "mostrar"), e só depois passa a usar `getSnapshot`, que consulta
// a escolha real. Quem já escolheu não vê flash nesse intervalo porque o par script+style
// inline do <head> (ver index.html) esconde o banner antes do primeiro paint.
let resetRequested = false;
// `dismissed` não é redundante com o localStorage: `setConsent` engole falhas de escrita
// (modo privado, storage cheio) de propósito, então só a memória garante que Aceitar/Recusar
// fecham o banner. Sem ela, a leitura de volta continuaria `null` e o overlay fixo ficaria
// impossível de dispensar exatamente para quem não consegue persistir a escolha.
let dismissed = false;
// Categorias abertas a partir do banner de primeira visita. Pelo rodapé, `resetRequested` basta.
let customizing = false;
const storeListeners = new Set<() => void>();

const notifyStore = (): void => {
  for (const listener of storeListeners) listener();
};

// Enquanto `data-cookie-consent="set"` estiver no <html>, a regra inline do <head> esconde o
// banner. Liberar o gate devolve a visibilidade ao React, que passa a ser a única fonte de
// verdade a partir daí.
export const releasePrepaintGate = (): void => {
  document.documentElement.removeAttribute('data-cookie-consent');
};

export const subscribeToBannerVisibility = (onStoreChange: () => void): (() => void) => {
  storeListeners.add(onStoreChange);
  const handleReset = () => {
    resetRequested = true;
    dismissed = false;
    // Todo reset libera o gate, não só o caminho em que o banner passou por um render
    // invisível antes. O drain de um reset bufferizado (registerConsentBannerListener, em
    // lib/consent.ts) pode acontecer no mesmo commit da hidratação, antes de o React chegar
    // a renderizar `visible=false` — aí o efeito de baixo nunca roda e a regra inline
    // continuaria escondendo um banner logicamente reaberto.
    releasePrepaintGate();
    onStoreChange();
  };
  window.addEventListener('anhanga:reset-consent', handleReset);
  return () => {
    storeListeners.delete(onStoreChange);
    window.removeEventListener('anhanga:reset-consent', handleReset);
  };
};

// `resetRequested` cobre o "Gerenciar cookies" do rodapé: a escolha continua no localStorage
// (lib/consent.ts não a apaga de propósito), então só a flag distingue "reabrir" de "já decidiu".
export const getBannerVisibility = (): boolean => {
  if (resetRequested) return true;
  if (dismissed) return false;
  if (getConsent() === 'essential') return false;
  if (hasRegisteredAdsConsent()) return false;
  // Escolha "marketing" antiga, sem recibo do ledger, volta a perguntar.
  return true;
};
// A política precisa ser legível antes da escolha, inclusive em uma nova aba.
export const getManualBannerVisibility = (): boolean => resetRequested;
export const getServerBannerVisibility = (): boolean => true;

/** Painel por categoria, em vez do aviso com Recusar/Aceitar. */
export const getPreferencesVisibility = (): boolean => resetRequested || customizing;

export const openPreferences = (): void => {
  customizing = true;
  notifyStore();
};

let consentEpoch = 0;
// Aceite desta aba ainda sem resposta. Não dá para usar a escolha do localStorage: ela
// sobrevive a um aceite abandonado no meio e bloquearia o reenvio da recusa para sempre.
let grantInFlight = false;
// O Traks já carregado não descarrega: ligar ou desligar a medição só vale num documento novo.
let analyticsReloadPending = false;

const closeBanner = (): void => {
  dismissed = true;
  resetRequested = false;
  customizing = false;
  notifyStore();
};

const reloadIfAnalyticsChanged = (): void => {
  if (!analyticsReloadPending) return;
  analyticsReloadPending = false;
  window.location.reload();
};

const handleChoice = (choice: ConsentChoice): void => {
  const epoch = ++consentEpoch;
  const openedManually = resetRequested;
  const hadMarketing = getConsent() === 'marketing';
  const occurredAt = new Date().toISOString();
  const subjectKey = getOrCreateConsentSubject();
  setConsent(choice);
  closeBanner();

  grantInFlight = choice === 'marketing';
  if (choice === 'marketing') {
    void registerAdsConsent({ action: 'grant', subjectKey, occurredAt }).then((receipt) => {
      if (epoch !== consentEpoch) return;
      grantInFlight = false;
      if (!receipt) {
        // Storage gravou "marketing" mas o ledger não confirmou: reabre.
        // Se o storage nem aceitou a escrita, getConsent() segue null e o
        // banner permanece fechado pelo flag `dismissed` (modo privado).
        if (getConsent() === 'marketing' && !hasRegisteredAdsConsent()) {
          clearUnregisteredMarketing();
          if (openedManually) resetRequested = true;
          dismissed = false;
          notifyStore();
          // Sem recarregar aqui: o painel reaberto se perderia. O próximo fechamento recarrega.
          return;
        }
        reloadIfAnalyticsChanged();
        return;
      }
      // Outra aba recusou enquanto este aceite corria: a escolha mais nova vale, e a
      // pendência dela precisa continuar guardada.
      if (getConsent() === 'marketing') {
        markConsentRegistered(receipt);
        clearPendingRevocation();
      }
      reloadIfAnalyticsChanged();
    });
    return;
  }

  revokeAdsConsent({ subjectKey, occurredAt });
  // Revogar um aceite já recarrega (index.html), depois de avisar o Zaraz. Recarregar aqui
  // atropelaria esse aviso. Nos outros casos o reload é seguro: revokeAdsConsent grava a
  // pendência antes do envio, e a próxima carga reenvia o que não foi confirmado.
  if (!hadMarketing) reloadIfAnalyticsChanged();
};

export const acceptConsent = (): void => handleChoice('marketing');

const setAnalyticsAllowed = (allowed: boolean): void => {
  if (allowed === !hasAnalyticsOptOut()) return;
  writeAnalyticsOptOut(!allowed);
  if (!allowed) clearAnalyticsTrackingIdentifiers();
  analyticsReloadPending = true;
};

/** "Recusar" do aviso: vale para tudo o que não é essencial, inclusive a medição. */
export const declineConsent = (): void => {
  setAnalyticsAllowed(false);
  handleChoice('essential');
};

export const savePreferences = ({ ads, analytics }: { ads: boolean; analytics: boolean }): void => {
  // Antes da escolha de anúncios: revogá-la pode recarregar a página na hora.
  setAnalyticsAllowed(analytics);
  const adsUnchanged = ads ? hasRegisteredAdsConsent() : getConsent() === 'essential';
  if (!adsUnchanged) {
    handleChoice(ads ? 'marketing' : 'essential');
    return;
  }
  closePreferences();
};

/** Fecha sem mudar a escolha. Quem ainda não decidiu volta ao aviso de primeira visita. */
export const closePreferences = (): void => {
  const decided = getConsent() === 'essential' || hasRegisteredAdsConsent();
  if (decided) {
    closeBanner();
  } else {
    resetRequested = false;
    customizing = false;
    notifyStore();
  }
  reloadIfAnalyticsChanged();
};

/** Renova a recusa da medição a cada visita (ver persistAnalyticsOptOut). */
export const renewAnalyticsOptOut = (): void => {
  void persistAnalyticsOptOut();
};

/**
 * Não reenvia por cima de um aceite em andamento: o servidor troca um `occurredAt` no
 * futuro (relógio do visitante adiantado) pela hora de chegada, e a recusa antiga passaria
 * à frente do aceite mais novo.
 */
export const resendUnconfirmedRefusal = (): void => {
  if (!grantInFlight) resendPendingRevocation();
};

// Drena o clique que a ponte pré-hidratação de index.html anotou. O banner fica visível a
// partir do primeiro paint, muito antes dos onClick do React existirem; a ponte anota a
// escolha e esconde o banner, e é aqui que ela vira consentimento de verdade (setConsent).
export const drainPreHydrationChoice = (): void => {
  const handoff = window.__anhangaConsentHandoff;
  if (typeof handoff !== 'function') return;
  const choice = handoff();
  if (choice === 'marketing') acceptConsent();
  else if (choice === 'essential') declineConsent();
  else if (choice === 'customize') openPreferences();
};

// Apenas para testes (tests/cookie-banner-prehydration.test.ts): o estado de visibilidade é de
// módulo — mesmo padrão de _resetConsentListenerStateForTests em consent.ts.
export function _resetBannerVisibilityStateForTests(): void {
  resetRequested = false;
  dismissed = false;
  customizing = false;
  analyticsReloadPending = false;
  grantInFlight = false;
  consentEpoch += 1;
}

