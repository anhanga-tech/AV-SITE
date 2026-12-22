/**
 * Recusa de medição que o ledger ainda não confirmou.
 *
 * A recusa vale no navegador na hora, mas o servidor só fica sabendo pelo
 * POST /api/consent. Se ele falhar, o grant anterior continua vigente no
 * ledger. A recusa é gravada antes do envio e só sai daqui com a confirmação;
 * até lá é reenviada a cada visita e quando a conexão volta.
 *
 * O reenvio mantém id e instante originais. Revogar recarrega a página, então
 * o primeiro envio pode ter chegado sem a resposta ser lida: com o mesmo id o
 * servidor responde replay em vez de duplicar o evento.
 */
import { getConsent } from './consent';
import { ADS_NOTICE_VERSION } from './consent-notices';
import { createAdsEventId, registerAdsConsent } from './consent-registration';

const PENDING_KEY = 'anhanga_consent_pending_revoke';

interface PendingRevocation {
  eventId: string;
  subjectKey: string;
  occurredAt: string;
  noticeVersion: string;
}

const inFlight = new Set<string>();

function readPending(): PendingRevocation | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(PENDING_KEY) ?? 'null') as Partial<PendingRevocation> | null;
    const fields = [parsed?.eventId, parsed?.subjectKey, parsed?.occurredAt, parsed?.noticeVersion];
    return fields.every((field) => typeof field === 'string' && field) ? parsed as PendingRevocation : null;
  } catch {
    return null;
  }
}

export function clearPendingRevocation(): void {
  try {
    localStorage.removeItem(PENDING_KEY);
  } catch {
    // storage indisponível: não havia o que guardar
  }
}

async function send(pending: PendingRevocation): Promise<void> {
  if (inFlight.has(pending.eventId)) return;
  inFlight.add(pending.eventId);
  try {
    const receipt = await registerAdsConsent({ action: 'revoke', ...pending });
    // Outra recusa pode ter ocupado o lugar desta enquanto o POST corria.
    if (receipt && readPending()?.eventId === pending.eventId) clearPendingRevocation();
  } finally {
    inFlight.delete(pending.eventId);
  }
}

export function revokeAdsConsent(act: { subjectKey: string; occurredAt: string }): void {
  const pending = { ...act, eventId: createAdsEventId(), noticeVersion: ADS_NOTICE_VERSION };
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify(pending));
  } catch {
    // Sem storage não há reenvio, mas o envio abaixo ainda acontece.
  }
  void send(pending);
}

/**
 * Não reenvia por cima de um aceite em andamento: o servidor troca um
 * `occurredAt` no futuro (relógio do visitante adiantado) pela hora de
 * chegada, e a recusa antiga passaria à frente do aceite mais novo.
 */
export function resendPendingRevocation(): void {
  if (getConsent() === 'marketing') return;
  const pending = readPending();
  if (pending) void send(pending);
}
