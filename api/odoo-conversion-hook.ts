import { handleLeadHook } from '../lib/odoo-lead-hook';
import { conversionEnabled, processOpportunity } from '../lib/odoo-conversion';

export default function handler(request: Request, waitUntil?: (promise: Promise<unknown>) => void) {
    const stage = Number(process.env.ODOO_QUALIFIED_STAGE_ID);
    const configured = conversionEnabled() && Number.isSafeInteger(stage) && stage > 0;
    return handleLeadHook(request, {
        scope: 'ODOO_CONVERSION_HOOK',
        prefix: 'ratelimit:odoo-conversion-hook',
        secret: configured ? process.env.ODOO_CONVERSION_HOOK_SECRET?.trim() || null : null,
        waitUntil,
        async run(id) {
            const outcome = await processOpportunity(id, stage);
            // Odoo ignores our 202. Retry a partial delivery once, re-reading
            // the opportunity and the ledger before sending again.
            if (outcome.status === 'RETRY') return processOpportunity(id, stage);
            return outcome;
        },
    });
}
