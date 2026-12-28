/**
 * Odoo External API client over JSON-RPC (`POST {ODOO_URL}/jsonrpc`).
 *
 * The Fase 0 contract (`marketing-docs-local/fase0-site-odoo-contrato.md`) offers
 * either XML-RPC or JSON-RPC. We use JSON-RPC because the handlers run on the
 * Cloudflare Workers runtime (edge), where the Node-only `xmlrpc` package — and
 * the raw sockets it relies on — do not run. JSON-RPC is plain `fetch` (same
 * fetch + AbortController shape used elsewhere for outbound provider calls).
 *
 * Auth flow: `common.authenticate` → uid, then `object.execute_kw` for ORM calls.
 * Module-level state does not persist across requests on Workers, so each submit
 * re-authenticates. A lead submit chains auth → partner search → partner
 * write/create → lead create; the campaign find-or-create runs *concurrently*
 * with the partner upsert rather than after it, since it only needs the uid
 * (see lib/odoo-submit-handler.ts). A shared deadline bounds the worst case so
 * an upstream stall never hangs the form.
 *
 * Errors are normalized to `ODOO_ERROR:<status>:<detail>` so the submit-handler
 * factory classifies them uniformly (see lib/odoo-submit-handler.ts).
 */
import { withLeadIdempotencyLock } from '../lib/odoo-lead-idempotency';
import { IDEMPOTENCY_KEY_LABEL } from '../lib/odoo-lead-mapping';
import { truncateProviderDetail } from '../lib/conversions/provider-detail';

const PER_CALL_TIMEOUT_MS = 3000;
/** The browser waits longer than this (SUBMIT_TIMEOUT_MS in lib/submit-request.ts); raise both together. */
export const TOTAL_DEADLINE_MS = 8000;

export interface OdooConfig {
    url: string;
    db: string;
    login: string;
    apiKey: string;
}

/** Reads and validates Odoo config from the environment. Returns null when incomplete. */
export function getOdooConfig(): OdooConfig | null {
    const url = process.env.ODOO_URL?.trim();
    const db = process.env.ODOO_DB?.trim();
    const login = process.env.ODOO_LOGIN?.trim();
    const apiKey = process.env.ODOO_API_KEY?.trim();
    if (!url || !db || !login || !apiKey) return null;
    return { url, db, login, apiKey };
}

/**
 * Single choke point for every `ODOO_ERROR:<status>:<detail>` this module throws.
 *
 * The detail is untrusted and unbounded: it is either the raw HTTP error body,
 * an Odoo JSON-RPC fault message (which echoes back the offending field values
 * from the create/write dict — i.e. client-supplied lead content), or an
 * arbitrary thrown value. Not every consumer truncates before logging — e.g.
 * the `ODOO_CAMPAIGN_RESOLVE` warn in lib/odoo-submit-handler.ts logs
 * `error.message` verbatim, and `logger` forwards to Sentry — so a hostile or
 * misbehaving upstream could flood observability sinks through one submit.
 * Capping here bounds the blast radius for all of them at once.
 *
 * See docs/standards/security.md — "Truncate large upstream error details
 * before storing or logging them."
 */
function odooError(status: number, detail: unknown): Error {
    const text = detail instanceof Error ? detail.message : typeof detail === 'string' ? detail : JSON.stringify(detail);
    return new Error(`ODOO_ERROR:${status}:${truncateProviderDetail(text ?? '')}`);
}

interface JsonRpcResult<T> {
    result?: T;
    error?: { message?: string; data?: { message?: string } };
}

/**
 * Single JSON-RPC `call`. `deadline` is the shared epoch-ms cutoff for the whole
 * submit; each call gets the smaller of PER_CALL_TIMEOUT_MS and the time left.
 */
async function rpcCall<T>(
    config: OdooConfig,
    service: 'common' | 'object',
    method: string,
    args: unknown[],
    deadline: number,
): Promise<T> {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw odooError(504, 'Odoo request budget exhausted');

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), Math.min(PER_CALL_TIMEOUT_MS, remaining));

    try {
        const response = await fetch(`${config.url}/jsonrpc`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                jsonrpc: '2.0',
                method: 'call',
                params: { service, method, args },
                id: Date.now(),
            }),
            signal: controller.signal,
        });

        if (!response.ok) {
            throw odooError(response.status, await response.text().catch(() => response.statusText));
        }

        const body = (await response.json()) as JsonRpcResult<T>;
        if (body.error) {
            const detail = body.error.data?.message || body.error.message || 'Odoo RPC error';
            throw odooError(502, detail);
        }
        return body.result as T;
    } catch (error: unknown) {
        if (controller.signal.aborted) throw odooError(504, 'Odoo request timed out');
        if (error instanceof Error && error.message.startsWith('ODOO_ERROR:')) throw error;
        throw odooError(502, error);
    } finally {
        clearTimeout(timeout);
    }
}

