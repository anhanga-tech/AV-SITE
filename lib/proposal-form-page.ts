/**
 * Internal form that creates proposal links (`/interno/propostas`, #2034), so
 * the team doesn't need an assistant that processes customer data abroad.
 *
 * Cloudflare Access does the sign-in; the token it adds is verified here too
 * (lib/access-jwt.ts). Without `PROPOSAL_FORM_ACCESS_AUD` nothing is served.
 *
 * Server-rendered, no JavaScript, same CSP idea as the proposal page. The
 * operator link and the quotation travel in the POST body only and are never
 * logged: the link holds the booking token.
 */
import { z } from 'zod';

import { createProposal, type CreateProposalDeps } from '../api/create-proposal';
import { checkAccessToken, type AccessCheck, type AccessConfig } from './access-jwt';
import { logger } from './logger';
import { createRequestId, getClientIP, readBodyWithLimit } from './network';
import type { AereoQuotationError } from './proposal-aereo';
import { nameKey } from './proposal-item-titles';
import { logo } from './proposal-logo';
import { PROPOSAL_SECURITY_HEADERS } from './proposal-page';
import { claimProposalSubmission } from './proposal-store';
import { PROPOSAL_FONT_FACES, PROPOSAL_FONT_STACK } from './proposal-styles';
import { escapeHtml } from './proposal-template';
import { checkRateLimit } from './rate-limit';

const FORM_PATH = '/interno/propostas';
const RATE_LIMIT_MAX_REQUESTS = 30;
const RATE_LIMIT_WINDOW_MS = 60_000;
// The quotation's own limit is 32 KB (docs/ops/proposta-link.md); URL encoding can triple it.
const MAX_QUOTATION_LENGTH = 32_768;
const MAX_BODY_BYTES = 128 * 1024;

const HEADERS: Readonly<Record<string, string>> = {
    ...PROPOSAL_SECURITY_HEADERS,
    'Content-Security-Policy':
        "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    // `no-referrer` would make the browser send `Origin: null` on the POST.
    'Referrer-Policy': 'same-origin',
};

const FIELDS = ['submission', 'form', 'action', 'leadId', 'firstName', 'payment', 'validityDays', 'redirectUrl', 'titles', 'option', 'quotation'] as const;
type Values = Partial<Record<(typeof FIELDS)[number], string>>;

const AEREO_ERRORS: Record<AereoQuotationError, string> = {
    invalid_quotation: 'O JSON não está no formato da skill de cotação aérea.',
    option_required: 'A cotação tem mais de uma opção. Informe o número da escolhida.',
    option_not_found: 'Não existe uma opção com esse número na cotação.',
    invalid_travelers: 'Não entendi os passageiros. O formato é "2 adultos + 1 criança + 1 bebê".',
    missing_exchange_rate: 'Falta o câmbio na cotação para converter um dos trechos.',
    invalid_content: 'A cotação tem um dado que a página não aceita, como horário inválido ou texto longo demais.',
};

const ERRORS: Record<string, string> = {
    VALIDATION_ERROR: 'Confira o número do lead, a validade e os textos, que têm uma linha de até 120 caracteres.',
    REDIRECT_NOT_ALLOWED: 'Esse link não é de um orçamento da Infotravel.',
    QUOTATION_EXPIRED: 'A cotação da operadora já venceu. Peça uma nova.',
    UNKNOWN_ITEM: 'Há um nome de item que não está na cotação. A lista correta está no campo de nomes.',
    PAGES_DISABLED: 'As páginas de proposta estão desligadas.',
    STORE_UNAVAILABLE: 'Não foi possível gravar a proposta agora. Tente de novo em alguns minutos.',
    CONFIG_ERROR: 'Falta configurar PROPOSAL_PREVIEW_SECRET no Cloudflare Pages.',
};

const NOTE_MESSAGES: Record<string, string> = {
    recorded: 'O link foi anotado no lead do Odoo.',
    skipped: 'O Odoo não está configurado, então o link não foi anotado no lead.',
    failed: 'O Odoo não respondeu ou não achou o lead. Confira o número e anote o link à mão.',
};

const itemsSchema = z.array(z.object({ name: z.string() }));
const resultSchema = z.object({
    code: z.string().optional(),
    reason: z.string().optional(),
    items: itemsSchema.optional(),
    data: z.object({
        url: z.string().optional(),
        previewUrl: z.string().optional(),
        expiresAt: z.string().optional(),
        mode: z.enum(['page', 'redirect']),
        crmNote: z.string().optional(),
        items: itemsSchema.optional(),
    }).optional(),
});

const SAO_PAULO_DATE_TIME = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });

