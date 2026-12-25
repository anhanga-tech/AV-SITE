import {
    classifySubmitError,
    type ClassifySubmitErrorOptions,
    type SubmitErrorClassification,
    type ValidationResult,
} from '../lib/submit-handler';
import { createOdooSubmitHandler } from '../lib/odoo-submit-handler';
import { leadInputFromSubmitNps } from '../lib/odoo-lead-mapping';
import { NpsInviteTokenSchema, SubmitNpsBodySchema, type SubmitNpsRequest } from '../lib/schemas/submit-nps';
import { cleanString } from '../lib/lead-logic';
import { getNpsInviteSecret } from '../lib/nps-invite';
import { consumeNpsInviteOnce, releaseNpsInvite } from '../lib/nps-invite-replay';
import { resolveNpsInvite, revokeNpsInvite, type NpsInvite } from '../lib/nps-invite-store';
import { buildClearedNpsInviteCookies, npsInviteTokenCookieName, readCookie } from '../lib/nps-invite-cookie';
import { logger } from '../lib/logger';
import { z } from 'zod';

const ODOO_ERROR_PATTERN = /^ODOO_ERROR:(\d+):(.*)$/s;

// Deliberately generic: distinguishing "expired" from "already used" from
// "tampered" to the caller would help an attacker probe the invitation
// scheme (issue #1137). A real customer just needs to know to ask for a new link.
const INVALID_INVITE_ERROR = 'Link de avaliação inválido ou expirado. Solicite um novo link.';
const MISSING_INVITE_ERROR = 'Link de avaliação ausente ou inválido.';
const INVITE_UNAVAILABLE_ERROR = 'Não foi possível conferir seu link agora. Tente novamente em instantes.';

/**
 * Requests whose invite was verified and consumed, with their tab ref and token. A
 * 201 alone doesn't prove that: the shared handler answers bot hits
 * (honeypot, fill under 2.5s) with a decoy 201 before validation, and
 * clearing the cookies then would leave a fast human with a thank-you, no
 * recorded rating and no way to retry.
 */
const consumedInvites = new WeakMap<Request, { ref: string; token: string }>();
const INVITE_EMAIL_SCHEMA = z.email().max(254);

function mapNpsZodError(error: z.ZodError): string {
    const issue = error.issues[0];
    const path = issue?.path[0];
    if (path === 'inviteRef') return MISSING_INVITE_ERROR;
    if (path === 'score') return 'Nota deve ser um número inteiro entre 0 e 10.';
    if (path === 'reason') return 'O motivo da nota é obrigatório (máximo 2000 caracteres).';
    if (path === 'highlight') return 'Momento marcante deve ter no máximo 2000 caracteres.';
    return 'Payload inválido.';
}

/** Who the answers belong to, or `null` when a legacy payload carries unusable data. */
function respondentOf(invite: NpsInvite): SubmitNpsRequest['respondent'] | null {
    if (invite.kind === 'opaque') return { partnerId: invite.partnerId };

    // Same escape + post-escape length guard the old free-text firstname field
    // used: cleanString turns each `<`/`>` into a 4-char entity, so a name full
    // of angle brackets could quadruple past the 100-char res.partner.name limit.
    const rawFirstname = invite.firstname.trim();
    if (!rawFirstname || rawFirstname.length > 100) return null;
    const firstname = cleanString(rawFirstname);
    if (firstname.length > 100) return null;

    const email = INVITE_EMAIL_SCHEMA.safeParse(invite.email);
    return email.success ? { email: email.data, firstname } : null;
}

/**
 * Verifies the signed NPS invitation before trusting any identity: signature,
 * expiry, and single-use replay (issue #1137). The respondent comes from the
 * verified invite, never from the request body. The token is
 * read only from the invite cookie — a `token` in the body is ignored, so the
 * page never has a reason to hold the credential (issue #1666). The body's
 * `inviteRef` is the tab ref from the page URL; it picks which invite cookie
 * this form belongs to, so several invites open in one browser never mix.
 */
