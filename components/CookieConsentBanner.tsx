import { useEffect, useRef, useSyncExternalStore } from 'react';
import { ADS_NOTICE_TEXT } from '@/lib/consent-notices';
import { registerConsentBannerListener } from '@/lib/consent';
import { CookiePreferences } from './CookiePreferences';
import {
  acceptConsent,
  closePreferences,
  declineConsent,
  drainPreHydrationChoice,
  getBannerVisibility,
  getManualBannerVisibility,
  getPreferencesVisibility,
  getServerBannerVisibility,
  openPreferences,
  releasePrepaintGate,
  renewAnalyticsOptOut,
  resendUnconfirmedRefusal,
  subscribeToBannerVisibility,
} from '@/lib/cookie-banner-visibility';

const choiceClass = 'min-h-12 rounded-xl bg-anhanga-yellow px-3 text-base font-semibold text-anhanga-dark transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white';

const CookieConsentBanner = ({ manualOnly = false }: { manualOnly?: boolean }) => {
  const visible = useSyncExternalStore(
    subscribeToBannerVisibility,
    manualOnly ? getManualBannerVisibility : getBannerVisibility,
    manualOnly ? () => false : getServerBannerVisibility
  );
  const showPreferences = useSyncExternalStore(subscribeToBannerVisibility, getPreferencesVisibility, () => false);
  const bannerRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    // Antes de qualquer outra coisa: um clique em Aceitar/Recusar que tenha caído na janela
    // pré-hidratação já decidiu o consentimento, e o drain abaixo não pode reabrir o banner.
    drainPreHydrationChoice();

    // Banner montou (hidratação concluída): habilita dispatch direto e drena qualquer
    // reset ocorrido antes (ver registerConsentBannerListener em lib/consent.ts — a corrida
    // do "Gerenciar cookies" no footer pré-renderizado, clicável antes da hidratação). A
    // assinatura de `useSyncExternalStore` é declarada acima deste efeito, então já está
    // ativa quando o drain dispara o evento — sem isso o banner não reabriria.
    registerConsentBannerListener();
  }, []);

  // Depois do drain acima: um aceite recém-drenado impede o reenvio da recusa antiga.
  useEffect(() => {
    renewAnalyticsOptOut();
    resendUnconfirmedRefusal();
    window.addEventListener('online', resendUnconfirmedRefusal);
    return () => window.removeEventListener('online', resendUnconfirmedRefusal);
  }, []);

  // Devolve o controle da visibilidade ao React assim que o banner sai da tela: enquanto
  // `data-cookie-consent="set"` estiver no <html>, a regra inline do <head> esconderia o
  // banner mesmo depois de "Gerenciar cookies" reabri-lo. Remover só quando `visible` já é
  // false garante que a troca aconteça atrás de um render sem banner — sem janela de flash.
  useEffect(() => {
    if (!visible) releasePrepaintGate();
  }, [visible]);

  // O HTML estático usa open para aparecer antes da hidratação. Só promova
  // a modal se a ponte ou uma escolha anterior ainda não dispensou o aviso.
  useEffect(() => {
    const dialog = bannerRef.current;
    if (!visible || !dialog?.showModal || !getBannerVisibility()) return;
    const opener = document.activeElement;
    dialog.close();
    dialog.showModal();
    return () => {
      // O React já removeu o diálogo, então close() pode não restaurar o foco.
      dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected && opener !== document.body) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [visible]);

  // Expõe a altura do banner em --cookie-banner-h para elementos flutuantes
  // (ex.: botão do AIChat) se deslocarem e não ficarem cobertos pelo banner.
  useEffect(() => {
    if (!visible) return;
    const el = bannerRef.current;
    if (!el) return;
    const root = document.documentElement;
    const update = () => root.style.setProperty('--cookie-banner-h', `${el.offsetHeight}px`);
    update();
    // Guard: o banner está fora do ChunkErrorBoundary — sem ResizeObserver
    // (browser antigo), mantém a altura inicial em vez de derrubar o app.
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    observer?.observe(el);
    return () => {
      observer?.disconnect();
      root.style.setProperty('--cookie-banner-h', '0px');
    };
  }, [visible]);

  if (!visible) return null;

  return (
    <dialog
      ref={bannerRef}
      id="cookie-consent-banner"
      open
      aria-label="Preferências de cookies"
      aria-describedby="cookie-description"
      onCancel={(event) => {
        // No aviso, Esc não vale como escolha. No painel, só fecha sem alterar.
        event.preventDefault();
        if (showPreferences) closePreferences();
      }}
      className="fixed inset-x-0 top-auto bottom-0 z-[10000] mx-auto my-0 max-h-[90dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-3xl border border-white/15 bg-anhanga-dark p-0 text-white shadow-2xl backdrop:bg-black/65 sm:bottom-6 sm:rounded-3xl"
    >
      <div className="p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:p-7">
        <h2 className="mb-2 text-xl font-semibold">Sua privacidade, sua escolha</h2>
        <p className="min-h-[8lh] min-[380px]:min-h-[7lh] min-[430px]:min-h-[6lh] sm:min-h-0 whitespace-pre-line text-sm leading-relaxed text-zinc-200" id="cookie-description">
          {ADS_NOTICE_TEXT}{' '}Saiba mais na{' '}
          <a
            href="/politica-privacidade/#cookies"
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 hover:text-anhanga-yellow"
          >
            Política de Privacidade
            <span className="sr-only"> (abre em nova aba)</span>
          </a>
          .
        </p>
        {showPreferences ? <CookiePreferences buttonClass={choiceClass} /> : (
          <>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={declineConsent}
                data-consent-choice="essential"
                className={choiceClass}
              >
                Recusar
              </button>
              <button
                type="button"
                onClick={acceptConsent}
                data-consent-choice="marketing"
                className={choiceClass}
              >
                Aceitar
              </button>
            </div>
            <button
              type="button"
              onClick={openPreferences}
              data-consent-choice="customize"
              className="mt-2 min-h-11 w-full text-sm underline underline-offset-2 hover:text-anhanga-yellow"
            >
              Escolher por categoria
            </button>
          </>
        )}
      </div>
    </dialog>
  );
};

export default CookieConsentBanner;