const STYLES = `
${PROPOSAL_FONT_FACES}
*{box-sizing:border-box}
body{margin:0;padding:24px 16px 48px;font-family:${PROPOSAL_FONT_STACK};line-height:1.6;color:#0f172a;background:#F4F8FF}
main{width:100%;max-width:44rem;margin:0 auto}
.logo{display:block;width:auto;height:36px;margin:0 0 24px;color:#1762a7}
h1{margin:0 0 24px;font-size:1.75rem;font-weight:900;line-height:1.1}
h2{margin:0 0 16px;font-size:1.25rem;font-weight:900;line-height:1.2}
section,.result,.error{margin:0 0 24px;padding:24px;border-radius:16px;background:#fff;box-shadow:0 10px 40px -10px rgba(0,0,0,.15)}
.error{color:#991b1b;background:#fef2f2;font-weight:700}
.result p{margin:0 0 12px;overflow-wrap:anywhere}
.result p:last-child{margin:0}
label{display:block;margin:0 0 16px;font-weight:700}
.hint{display:block;font-size:.875rem;font-weight:400;color:#475569}
input,textarea{display:block;width:100%;min-height:48px;margin:4px 0 0;padding:10px 12px;border:1px solid #64748b;border-radius:8px;font:inherit;font-weight:400;color:inherit;background:#fff}
textarea{min-height:112px;resize:vertical}
.pair{display:grid;gap:0 16px}
@media (min-width:36rem){.pair{grid-template-columns:1fr 1fr}}
.actions{display:flex;flex-wrap:wrap;gap:16px}
button{min-height:48px;padding:12px 24px;border:0;border-radius:16px;font:inherit;font-weight:700;color:#0f172a;background:#FFD600;box-shadow:4px 4px 0 0 #0f172a;cursor:pointer}
button.quiet{background:#e0f2fe;box-shadow:none}
a{color:#0056D2}
:is(a,button,input,textarea):focus-visible{outline:3px solid #0ea5e9;outline-offset:3px}
`;

function field(label: string, name: keyof Values, values: Values, attributes = '', hint = ''): string {
    return `<label>${label}${hint ? `<span class="hint">${hint}</span>` : ''}<input name="${name}" value="${escapeHtml(values[name] ?? '')}" autocomplete="off" ${attributes}></label>`;
}

function area(label: string, name: keyof Values, values: Values, attributes: string, hint: string): string {
    // The newline after the tag is dropped by the parser; without it, a value's own first newline would be.
    return `<label>${label}<span class="hint">${hint}</span><textarea name="${name}" spellcheck="false" ${attributes}>\n${escapeHtml(values[name] ?? '')}</textarea></label>`;
}

function commonFields(values: Values, maxDays: number): string {
    return `<div class="pair">
${field('Número do lead', 'leadId', values, 'required inputmode="numeric" pattern="[0-9]+"', 'O id do lead no Odoo.')}
${field('Primeiro nome do cliente', 'firstName', values, 'maxlength="60"', 'Opcional. Aparece na página.')}
${field('Forma de pagamento', 'payment', values, 'maxlength="120"', 'Opcional. Aparece como você escrever.')}
${field('Validade em dias', 'validityDays', values, `type="number" min="1" max="${maxDays}"`, `Opcional. No máximo ${maxDays}.`)}
</div>`;
}