async function validateNpsSubmission(rawBody: unknown, request: Request): Promise<ValidationResult<SubmitNpsRequest>> {
    const parsed = SubmitNpsBodySchema.safeParse(rawBody);
    if (!parsed.success) {
        return { ok: false, error: mapNpsZodError(parsed.error) };
    }

    const tokenParsed = NpsInviteTokenSchema.safeParse(
        readCookie(request.headers.get('cookie'), npsInviteTokenCookieName(parsed.data.inviteRef)) ?? '',
    );
    if (!tokenParsed.success) {
        return { ok: false, error: MISSING_INVITE_ERROR };
    }

    // checkExtraConfig (below) already guarantees this is set before validate runs.
    const secret = getNpsInviteSecret()!;
    const lookup = await resolveNpsInvite(tokenParsed.data, secret);
    if (lookup.status === 'unavailable') {
        return { ok: false, error: INVITE_UNAVAILABLE_ERROR, serviceUnavailable: true };
    }
    if (lookup.status === 'invalid') {
        logger.warn('SUBMIT_NPS: invitation rejected', { reason: lookup.reason });
        return { ok: false, error: INVALID_INVITE_ERROR };
    }

    const { invite } = lookup;
    // Tells when the v1 path in lib/nps-invite.ts can go (issue #1814).
    if (invite.kind === 'legacy') logger.warn('SUBMIT_NPS', { stage: 'legacy_token_used' });

    const remainingTtlSeconds = Math.max(1, Math.floor((invite.exp - Date.now()) / 1000));
    const firstUse = await consumeNpsInviteOnce(invite.useId, remainingTtlSeconds);
    if (!firstUse) {
        logger.warn('SUBMIT_NPS: invitation replay rejected');
        return { ok: false, error: INVALID_INVITE_ERROR };
    }

    const respondent = respondentOf(invite);
    if (!respondent) return { ok: false, error: INVALID_INVITE_ERROR };

    consumedInvites.set(request, { ref: parsed.data.inviteRef, token: tokenParsed.data });

    return {
        ok: true,
        data: {
            respondent,
            score: parsed.data.score,
            reason: parsed.data.reason,
            highlight: parsed.data.highlight,
            useId: invite.useId,
        },
    };
}

/** The invite is spent: drop its record (first name, contact id) now instead of at expiry. Best effort. */
async function discardSpentInvite(token: string): Promise<void> {
    const secret = getNpsInviteSecret();
    if (!secret) return;
    try {
        await revokeNpsInvite(token, secret);
    } catch (error) {
        // The answers are saved and the replay guard still blocks a second use.
        logger.warn('SUBMIT_NPS', {
            stage: 'invite_cleanup_failed',
            errorName: error instanceof Error ? error.name : typeof error,
        });
    }
}

const NPS_ERROR_OPTIONS: ClassifySubmitErrorOptions = {
    upstreamCode: 'ODOO_ERROR',
    upstreamError: 'Erro ao registrar avaliação. Tente novamente.',
    internalError: 'Erro interno. Tente novamente.',
    mapStatus: (upstreamStatus) => (upstreamStatus === 504 ? 504 : 502),
    errorPattern: ODOO_ERROR_PATTERN,
};

export function classifySubmitNpsError(error: unknown): SubmitErrorClassification {
    return classifySubmitError(error, NPS_ERROR_OPTIONS);
}

const submitNpsHandler = createOdooSubmitHandler({
    logScope: 'SUBMIT_NPS',
    config: {
        missingStatus: 500,
        missingError: 'Serviço de NPS indisponível no momento.',
    },
    rateLimit: {
        windowMs: 10 * 60 * 1000,
        max: 3,
        keyPrefix: 'ratelimit:submit-nps',
        exceededError: 'Muitas tentativas. Tente novamente em breve.',
    },
    checkExtraConfig: () =>
        getNpsInviteSecret()
            ? { ok: true }
            : { ok: false, status: 500, error: 'Serviço de avaliação indisponível no momento.' },
    parse: { invalidJsonError: 'JSON inválido no corpo da requisição.' },
    methodNotAllowedError: 'Method not allowed',
    validate: validateNpsSubmission,
    buildInput: leadInputFromSubmitNps,
    success: { status: 201, message: 'Avaliação registrada com sucesso.' },
    error: NPS_ERROR_OPTIONS,
    // validateNpsSubmission consumes the invite before the Odoo write (atomic,
    // so concurrent double-submits are still rejected) — if the write then
    // fails, release it so a legitimate retry with the same link succeeds
    // instead of permanently burning a customer's single-use invite.
    onSendFailure: async (data) => {
        await releaseNpsInvite(data.useId);
    },
});

/**
 * Once the invite is spent (single-use), drop that tab's cookie pair: the readable
 * cookie carries the first name with no further purpose, and a reload should
 * show "link inválido" rather than a form the server will refuse. Only a 201
 * for a consumed invite counts — see consumedInvites. A failed Odoo
 * write releases the invite and answers 5xx, so it keeps the cookies too.
 */
export default async function handler(request: Request): Promise<Response> {
    const response = await submitNpsHandler(request);
    const consumed = consumedInvites.get(request);
    if (response.status === 201 && consumed) {
        await discardSpentInvite(consumed.token);
        const secure = new URL(request.url).protocol === 'https:';
        for (const cookie of buildClearedNpsInviteCookies(consumed.ref, secure)) {
            response.headers.append('Set-Cookie', cookie);
        }
    }
    return response;
}