/** Authenticates and returns the uid, or throws ODOO_ERROR when credentials fail. */
async function authenticate(config: OdooConfig, deadline: number): Promise<number> {
    const uid = await rpcCall<number | false>(
        config,
        'common',
        'authenticate',
        [config.db, config.login, config.apiKey, {}],
        deadline,
    );
    if (!uid) throw odooError(401, 'Odoo authentication failed');
    return uid;
}

function executeKw<T>(
    config: OdooConfig,
    uid: number,
    model: string,
    method: string,
    args: unknown[],
    deadline: number,
    kwargs: Record<string, unknown> = {},
): Promise<T> {
    return rpcCall<T>(
        config,
        'object',
        'execute_kw',
        [config.db, uid, config.apiKey, model, method, args, kwargs],
        deadline,
    );
}

export type OdooPartnerFields = Record<string, unknown>;

/**
 * Scalar `res.partner` fields a public form must never overwrite on an existing
 * match — they are only filled when the record's value is blank. The 5 forms are
 * public and dedup by caller-supplied e-mail/phone, so overwriting would let
 * anyone who knows a customer's contact corrupt their record (issue #1021).
 * `comment` (append-only) and `category_id` (additive `(4, id)` link commands)
 * are non-destructive and handled separately.
 */
const PROTECTED_SCALAR_FIELDS = [
    'name',
    'email',
    'phone',
    'x_lgpd_consent',
    'x_perfil_do_viajante',
    'x_nps_score',
] as const;

type ExistingPartner = { id: number } & Record<string, unknown>;

/** Odoo returns `false` (not '' or 0-as-empty) for unset text/number fields over JSON-RPC. */
function isBlankOdooValue(value: unknown): boolean {
    return value === false || value === null || value === undefined || value === '';
}

/**
 * Per-submit session: authenticates once, then exposes ORM helpers that share a
 * single time budget. Create one with `openOdooSession()` at the start of a submit.
 */
export interface UpsertPartnerOptions {
    /** Skip overwriting `name` on an existing match (the form only captured a partial name). */
    preserveName?: boolean;
}

export interface CreateLeadOptions {
    onCreated?: (leadId: number) => void;
}

export interface LeadActivity {
    summary: string;
    /** HTML: the caller escapes any value it interpolates. */
    note: string;
    /** `YYYY-MM-DD`. */
    dateDeadline: string;
    userId?: number;
}

export interface OdooSession {
    upsertPartner: (fields: OdooPartnerFields, options?: UpsertPartnerOptions) => Promise<number>;
    /**
     * Same non-destructive write as `upsertPartner`, on one known record
     * (archived included). Throws when the record is gone; never creates.
     */
    updatePartner: (partnerId: number, fields: OdooPartnerFields, options?: UpsertPartnerOptions) => Promise<void>;
    /**
     * Creates a `crm.lead`, or returns the id of one already created for the
     * same `idempotencyKey` (issue #1136) — a retry, duplicate delivery, or a
     * client that never saw the first attempt's response must not create a
     * second opportunity. `options.onCreated` runs only when this call
     * actually created the record, never when it resolved an existing one.
     */
    createLead: (
        fields: Record<string, unknown>,
        idempotencyKey?: string,
        options?: CreateLeadOptions,
    ) => Promise<number>;
    /** Finds a `utm.campaign` by exact name, creating one if none matches. */
    resolveCampaignId: (name: string) => Promise<number>;
    /**
     * Forces `x_lgpd_consent` even when the partner already has a value.
     * The public upsert refuses that overwrite (issue #1021); revogação é a
     * exceção, e só o ledger — não o corpo do formulário — chega aqui.
     */
    writePartnerConsent: (partnerId: number, granted: boolean) => Promise<void>;
    /** Lookup only — does not create a partner. */
    findPartnerIdByEmail: (email: string) => Promise<number | null>;
    /**
     * Internal note in the lead's chatter (`mail.mt_note`): visible to the
     * team, never e-mailed to followers — so it can't reach the customer.
     */
    postLeadNote: (leadId: number, body: string) => Promise<void>;
    /**
     * Schedules a to-do on the lead, or updates the pending one with the same
     * summary, so repeated events never pile up tasks (#2034). Without
     * `userId`, Odoo assigns it to this session's user.
     */
    upsertLeadActivity: (leadId: number, activity: LeadActivity) => Promise<void>;
    /** Reads named fields of one `crm.lead` (archived included); `null` when the id doesn't exist. */
    readLead: (leadId: number, fields: readonly string[]) => Promise<Record<string, unknown> | null>;
    /** Writes fields on one `crm.lead` (the caller owns which fields; no public form reaches this). */
    writeLead: (leadId: number, fields: Record<string, unknown>) => Promise<void>;
}