function renderPage(values: Values = {}, message = ''): string {
    const operator = values.form === 'aereo' ? {} : values;
    const aereo = values.form === 'aereo' ? values : {};
    // New on every render: the same rendered form creates at most one link.
    const submission = `<input type="hidden" name="submission" value="${crypto.randomUUID()}">`;
    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Criar proposta | Anhangá Viagens</title>
<style>${STYLES}</style>
</head>
<body>
<main>
${logo()}
<h1>Criar proposta</h1>
${message}
<section>
<h2>Orçamento da operadora</h2>
<form method="post" action="${FORM_PATH}">
${submission}<input type="hidden" name="form" value="operadora">
${field('Link do orçamento', 'redirectUrl', operator, 'type="url" required maxlength="2048"', 'O link da Infotravel que você enviaria ao cliente.')}
${commonFields(operator, 15)}
${area('Nomes dos itens', 'titles', operator, '', 'Opcional. Um por linha: nome na operadora = nome para o cliente. Use "Ver nomes" para preencher a lista.')}
<div class="actions"><button name="action" value="create">Criar link</button><button class="quiet" name="action" value="items">Ver nomes</button></div>
</form>
</section>
<section>
<h2>Cotação aérea</h2>
<form method="post" action="${FORM_PATH}">
${submission}<input type="hidden" name="form" value="aereo">
${area('JSON da cotação', 'quotation', aereo, 'required', 'O JSON que a skill de cotação aérea gera, sem editar.')}
${field('Opção escolhida', 'option', aereo, 'type="number" min="1" max="10"', 'Obrigatória quando a cotação tem mais de uma.')}
${commonFields(aereo, 3)}
<div class="actions"><button name="action" value="create">Criar link</button></div>
</form>
</section>
</main>
</body>
</html>`;
}

function html(body: string, status = 200, headers: Record<string, string> = {}): Response {
    return new Response(body, { status, headers: { ...HEADERS, ...headers } });
}

function plain(message: string, status: number, headers: Record<string, string> = {}): Response {
    return new Response(`${message}\n`, { status, headers: { ...HEADERS, 'Content-Type': 'text/plain; charset=utf-8', ...headers } });
}

const errorBox = (message: string) => `<p class="error" role="alert">${escapeHtml(message)}</p>`;

function getAccessConfig(): AccessConfig | null {
    const teamDomain = process.env.ACCESS_TEAM_DOMAIN?.trim().replace(/\/+$/, '');
    const audience = process.env.PROPOSAL_FORM_ACCESS_AUD?.trim();
    return teamDomain && audience ? { teamDomain, audience } : null;
}

/** `name = title` lines; a name left without a title is skipped. */
function parseTitles(value: string): Array<{ item: string; title: string }> | null {
    const titles: Array<{ item: string; title: string }> = [];
    for (const line of value.split(/\r?\n/).map((raw) => raw.trim()).filter(Boolean)) {
        const separator = line.lastIndexOf('=');
        if (separator < 1) return null;
        const title = line.slice(separator + 1).trim();
        if (title) titles.push({ item: line.slice(0, separator).trim(), title });
    }
    return titles;
}

const number = (value: string | undefined) => (value ? Number(value) : undefined);

/** The body `createProposal` expects, or what to tell the person. */
function toProposalBody(values: Values): { body: Record<string, unknown> } | { error: string } {
    const common = {
        leadId: number(values.leadId),
        firstName: values.firstName,
        payment: values.payment,
        validityDays: number(values.validityDays),
    };
    if (values.form === 'aereo') {
        const quotation = values.quotation ?? '';
        if (quotation.length > MAX_QUOTATION_LENGTH) return { error: 'O JSON da cotação é grande demais.' };
        try {
            return { body: { type: 'aereo', ...common, option: number(values.option), quotation: JSON.parse(quotation) } };
        } catch {
            return { error: 'O JSON da cotação está incompleto. Copie tudo, da primeira à última chave.' };
        }
    }
    const titles = parseTitles(values.titles ?? '');
    if (!titles) return { error: 'Escreva cada nome de item como: nome na operadora = nome para o cliente.' };
    return {
        body: {
            type: 'infotravel',
            ...common,
            redirectUrl: values.redirectUrl,
            ...(titles.length > 0 ? { titles } : {}),
            // Any value but the exact one of "Criar link" never creates anything.
            dryRun: values.action !== 'create',
        },
    };
}

/** Prefills the names field, keeping the titles already written. */
function withItemNames(values: Values, items: ReadonlyArray<{ name: string }>): Values {
    const written = new Map((parseTitles(values.titles ?? '') ?? []).map(({ item, title }) => [nameKey(item), title]));
    // One line per name, as `itemTitlesSchema` accepts one title per normalized name.
    const names = new Map(items.map(({ name }) => [nameKey(name), name]));
    return { ...values, titles: [...names].map(([key, name]) => `${name} = ${written.get(key) ?? ''}`.trimEnd()).join('\n') };
}

async function readValues(request: Request): Promise<Values | null> {
    try {
        const params = new URLSearchParams(new TextDecoder().decode(await readBodyWithLimit(request, MAX_BODY_BYTES)));
        return Object.fromEntries(FIELDS.flatMap((name) => {
            const value = params.get(name)?.trim();
            return value ? [[name, value]] : [];
        }));
    } catch {
        return null;
    }
}

async function submit(values: Values, requestId: string, deps: CreateProposalDeps): Promise<Response> {
    const input = toProposalBody(values);
    if ('error' in input) return html(renderPage(values, errorBox(input.error)), 400);

    if (input.body.dryRun !== true) {
        if (!z.uuid().safeParse(values.submission).success) {
            return html(renderPage(values, errorBox('Não foi possível conferir o envio. Tente de novo.')), 400);
        }
        let claimed: boolean;
        try {
            claimed = await claimProposalSubmission(values.submission ?? '', deps);
        } catch {
            logger.error('PROPOSAL_FORM', { requestId, stage: 'claim_failed' });
            return html(renderPage(values, errorBox(ERRORS.STORE_UNAVAILABLE)), 503);
        }
        if (!claimed) {
            return html(renderPage({}, errorBox('Este formulário já tinha sido enviado, então nada novo foi criado. Se a proposta foi criada, o link está nas notas do lead no Odoo.')), 409);
        }
    }

    const response = await createProposal(input.body, requestId, deps);
    const result = resultSchema.safeParse(await response.json().catch(() => null));
    if (!result.success) {
        logger.error('PROPOSAL_FORM', { requestId, stage: 'unexpected_result' });
        return html(renderPage(values, errorBox('Não foi possível confirmar se a proposta foi criada. Confira o lead no Odoo antes de tentar de novo.')), 502);
    }
    const { code = '', reason, items, data } = result.data;
    if (!response.ok || !data) {
        const message = AEREO_ERRORS[reason as AereoQuotationError] ?? ERRORS[code] ?? 'Não foi possível criar a proposta.';
        return html(renderPage(items ? withItemNames(values, items) : values, errorBox(message)), response.status);
    }

    if (!data.url || !data.previewUrl || !data.expiresAt) {
        const names = data.items ?? [];
        const message = data.mode === 'redirect'
            ? 'A operadora não liberou os dados desta cotação. O link vai abrir a página da operadora, sem nome, pagamento nem nomes de itens.'
            : names.length > 0
                ? 'Os nomes da cotação estão no campo "Nomes dos itens". Complete só os que ficaram confusos. Nada foi criado ainda.'
                : 'Esta cotação não tem traslados, passeios nem ingressos para renomear. Nada foi criado ainda.';
        return html(renderPage(names.length > 0 ? withItemNames(values, names) : values, `<div class="result" role="status"><p>${escapeHtml(message)}</p></div>`));
    }

    const modeMessage = data.mode === 'page'
        ? 'O cliente vai ver a página da Anhangá.'
        : 'O cliente vai ver a página da operadora, porque ela não liberou os dados da cotação. Nome, pagamento e nomes de itens não aparecem.';
    // An empty form: sending the same one again would create a second link.
    return html(renderPage({}, `<div class="result" role="status">
<h2>Proposta criada</h2>
<p><strong>Link do cliente:</strong><br>${escapeHtml(data.url)}</p>
<p><a href="${escapeHtml(data.previewUrl)}" target="_blank" rel="noopener noreferrer">Conferir a prévia</a>, que não conta como abertura. Não abra o link do cliente.</p>
<p>${escapeHtml(modeMessage)} Vale até ${escapeHtml(SAO_PAULO_DATE_TIME.format(new Date(data.expiresAt)))}.</p>
<p>${escapeHtml(NOTE_MESSAGES[data.crmNote ?? ''] ?? NOTE_MESSAGES.failed)}</p>
</div>`), 201);
}

export interface ProposalFormDeps extends CreateProposalDeps {
    checkAccess?: (request: Request, config: AccessConfig) => Promise<AccessCheck>;
}

export async function handleProposalFormRequest(request: Request, deps: ProposalFormDeps = {}): Promise<Response> {
    const requestId = createRequestId();
    if (request.method !== 'GET' && request.method !== 'POST') {
        return plain('Método não permitido.', 405, { Allow: 'GET, POST' });
    }

    const config = getAccessConfig();
    if (!config) {
        logger.error('PROPOSAL_FORM', { requestId, stage: 'config_missing' });
        return plain('Página não configurada.', 503);
    }

    const rate = await checkRateLimit(getClientIP(request), {
        limit: RATE_LIMIT_MAX_REQUESTS,
        windowMs: RATE_LIMIT_WINDOW_MS,
        prefix: 'ratelimit:proposal-form',
    });
    if (!rate.allowed) {
        logger.warn('PROPOSAL_FORM', { requestId, stage: 'rate_limited', subjectKey: rate.subjectKey });
        return rate.serviceUnavailable
            ? plain('Serviço temporariamente indisponível.', 503)
            : plain('Muitas requisições. Tente de novo em um minuto.', 429, { 'Retry-After': String(Math.ceil(rate.resetIn / 1000)) });
    }

    const access = await (deps.checkAccess ?? checkAccessToken)(request, config);
    if (access !== 'allowed') {
        logger.warn('PROPOSAL_FORM', { requestId, stage: `access_${access}` });
        return access === 'denied' ? plain('Acesso negado.', 403) : plain('Não foi possível conferir o acesso agora.', 503);
    }

    if (request.method === 'GET') return html(renderPage());

    // The Access session is a cookie: another site must not submit this form with it.
    if (request.headers.get('origin') !== new URL(request.url).origin) {
        logger.warn('PROPOSAL_FORM', { requestId, stage: 'origin_mismatch' });
        return plain('Origem não permitida.', 403);
    }

    const values = await readValues(request);
    if (!values) return html(renderPage({}, errorBox('Não foi possível ler o formulário.')), 400);
    return submit(values, requestId, deps);
}
