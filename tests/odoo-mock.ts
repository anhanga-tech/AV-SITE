/**
 * Shared Odoo JSON-RPC fetch mock for handler/service tests.
 *
 * Simulates `POST {ODOO_URL}/jsonrpc`: `common.authenticate` returns a uid, and
 * `object.execute_kw` returns results per ORM method (search_read → dedup lookup,
 * create → new id, write → true). Records every execute_kw call so tests can
 * inspect the res.partner / crm.lead dicts the handler sent.
 */

export interface OdooExecuteCall {
    model: string;
    method: string; // search_read | create | write | ...
    args: unknown[];
    kwargs: Record<string, unknown>;
}

export interface OdooMock {
    fetch: typeof fetch;
    /** Every execute_kw ORM call, in order. */
    calls: OdooExecuteCall[];
    /** Fields of the last res.partner create/write. */
    partnerFields: () => Record<string, unknown> | undefined;
    /** Fields of the crm.lead create, if any. */
    leadFields: () => Record<string, unknown> | undefined;
    /** Whether a crm.lead.create was issued. */
    createdLead: () => boolean;
}

export interface OdooMockOptions {
    uid?: number;
    /** search_read result: id of an existing partner, or null for none. */
    existingPartnerId?: number | null;
    /** `comment` returned for the existing partner (Odoo returns false when empty). */
    existingComment?: string | false;
    /**
     * Extra scalar fields the search_read row reports for the existing partner
     * (e.g. `{ name: 'Ana Silva', x_nps_score: 8 }`). Lets tests exercise the
     * non-destructive fill-if-blank guard. Odoo returns `false` for unset fields.
     */
    existingFields?: Record<string, unknown>;
    newPartnerId?: number;
    leadId?: number;
    /** crm.lead search_read (idempotency lookup) result: id of an already-created lead, or null/absent for none. */
    existingLeadId?: number | null;
    /** Row returned when a `crm.lead` is read by id (`readLead`); absent = the lead doesn't exist. */
    leadRecord?: Record<string, unknown>;
    /** mail.activity search_read result: id of a pending task, or null/absent for none. */
    pendingActivityId?: number | null;
    /** Fail this many of the first RPCs with HTTP 503, then recover. */
    failFirst?: number;
    /** utm.campaign search_read result: id of an existing campaign, or null/absent for none (default: none). */
    existingCampaignId?: number | null;
    /** id returned by utm.campaign.create when no existing campaign matches. */
    newCampaignId?: number;
    /** Makes utm.campaign.create return a JSON-RPC error (simulates a concurrent-create conflict). */
    campaignCreateShouldFail?: boolean;
    /** Force every RPC to fail with this HTTP status. */
    failStatus?: number;
    failDetail?: string;
    /** Never resolve (used to exercise timeouts). */
    hang?: boolean;
}

export const ODOO_TEST_ENV = {
    ODOO_URL: 'https://anhanga.test.odoo.com',
    ODOO_DB: 'anhanga',
    ODOO_LOGIN: 'bot@anhanga.tur.br',
    ODOO_API_KEY: 'test-api-key',
} as const;

export function setOdooEnv(): void {
    for (const [key, value] of Object.entries(ODOO_TEST_ENV)) {
        process.env[key] = value;
    }
}

export function clearOdooEnv(): void {
    for (const key of Object.keys(ODOO_TEST_ENV)) {
        delete process.env[key];
    }
}

function ormFields(call: OdooExecuteCall | undefined): Record<string, unknown> | undefined {
    if (!call) return undefined;
    // create → args[0] is the fields dict; write → args[1] is the fields dict.
    const fields = call.method === 'write' ? call.args[1] : call.args[0];
    return fields as Record<string, unknown> | undefined;
}

interface SearchReadDefaults {
    existingPartnerId: number | null;
    existingComment: string | false;
    existingFields: Record<string, unknown>;
    existingCampaignId: number | null;
    existingLeadId: number | null;
    leadRecord?: Record<string, unknown>;
    pendingActivityId?: number | null;
}

/**
 * `search_read` result per model: dedup row for res.partner, find-or-create
 * lookup for utm.campaign/crm.lead. For crm.lead, `domain` is the real
 * `[['description', 'like', marker], ...]` the caller searched with —
 * `services/odoo.ts` now requires the row's `description` to contain the
 * exact `<li>marker</li>` line (not just the bare `like` match) before
 * treating it as the same lead, so an existing lead's row must actually
 * carry a description built from that same marker to be found — exactly
 * like a real previously-created lead would.
 */
function searchReadResult(model: string, d: SearchReadDefaults, domain?: unknown[]): unknown[] {
    if (model === 'utm.campaign') {
        return d.existingCampaignId ? [{ id: d.existingCampaignId }] : [];
    }
    if (model === 'mail.activity') return d.pendingActivityId ? [{ id: d.pendingActivityId }] : [];
    if (model === 'crm.lead') {
        if (Array.isArray(domain?.[0]) && domain[0][0] === 'id') return d.leadRecord ? [d.leadRecord] : [];
        if (!d.existingLeadId) return [];
        const marker = Array.isArray(domain) && Array.isArray(domain[0]) ? (domain[0] as unknown[])[2] as string : '';
        return [{ id: d.existingLeadId, description: `<ul><li>${marker}</li></ul>` }];
    }
    return d.existingPartnerId ? [{ id: d.existingPartnerId, comment: d.existingComment, ...d.existingFields }] : [];
}