export async function openOdooSession(config: OdooConfig): Promise<OdooSession> {
    const deadline = Date.now() + TOTAL_DEADLINE_MS;
    const uid = await authenticate(config, deadline);

    // Odoo returns `false` (not '') for empty text fields over JSON-RPC. Reads the
    // protected scalars so upsertPartner can fill-if-blank without overwriting.
    async function findPartner(fields: OdooPartnerFields): Promise<ExistingPartner | null> {
        const email = typeof fields.email === 'string' && fields.email.trim() !== '' ? fields.email.trim() : null;
        const phone = typeof fields.phone === 'string' && fields.phone.trim() !== '' ? fields.phone.trim() : null;
        const domain = email
            ? [['email', '=', email]]
            : phone
                ? [['phone', '=', phone]]
                : null;
        if (!domain) return null;

        const rows = await executeKw<ExistingPartner[]>(
            config,
            uid,
            'res.partner',
            'search_read',
            [domain, ['id', 'comment', ...PROTECTED_SCALAR_FIELDS]],
            deadline,
            { limit: 1 },
        );
        return rows[0] ?? null;
    }

    async function enrichPartner(
        existing: ExistingPartner,
        fields: OdooPartnerFields,
        options?: UpsertPartnerOptions,
    ): Promise<void> {
        const updateFields: OdooPartnerFields = { ...fields };
        // `comment` (Internal Notes) is append-only — a sales agent may have
        // written notes we must not overwrite. Concatenate instead.
        if (typeof fields.comment === 'string' && fields.comment) {
            const previous = typeof existing.comment === 'string' ? existing.comment.trim() : '';
            updateFields.comment = previous ? `${previous}\n\n${fields.comment}` : fields.comment;
        }
        // Non-destructive upsert: never overwrite a protected scalar that
        // already holds a value — a public form can't prove it owns the
        // matched record (issue #1021). Blank fields are still enriched.
        for (const key of PROTECTED_SCALAR_FIELDS) {
            if (key in updateFields && !isBlankOdooValue(existing[key])) {
                delete updateFields[key];
            }
        }
        // Forms that only capture a partial name (e.g. NPS asks for firstname
        // only) must not clobber a fuller name already on file.
        if (options?.preserveName) delete updateFields.name;
        // The filter above may leave only additive updates (comment/tags) or
        // nothing at all; skip the write when there's nothing left to persist.
        if (Object.keys(updateFields).length === 0) return;
        await executeKw<boolean>(config, uid, 'res.partner', 'write', [[existing.id], updateFields], deadline);
    }

    return {
        async upsertPartner(fields, options) {
            const existing = await findPartner(fields);
            if (existing) {
                await enrichPartner(existing, fields, options);
                return existing.id;
            }
            return executeKw<number>(config, uid, 'res.partner', 'create', [fields], deadline);
        },
        async updatePartner(partnerId, fields, options) {
            const rows = await executeKw<ExistingPartner[]>(
                config,
                uid,
                'res.partner',
                'search_read',
                [[['id', '=', partnerId]], ['id', 'comment', ...PROTECTED_SCALAR_FIELDS]],
                deadline,
                { limit: 1, context: { active_test: false } },
            );
            if (!rows[0]) throw odooError(404, 'Partner not found');
            await enrichPartner(rows[0], fields, options);
        },
        async createLead(fields, idempotencyKey, options) {
            const create = async (): Promise<number> => {
                const id = await executeKw<number>(config, uid, 'crm.lead', 'create', [fields], deadline);
                options?.onCreated?.(id);
                return id;
            };
            if (!idempotencyKey) return create();

            // Odoo has no unique constraint to lean on, so the lock below only
            // narrows the concurrent-duplicate window — this find-before-create
            // is what actually makes a sequential replay (or a client retry
            // after a response was lost post-commit) idempotent.
            async function findExisting(): Promise<number | null> {
                const marker = `${IDEMPOTENCY_KEY_LABEL}: ${idempotencyKey}`;
                // Odoo's `like` wraps the value in `%...%` — an unanchored substring
                // match. A key that's a literal prefix of another lead's key (e.g.
                // "evt-trip" vs. "evt-trip-a") would otherwise match the wrong row,
                // especially since idempotencyKey can be raw client-supplied
                // event_id on a public, unauthenticated endpoint. `like` here is only
                // a narrowing prefilter (bounded by `limit`); the exact, delimited
                // line is what actually decides a match.
                const exactMarker = `<li>${marker}</li>`;
                const rows = await executeKw<{ id: number; description: string | false }[]>(
                    config,
                    uid,
                    'crm.lead',
                    'search_read',
                    [[['description', 'like', marker]], ['id', 'description']],
                    deadline,
                    { limit: 20, order: 'id asc' },
                );
                const match = rows.find((row) => typeof row.description === 'string' && row.description.includes(exactMarker));
                return match?.id ?? null;
            }

            return withLeadIdempotencyLock(idempotencyKey, async () => {
                const existingId = await findExisting();
                if (existingId) return existingId;
                return create();
            });
        },
        async findPartnerIdByEmail(email) {
            const trimmed = email.trim();
            if (!trimmed) return null;
            const rows = await executeKw<{ id: number }[]>(
                config,
                uid,
                'res.partner',
                'search_read',
                [[['email', '=', trimmed]], ['id']],
                deadline,
                { limit: 1 },
            );
            return rows[0]?.id ?? null;
        },
        async postLeadNote(leadId, body) {
            await executeKw<unknown>(
                config,
                uid,
                'crm.lead',
                'message_post',
                [[leadId]],
                deadline,
                { body, message_type: 'comment', subtype_xmlid: 'mail.mt_note' },
            );
        },
        async upsertLeadActivity(leadId, { summary, note, dateDeadline, userId }) {
            const assignee = userId === undefined ? {} : { user_id: userId };
            // Search and create aren't atomic: two simultaneous calls for one lead can create two tasks.
            const pending = await executeKw<{ id: number }[]>(
                config,
                uid,
                'mail.activity',
                'search_read',
                [[['res_model', '=', 'crm.lead'], ['res_id', '=', leadId], ['summary', '=', summary]], ['id']],
                deadline,
                { limit: 1, order: 'id asc' },
            );
            if (pending[0]) {
                await executeKw<boolean>(
                    config,
                    uid,
                    'mail.activity',
                    'write',
                    [[pending[0].id], { note, date_deadline: dateDeadline, ...assignee }],
                    deadline,
                );
                return;
            }
            await executeKw<unknown>(config, uid, 'crm.lead', 'activity_schedule', [[leadId]], deadline, {
                act_type_xmlid: 'mail.mail_activity_data_todo',
                date_deadline: dateDeadline,
                summary,
                note,
                ...assignee,
            });
        },
        async readLead(leadId, fields) {
            const rows = await executeKw<Record<string, unknown>[]>(
                config,
                uid,
                'crm.lead',
                'search_read',
                [[['id', '=', leadId]], [...fields]],
                deadline,
                { limit: 1, context: { active_test: false } },
            );
            return rows[0] ?? null;
        },
        async writeLead(leadId, fields) {
            await executeKw<boolean>(config, uid, 'crm.lead', 'write', [[leadId], fields], deadline);
        },
        async writePartnerConsent(partnerId, granted) {
            await executeKw<boolean>(
                config,
                uid,
                'res.partner',
                'write',
                [[partnerId], { x_lgpd_consent: granted }],
                deadline,
            );
        },
        async resolveCampaignId(name) {
            const trimmed = name.trim();

            // Ordered by id so every concurrent caller that reaches this query
            // converges on the same (oldest) row, even if more than one exists.
            async function findCanonicalByName(): Promise<number | null> {
                const rows = await executeKw<{ id: number }[]>(
                    config,
                    uid,
                    'utm.campaign',
                    'search_read',
                    [[['name', '=', trimmed]], ['id']],
                    deadline,
                    { limit: 1, order: 'id asc' },
                );
                return rows[0]?.id ?? null;
            }

            const existingId = await findCanonicalByName();
            if (existingId) return existingId;

            // Not atomic, and Odoo's stock utm.campaign has no unique constraint
            // on name: two concurrent requests for the same brand-new campaign can
            // both miss the search above. Whichever way the create lands — it
            // throws (a constraint conflict) or silently succeeds alongside a
            // duplicate another request just created — re-resolving by name
            // afterward (oldest id wins) means every concurrent caller returns the
            // same campaign_id instead of fragmenting leads across duplicate rows.
            try {
                await executeKw<number>(config, uid, 'utm.campaign', 'create', [{ name: trimmed }], deadline);
            } catch (error) {
                const canonicalId = await findCanonicalByName();
                if (canonicalId) return canonicalId;
                throw error;
            }

            const canonicalId = await findCanonicalByName();
            if (canonicalId) return canonicalId;
            // Unreachable in practice: create just succeeded for this exact name.
            throw new Error('utm.campaign create succeeded but could not be resolved afterward');
        },
    };
}
