import { getOdooConfig, openOdooSession } from '../services/odoo';
import { sendAttributedConversion } from './conversions/attributed';

const FIELDS = [
    'active', 'type', 'stage_id', 'won_status', 'date_last_stage_update',
    'x_conversion_owner', 'x_cal_booking_uid', 'x_confirmed_sale_brl',
    'x_ads_receipt', 'x_ga_client_id', 'x_ga_session_id', 'x_gclid', 'x_fbclid', 'x_fbc', 'x_fbp',
];

export function conversionEnabled() {
    return process.env.ODOO_CONVERSION_HOOK_ENABLED === 'true'
        && !/^(false|0)$/i.test(process.env.PURCHASE_DISPATCH_ENABLED?.trim() ?? '');
}

export async function processOpportunity(id: number, qualifiedStage: number) {
    const config = getOdooConfig();
    if (!config) throw new Error('Missing CRM configuration');
    const session = await openOdooSession(config);
    const lead = await session.readLead(id, FIELDS);
    if (!lead || lead.active !== true || lead.type !== 'opportunity') return { status: 'INACTIVE' };

    // A missing Cal payment in Redis is not evidence of ownership. It may
    // arrive later, have expired or have been skipped for lack of consent.
    if (lead.x_conversion_owner !== 'odoo' || lead.x_cal_booking_uid !== false) {
        return { status: 'NOT_OWNED' };
    }

    const won = lead.won_status === 'won';
    if (!won && (lead.won_status !== 'pending' || !Array.isArray(lead.stage_id)
        || lead.stage_id[0] !== qualifiedStage)) return { status: 'OTHER_STAGE' };

    const value = won ? lead.x_confirmed_sale_brl : 0;
    if (typeof value !== 'number' || !Number.isFinite(value) || (won && value <= 0)) {
        return { status: 'MISSING_VALUE' };
    }
    // Odoo JSON-RPC returns UTC datetimes without a timezone.
    const updated = lead.date_last_stage_update;
    if (typeof updated !== 'string' || !/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(updated)) {
        return { status: 'INVALID_DATE' };
    }
    const timestamp = updated.replace(' ', 'T') + 'Z';
    const age = Date.now() - Date.parse(timestamp);
    if (!Number.isFinite(age) || age < -300_000 || age > 72 * 3600_000) return { status: 'STALE' };

    const status = await sendAttributedConversion({
        source: 'odoo', uid: String(id), event: won ? 'purchase' : 'lead_qualificado', value, timestamp,
        metadata: {
            ads_receipt: lead.x_ads_receipt, cid: lead.x_ga_client_id, sid: lead.x_ga_session_id,
            gclid: lead.x_gclid, fbclid: lead.x_fbclid, fbc: lead.x_fbc, fbp: lead.x_fbp,
        },
    });
    return { status };
}