interface CreateDefaults {
    leadId: number;
    newPartnerId: number;
    newCampaignId: number;
}

/** `create` result id per model. */
function createResult(model: string, d: CreateDefaults): number {
    if (model === 'crm.lead') return d.leadId;
    if (model === 'utm.campaign') return d.newCampaignId;
    return d.newPartnerId;
}

function jsonRpcResponse(result: unknown): Response {
    return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
    });
}

function jsonRpcError(message: string): Response {
    return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, error: { message } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
    });
}

interface ExecuteKwState {
    campaignId: number | null;
    leadIdState: number | null;
}

/** Dispatches a single `execute_kw` ORM call to its mocked result, given the running state. */
function handleExecuteKw(
    model: string,
    ormMethod: string,
    ormArgs: unknown[],
    state: ExecuteKwState,
    options: {
        existingPartnerId: number | null;
        existingComment: string | false;
        existingFields: Record<string, unknown>;
        leadId: number;
        newPartnerId: number;
        newCampaignId: number;
        campaignCreateShouldFail: boolean;
        leadRecord?: Record<string, unknown>;
        pendingActivityId?: number | null;
    },
): Response {
    if (ormMethod === 'create' && model === 'utm.campaign' && options.campaignCreateShouldFail) {
        return jsonRpcError('duplicate key value violates unique constraint "utm_campaign_name_uniq"');
    }
    if (ormMethod === 'search_read') {
        const domain = ormArgs[0] as unknown[] | undefined;
        return jsonRpcResponse(searchReadResult(model, {
            existingPartnerId: options.existingPartnerId,
            existingComment: options.existingComment,
            existingFields: options.existingFields,
            existingCampaignId: state.campaignId,
            existingLeadId: state.leadIdState,
            leadRecord: options.leadRecord,
            pendingActivityId: options.pendingActivityId,
        }, domain));
    }
    if (ormMethod === 'create') {
        const result = createResult(model, { leadId: options.leadId, newPartnerId: options.newPartnerId, newCampaignId: options.newCampaignId });
        if (model === 'utm.campaign') state.campaignId = options.newCampaignId;
        if (model === 'crm.lead') state.leadIdState = options.leadId;
        return jsonRpcResponse(result);
    }
    if (ormMethod === 'write') return jsonRpcResponse(true);
    return jsonRpcResponse(false);
}

export function createOdooMock(options: OdooMockOptions = {}): OdooMock {
    const {
        uid = 7,
        existingPartnerId = null,
        existingComment = false,
        existingFields = {},
        newPartnerId = 101,
        leadId = 555,
        existingLeadId = null,
        existingCampaignId = null,
        newCampaignId = 900,
        campaignCreateShouldFail = false,
        failStatus,
        failDetail = 'odoo upstream failed',
        hang = false,
        leadRecord,
        pendingActivityId = null,
        failFirst = 0,
    } = options;
    let failuresLeft = failFirst;

    const calls: OdooExecuteCall[] = [];
    // Stateful: once utm.campaign.create/crm.lead.create succeeds, subsequent
    // search_read calls for that model must find it (mirrors real Odoo, and
    // both resolveCampaignId and the createLead idempotency lookup re-query
    // to converge on the same row).
    const state: ExecuteKwState = { campaignId: existingCampaignId, leadIdState: existingLeadId };

    const fetchMock = (async (_input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        if (hang) return new Promise<Response>(() => {});
        if (failuresLeft > 0) {
            failuresLeft -= 1;
            return new Response(failDetail, { status: 503 });
        }
        if (failStatus) return new Response(failDetail, { status: failStatus });

        const body = JSON.parse(String(init?.body ?? '{}')) as {
            params: { service: string; method: string; args: unknown[] };
        };
        const { service, method, args } = body.params;

        if (service === 'common' && method === 'authenticate') return jsonRpcResponse(uid);
        if (service !== 'object' || method !== 'execute_kw') return jsonRpcResponse(false);

        const model = args[3] as string;
        const ormMethod = args[4] as string;
        const ormArgs = (args[5] as unknown[]) ?? [];
        const kwargs = (args[6] as Record<string, unknown>) ?? {};
        calls.push({ model, method: ormMethod, args: ormArgs, kwargs });

        return handleExecuteKw(model, ormMethod, ormArgs, state, {
            existingPartnerId,
            existingComment,
            existingFields,
            leadId,
            newPartnerId,
            newCampaignId,
            campaignCreateShouldFail,
            leadRecord,
            pendingActivityId,
        });
    }) as typeof fetch;

    return {
        fetch: fetchMock,
        calls,
        partnerFields: () =>
            ormFields([...calls].reverse().find((c) => c.model === 'res.partner' && (c.method === 'create' || c.method === 'write'))),
        leadFields: () => ormFields(calls.find((c) => c.model === 'crm.lead' && c.method === 'create')),
        createdLead: () => calls.some((c) => c.model === 'crm.lead' && c.method === 'create'),
    };
}
