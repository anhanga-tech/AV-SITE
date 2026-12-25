import { useCallback, useRef } from 'react';
import { createLeadEventId, type SubmitLeadHookResult } from '@/hooks/useLeadCapture';
import { isDefinitiveRejection } from '@/lib/submit-request';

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
        if (result.ok || isDefinitiveRejection(result.status)) eventIdRef.current = null;
    }, []);

    return { getEventId, discardEventId, settleEventId };
}
