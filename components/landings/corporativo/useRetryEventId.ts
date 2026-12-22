import { useCallback, useRef } from 'react';
import { createLeadEventId, type SubmitLeadHookResult } from '@/hooks/useLeadCapture';

type SubmitFailure = Extract<SubmitLeadHookResult, { ok: false }>;

// 408 e 429 são 4xx transitórios: nada dizem sobre uma tentativa anterior que
// possa ter sido gravada, então descartar o id aqui reabriria a duplicação.
const TRANSIENT_CLIENT_STATUSES = new Set([408, 429]);

/**
 * Só um 4xx definitivo garante que o servidor recusou os dados. 5xx, erro de
 * rede (`NETWORK_ERROR`, sem status) e 2xx sem confirmação (`UNCONFIRMED`)
 * podem ter gravado a oportunidade antes de a resposta se perder.
 */
function isDefinitiveRejection({ status }: SubmitFailure): boolean {
    return status !== undefined
        && status >= 400
        && status < 500
        && !TRANSIENT_CLIENT_STATUSES.has(status);
}

/**
 * Mantém o `event_id` entre reenvios dos mesmos dados, para que a deduplicação
 * do Odoo devolva a oportunidade já criada em vez de gravar outra.
 */
export function useRetryEventId() {
    const eventIdRef = useRef<string | null>(null);

    const getEventId = useCallback((): string => {
        eventIdRef.current ??= createLeadEventId();
        return eventIdRef.current;
    }, []);

    /** Dados editados: o id antigo faria o Odoo ignorar a correção. */
    const discardEventId = useCallback((): void => {
        eventIdRef.current = null;
    }, []);

    const settleEventId = useCallback((result: SubmitLeadHookResult): void => {
        if (result.ok || isDefinitiveRejection(result)) eventIdRef.current = null;
    }, []);

    return { getEventId, discardEventId, settleEventId };
}
