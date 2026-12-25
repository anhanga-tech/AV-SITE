import { isSubmitConfirmed, parseSubmitBody } from './submit-confirmation';

/**
 * Transporte comum dos formulários públicos (contato, lead, quiz e lista de
 * espera): um POST com prazo e um só critério de confirmação. Payload, mensagens
 * e regras comerciais continuam em cada hook.
 */

/**
 * Precisa ficar acima de TOTAL_DEADLINE_MS (services/odoo.ts). Desistir antes do
 * servidor deixaria uma nova tentativa correr junto com a gravação original, e
 * quiz e lista de espera só se protegem de duplicação pela busca por e-mail.
 */
export const SUBMIT_TIMEOUT_MS = 15_000;

const SUBMIT_TIMEOUT_ERROR = 'A confirmação demorou mais que o normal. Seus dados continuam aqui, é só tentar de novo.';

class SubmitTimeoutError extends Error {
    constructor() {
        super(SUBMIT_TIMEOUT_ERROR);
        this.name = 'SubmitTimeoutError';
    }
}

export interface SubmitReply {
    response: Response;
    responseText: string;
    data: Record<string, unknown>;
    confirmed: boolean;
}

/**
 * Envia e lê a resposta inteira dentro do prazo; o corpo também pode travar
 * depois dos cabeçalhos. Rejeita em falha de rede ou prazo estourado: ver
 * {@link describeRequestError}.
 */
export async function postSubmission(
    endpoint: string,
    body: unknown,
    init: Pick<RequestInit, 'keepalive'> = {},
): Promise<SubmitReply> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), SUBMIT_TIMEOUT_MS);

    try {
        const response = await fetch(endpoint, {
            ...init,
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            signal: controller.signal,
        });
        const responseText = await response.text();
        const data = parseSubmitBody(responseText);

        return { response, responseText, data, confirmed: isSubmitConfirmed(response, data) };
    } catch (error: unknown) {
        throw controller.signal.aborted ? new SubmitTimeoutError() : error;
    } finally {
        clearTimeout(timer);
    }
}

/** Código e texto para um envio que não teve resposta. */
export function describeRequestError(
    error: unknown,
    networkFallback: string,
): { error: string; code: 'TIMEOUT' | 'NETWORK_ERROR' } {
    return {
        error: error instanceof Error ? error.message : networkFallback,
        code: error instanceof SubmitTimeoutError ? 'TIMEOUT' : 'NETWORK_ERROR',
    };
}

// 408 e 429 são 4xx transitórios: nada dizem sobre uma tentativa anterior que
// possa ter sido gravada, então descartar o id aqui reabriria a duplicação.
const TRANSIENT_CLIENT_STATUSES = new Set([408, 429]);

/**
 * Só um 4xx definitivo garante que o servidor recusou os dados. 5xx, falta de
 * resposta (sem status) e 2xx sem confirmação podem ter gravado a oportunidade
 * antes de a resposta se perder: o reenvio precisa repetir o `event_id`.
 */
export function isDefinitiveRejection(status: number | undefined): boolean {
    return status !== undefined
        && status >= 400
        && status < 500
        && !TRANSIENT_CLIENT_STATUSES.has(status);
}
