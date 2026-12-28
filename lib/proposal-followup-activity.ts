/**
 * Follow-up task on the Odoo lead when a customer opens a proposal (#2034).
 *
 * Replaces the webhook to the sales bot (#1900), which drafted the follow-up
 * outside Brazil without a transfer mechanism (LGPD art. 33). The task carries
 * a fixed message with the lead's own first name and destination: no AI, and
 * nothing leaves Odoo beyond this server. Nothing is sent to the customer.
 *
 * One pending task per lead: a later open updates it instead of piling up.
 * Once it is marked done, the next relevant open creates a new one.
 *
 * Never throws and never logs the lead id or the note (it has the name).
 */
import { getOdooConfig, openOdooSession } from '../services/odoo';
import { logger } from './logger';
import { buildProposalOpenedNote } from './proposal-odoo-notes';
import { escapeHtml } from './proposal-template';

const PROPOSAL_FOLLOW_UP_SUMMARY = 'Dar retorno sobre a proposta';
// Each attempt has the Odoo session's own 8 s budget, so two fit in the ~30 s
// Cloudflare keeps a `waitUntil` alive after the response.
const ATTEMPTS = 2;

/** Odoo returns `false` for an empty text field. */
function text(value: unknown): string {
    return typeof value === 'string' ? value.trim() : '';
}

/** Today in São Paulo as `YYYY-MM-DD`, the format of an Odoo date field. */
function saoPauloDate(ms: number): string {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(ms);
}

/** The message Felipe can copy. It doesn't say that the open was recorded. */
function buildFollowUpMessage(contactName: string, destination: string): string {
    const firstName = contactName.split(/\s+/)[0];
    const greeting = firstName ? `Olá, ${firstName}!` : 'Olá!';
    const trip = destination ? `da sua viagem (${destination})` : 'da sua viagem';
    return `${greeting} Conseguiu ver a proposta ${trip}? Se quiser, tiro suas dúvidas ou ajusto o que for preciso.`;
}

export async function scheduleProposalFollowUp(
    leadId: number | undefined,
    open: { openedAt: number; count: number },
): Promise<void> {
    if (leadId === undefined) return;
    const config = getOdooConfig();
    if (!config) {
        logger.info('PROPOSAL_FOLLOW_UP', { stage: 'not_configured' });
        return;
    }
    for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
        try {
            const session = await openOdooSession(config);
            const lead = await session.readLead(leadId, ['contact_name', 'x_destino', 'user_id']);
            if (!lead) {
                logger.warn('PROPOSAL_FOLLOW_UP', { stage: 'lead_not_found' });
                return;
            }
            const message = buildFollowUpMessage(text(lead.contact_name), text(lead.x_destino));
            await session.upsertLeadActivity(leadId, {
                summary: PROPOSAL_FOLLOW_UP_SUMMARY,
                note: `<p>${escapeHtml(buildProposalOpenedNote(open))}</p><p>Mensagem sugerida:</p><p>${escapeHtml(message)}</p>`,
                dateDeadline: saoPauloDate(open.openedAt),
                // Many2one over JSON-RPC: `[id, name]`, or `false` when unset.
                userId: Array.isArray(lead.user_id) && typeof lead.user_id[0] === 'number' ? lead.user_id[0] : undefined,
            });
            logger.info('PROPOSAL_FOLLOW_UP', { stage: 'scheduled', attempt });
            return;
        } catch (error) {
            // Status only: the Odoo fault detail can echo the note.
            const status = error instanceof Error ? /^ODOO_ERROR:(\d+):/.exec(error.message)?.[1] : undefined;
            logger[attempt < ATTEMPTS ? 'warn' : 'error']('PROPOSAL_FOLLOW_UP', {
                stage: attempt < ATTEMPTS ? 'retrying' : 'failed',
                status,
                errorName: error instanceof Error ? error.name : typeof error,
            });
        }
    }
}
