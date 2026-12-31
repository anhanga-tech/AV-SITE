import type { ContentListUnion } from '@google/genai';
import { checkRateLimit } from '../lib/rate-limit';
import { buildCorsHeaders, buildRateLimitHeaders as buildStandardRateLimitHeaders, getClientIP, readJsonBodyWithLimit } from '../lib/network';
import { logger } from '../lib/logger';
import { budgetTool } from '../lib/ai/tools';
import { SYSTEM_INSTRUCTION } from '../lib/ai/prompt';
import {
    buildGeminiClientOptions,
    resolveGeminiProviderConfig,
    type GeminiProviderConfig,
} from '../lib/ai/gemini-config';
import { buildGenerateHandoff, type GenerateHandoff } from '../lib/ai/handoff';
import type { BudgetToolArgs } from '../lib/ai/types';
import {
    resolveMaxMessageLength,
    hasOversizedMessage,
    hasOversizedPayload,
    trimContentsToBudget,
    MAX_MODEL_HISTORY_CHARS,
    extractBudgetToolCallFromText,
    stripToolCallJsonBlock,
    extractChipsFromText,
    normalizeText,
} from '../lib/ai/utils';
import {
    validateBudgetToolArgs,
    buildSafetyMessage,
    buildRefinementMessage,
} from '../lib/ai/validation';
import { GenerateRequestSchema } from '../lib/schemas/generate';

// Configuration
// Upper bound on the raw body (MAX_CONTENTS_TOTAL_LENGTH is 200k chars; JSON escapes/UTF-8 can inflate it).
const MAX_REQUEST_BODY_BYTES = 1_048_576;
const RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1 minute window
const RATE_LIMIT_MAX_REQUESTS = 10; // Max 10 requests per minute per IP
// Bounds the output cost of one call (the model default is 64k). The limit also counts
// thinking tokens, so it leaves ample room above the short replies the prompt asks for.
const MAX_OUTPUT_TOKENS = 2048;
const GEMINI_3_DEFAULT_TEMPERATURE = 1.0;
const LEGACY_DEFAULT_TEMPERATURE = 0.7;
const HANDOFF_READY_MESSAGE = 'Perfeito. Seu pré-atendimento está pronto. Preencha seus dados abaixo para continuar com nossa equipe.';
// Server-side fallback for when a textual-handoff repair attempt still carries an
// invalid CTA (e.g. a bare "wa.me/..." mention with no URL scheme, which
// stripUnsafeWhatsAppLinks does not remove). Mirrors the client-side
// INVALID_HANDOFF_MESSAGE in services/geminiService.ts so the API never exposes
// unsanitized model output to callers that bypass that client-only safety net.
const HANDOFF_REPAIR_UNSAFE_FALLBACK_MESSAGE = 'Tive um problema para concluir seu atendimento agora. Pode reformular sua última mensagem?';
const HANDOFF_REPAIR_SYSTEM_INSTRUCTION = `${SYSTEM_INSTRUCTION}

HANDOFF_REPAIR_POLICY
- Sua tarefa agora é APENAS revisar o histórico e concluir o handoff corretamente.
- Se os dados mínimos já estiverem disponíveis, use SOMENTE a ferramenta generate_budget_link.
- Se ainda faltar dado obrigatório, responda com uma única mensagem curta pedindo apenas o dado faltante.
- É proibido encerrar com link manual, markdown de CTA, URL, ou instrução para clicar no WhatsApp.
- Não escreva JSON manual de ferramenta. Use a ferramenta real quando o handoff estiver pronto.`;

interface ApiErrorShape {
    status?: number;
    message?: string;
    error?: {
        message?: string;
        status?: string | number;
    };
}

interface ResponseFunctionCall {
    name?: string;
    args?: unknown;
}

interface ResponsePartShape {
    text?: string | null;
    functionCall?: ResponseFunctionCall;
}

interface ResponseCandidateShape {
    content?: {
        parts?: ResponsePartShape[];
    };
    finishReason?: string | null;
}

export interface ModelResponseShape {
    candidates?: ResponseCandidateShape[];
    promptFeedback?: {
        blockReason?: string | null;
    };
    responseId?: string;
    modelVersion?: string;
    text?: string | null;
}

interface GenerateSuccessBody {
    text: string;
    chips?: string[];
    functionCall?: ResponseFunctionCall;
    handoff?: GenerateHandoff;
}

interface RequestModelResponseOptions {
    systemInstruction?: string;
    temperature?: number;
}

interface BuildGenerateSuccessOptions {
    apiKey: string;
    modelName: string;
    contents: unknown[];
    clientOptions?: GeminiClientOptions;
    repairModelResponse?: (repairContents: unknown[]) => Promise<ModelResponseShape>;
}

type ResolvedGeminiProviderConfig = Exclude<GeminiProviderConfig, { ok: false }>;
type GeminiClientOptions = ReturnType<typeof buildGeminiClientOptions>;

function buildJsonResponse(
    body: unknown,
    status: number,
    corsHeaders: Record<string, string>,
): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
    });
}

function resolveTemperature(modelName: string): number {
    const envValue = Number(process.env.GEMINI_TEMPERATURE);

    if (Number.isFinite(envValue) && envValue >= 0) {
        return envValue;
    }

    return modelName.startsWith('gemini-3') ? GEMINI_3_DEFAULT_TEMPERATURE : LEGACY_DEFAULT_TEMPERATURE;
}

function collectTextParts(parts: Array<{ text?: string | null }> | undefined): string | undefined {
    if (!parts || parts.length === 0) return undefined;

    const text = parts
        .flatMap((part) => {
            const t = typeof part.text === 'string' ? part.text.trim() : '';
            return t ? [t] : [];
        })
        .join('\n')
        .trim();

    return text || undefined;
}

function buildEmptyModelResponseMessage(): string {
    return 'Não consegui gerar uma resposta agora. Pode reformular sua pergunta de viagem e tentar novamente?';
}

const GEMINI_BILLING_ERROR_CODE = 'GEMINI_BILLING_ERROR';
const GEMINI_BILLING_SENTRY_MESSAGE = 'Gemini billing credits exhausted';
const GEMINI_UPSTREAM_UNAVAILABLE_MESSAGE = 'Serviço de IA temporariamente indisponível';

// Gemini uses HTTP 402, and sometimes only the JSON body (`code: 402` /
// "prepayment credits are depleted" / RESOURCE_EXHAUSTED), when the project
// has no prepaid credits left. RESOURCE_EXHAUSTED on its own is also how
// rate limits are spelled, so a 429 stays a rate limit.
function isGeminiBillingExhausted(normalized: { status?: number; message: string }): boolean {
    if (normalized.status === 402) return true;
    if (normalized.status === 429 || normalized.status === 401 || normalized.status === 403) return false;

    const message = normalized.message;
    if (/"code"\s*:\s*402\b/.test(message)) return true;
    if (/prepayment credits|credits are depleted/i.test(message)) return true;
    return /RESOURCE_EXHAUSTED/i.test(message) && /credit|billing|prepay|depleted/i.test(message);
}

function reportGeminiProxyError(
    error: unknown,
    normalized: { status?: number; message: string },
    billingExhausted: boolean,
): void {
    if (billingExhausted) {
        // The SDK's ApiError message is the raw upstream JSON. Capturing that
        // object makes the Sentry issue title a billing blob. A dedicated
        // Error keeps one stable title, and the tags say which code it is.
        const upstreamStatus = normalized.status === 402 || /"code"\s*:\s*402\b/.test(normalized.message)
            ? '402'
            : 'billing_exhausted';
        logger.error(
            GEMINI_BILLING_SENTRY_MESSAGE,
            new Error(GEMINI_BILLING_SENTRY_MESSAGE),
            {
                gemini_error_code: GEMINI_BILLING_ERROR_CODE,
                upstream_status: upstreamStatus,
            },
        );
        return;
    }

    // Upstream errors may quote the prompt. Keep the status without forwarding the body.
    logger.error('SERVER: Error proxying to Gemini', {
        status: normalized.status,
        errorClass: error instanceof Error ? error.constructor.name : 'UnknownError',
    });
}

function normalizeError(error: unknown): { status?: number; message: string } {
    if (!error || typeof error !== 'object') {
        return { message: 'Unknown error' };
    }

    const candidate = error as ApiErrorShape;
    const nestedMessage = candidate.error?.message;

    return {
        status: typeof candidate.status === 'number' ? candidate.status : undefined,
        message: nestedMessage || candidate.message || 'Unknown error',
    };
}

function buildMethodNotAllowedResponse(corsHeaders: Record<string, string>): Response {
    return buildJsonResponse({ error: 'Method not allowed' }, 405, corsHeaders);
}

function buildRateLimitHeaders(rateLimit: { resetIn: number; remaining: number }): Record<string, string> {
    return {
        ...buildStandardRateLimitHeaders(rateLimit, RATE_LIMIT_MAX_REQUESTS),
        'X-RateLimit-Remaining': String(rateLimit.remaining),
        'X-RateLimit-Reset': String(Math.ceil(rateLimit.resetIn / 1000)),
    };
}

async function getRateLimitState(
    request: Request,
    corsHeaders: Record<string, string>,
): Promise<Response | { rateLimit: Awaited<ReturnType<typeof checkRateLimit>> }> {
    const clientIP = getClientIP(request);
    const rateLimit = await checkRateLimit(clientIP, {
        limit: RATE_LIMIT_MAX_REQUESTS,
        windowMs: RATE_LIMIT_WINDOW_MS,
        prefix: 'ratelimit:generate',
    });

    if (rateLimit.allowed) {
        return { rateLimit };
    }

    if (rateLimit.serviceUnavailable) {
        logger.error('RATE_LIMIT', { subjectKey: rateLimit.subjectKey, stage: 'service_unavailable' });
        return buildJsonResponse({
            code: 'SERVICE_UNAVAILABLE',
            error: 'Serviço temporariamente indisponível. Tente novamente em instantes.',
        }, 503, corsHeaders);
    }

    logger.warn('RATE_LIMIT', {
        subjectKey: rateLimit.subjectKey,
        retryAfterSeconds: Math.ceil(rateLimit.resetIn / 1000),
    });
    return buildJsonResponse({
        error: 'Muitas requisições. Por favor, aguarde um momento.',
        retryAfter: Math.ceil(rateLimit.resetIn / 1000)
    }, 429, {
        'Retry-After': String(Math.ceil(rateLimit.resetIn / 1000)),
        ...buildRateLimitHeaders({ ...rateLimit, remaining: 0 }),
        ...corsHeaders
    });
}

function buildConfigErrorResponse(
    config: Extract<GeminiProviderConfig, { ok: false }>,
    corsHeaders: Record<string, string>,
): Response {
    logger.error('SERVER: Gemini provider configuration is incomplete', {
        missing: config.missing,
    });

    return buildJsonResponse({
        code: 'SERVER_CONFIG_ERROR',
        error: 'Erro interno de configuração'
    }, 500, corsHeaders);
}

function logProviderStatus(config: ResolvedGeminiProviderConfig): void {
    logger.info('SERVER: Gemini provider configured', {
        modelName: config.modelName,
        useGateway: config.useGateway,
        gatewayId: config.useGateway ? config.gatewayId : undefined,
    });

    if (config.useGateway && config.ignoredEnv.length > 0) {
        // Só nomes de variáveis: nunca valor, tamanho ou prefixo.
        logger.warn('SERVER: env vars ignored in AI Gateway BYOK mode', {
            ignoredEnv: config.ignoredEnv,
        });
    }
}

async function parseGenerateContents(
    request: Request,
    corsHeaders: Record<string, string>,
): Promise<unknown[] | Response> {
    let body: unknown;
    try {
        body = await readJsonBodyWithLimit(request, MAX_REQUEST_BODY_BYTES);
    } catch {
        return buildJsonResponse({ error: 'VALIDATION_ERROR', details: { formErrors: ['Corpo JSON inválido'], fieldErrors: {} } }, 400, corsHeaders);
    }

    const result = GenerateRequestSchema.safeParse(body);
    if (!result.success) {
        return buildJsonResponse(
            { error: 'VALIDATION_ERROR', details: result.error.flatten() },
            400,
            corsHeaders,
        );
    }

    const { contents } = result.data;

    if (hasOversizedPayload(contents)) {
        return buildJsonResponse({ error: 'VALIDATION_ERROR', details: { formErrors: ['Carga útil muito grande'], fieldErrors: {} } }, 400, corsHeaders);
    }

    const maxMessageLength = resolveMaxMessageLength(process.env.MAX_MESSAGE_LENGTH);
    if (hasOversizedMessage(contents, maxMessageLength)) {
        return buildJsonResponse({ error: 'Message too long' }, 400, corsHeaders);
    }

    const recentContents = trimContentsToBudget(contents, MAX_MODEL_HISTORY_CHARS);
    if (recentContents.length === 0) {
        return buildJsonResponse({ error: 'Message too long' }, 400, corsHeaders);
    }

    return recentContents;
}

async function requestModelResponse(
    clientOptions: GeminiClientOptions,
    modelName: string,
    contents: unknown[],
    options: RequestModelResponseOptions = {},
): Promise<ModelResponseShape> {
    const { GoogleGenAI } = await import("@google/genai");
    const ai = new GoogleGenAI(clientOptions);

    return await ai.models.generateContent({
        model: modelName,
        contents: contents as ContentListUnion,
        config: {
            tools: [{ functionDeclarations: [budgetTool] }],
            systemInstruction: options.systemInstruction || SYSTEM_INSTRUCTION,
            maxOutputTokens: MAX_OUTPUT_TOKENS,
            // Gemini 3.5 Flash-Lite depreca os parâmetros de amostragem.
            ...(modelName === 'gemini-3.5-flash-lite'
                ? {}
                : { temperature: options.temperature ?? resolveTemperature(modelName) }),
        }
    }) as ModelResponseShape;
}

function containsWhatsAppUrl(text?: string): boolean {
    if (!text) return false;
    return /wa\.me|api\.whatsapp\.com/i.test(text);
}

const WHATSAPP_URL_SIGNAL = 'whatsapp_url';

function detectInvalidTextualHandoffSignal(text?: string): string | undefined {
    if (!text) return undefined;
    if (containsWhatsAppUrl(text)) return WHATSAPP_URL_SIGNAL;

    const normalized = normalizeText(text);
    const invalidSignals = [
        'clique aqui para receber seu orcamento',
        'clique no link abaixo',
        'finalizar seu atendimento',
        'falar com nossos especialistas',
        'preparei seu link direto',
        'preparei tudo por aqui',
        'orcamento personalizado',
    ];

    return invalidSignals.find((signal) => normalized.includes(signal));
}

export function containsInvalidTextualHandoff(text?: string): boolean {
    return detectInvalidTextualHandoffSignal(text) !== undefined;
}

function stripUnsafeWhatsAppLinks(text: string): string {
    return text
        .replace(/\[([^\]]+)\]\((https?:\/\/(?:wa\.me|api\.whatsapp\.com)[^)]+)\)/gi, '$1')
        .replace(/https?:\/\/(?:wa\.me|api\.whatsapp\.com)\S*/gi, '')
        .trim();
}

function buildHandoffRepairPrompt(originalText: string): string {
    return [
        'A resposta anterior tentou encerrar o atendimento com CTA textual/manual, o que é inválido.',
        'Reavalie apenas o histórico e a resposta anterior.',
        'Se já houver dados suficientes, use SOMENTE a ferramenta generate_budget_link.',
        'Se faltar dado obrigatório, responda com uma única pergunta curta, sem links, sem markdown e sem CTA externo.',
        '',
        'Resposta inválida anterior:',
        originalText,
    ].join('\n');
}

function getRepairClientOptions(options: BuildGenerateSuccessOptions): GeminiClientOptions {
    if (!options.clientOptions) {
        throw new Error('Gemini client options are required to repair textual handoff');
    }

    return options.clientOptions;
}

function extractModelOutput(
    response: ModelResponseShape,
): { responseText?: string; responseFunctionCall?: ResponseFunctionCall } {
    const candidate = response.candidates?.[0];
    const parts = candidate?.content?.parts;

    // Gemini can return a non-array `parts` on certain safety stops or malformed upstream responses
    const textPart = Array.isArray(parts) ? collectTextParts(parts) : undefined;
    const functionCallPart = Array.isArray(parts) ? parts.find((part) => part.functionCall) : undefined;

    let responseText = response.text?.trim() || textPart;
    let responseFunctionCall = functionCallPart?.functionCall;

    if (!responseFunctionCall && responseText) {
        const fallbackToolCall = extractBudgetToolCallFromText(responseText);
        if (fallbackToolCall) {
            responseFunctionCall = fallbackToolCall;
            responseText = stripToolCallJsonBlock(responseText)
                || 'Prontinho! ✨ Preparei seu link direto para falar com nossos especialistas. É só clicar abaixo 👇';
        }
    }

    return { responseText, responseFunctionCall };
}

function logEmptyModelResponse(response: ModelResponseShape): void {
    const candidate = response.candidates?.[0];
    const promptBlockReason = response.promptFeedback?.blockReason;

    if (promptBlockReason) {
        logger.warn('SERVER: Gemini blocked prompt', {
            blockReason: promptBlockReason,
            responseId: response.responseId,
            modelVersion: response.modelVersion,
        });
        return;
    }

    logger.warn('SERVER: Gemini returned empty payload', {
        finishReason: candidate?.finishReason,
        responseId: response.responseId,
        modelVersion: response.modelVersion,
    });
}

function ensureResponseText(
    response: ModelResponseShape,
    output: { responseText?: string; responseFunctionCall?: ResponseFunctionCall },
): { responseText: string; responseFunctionCall?: ResponseFunctionCall } {
    if (output.responseText || output.responseFunctionCall) {
        return {
            responseText: output.responseText || '',
            responseFunctionCall: output.responseFunctionCall,
        };
    }

    logEmptyModelResponse(response);
    return {
        responseText: buildEmptyModelResponseMessage(),
        responseFunctionCall: output.responseFunctionCall,
    };
}

function normalizeBudgetToolResponse(
    output: { responseText: string; responseFunctionCall?: ResponseFunctionCall },
): { responseText: string; responseFunctionCall?: ResponseFunctionCall } {
    if (output.responseFunctionCall?.name !== 'generate_budget_link') {
        return output;
    }

    const validation = validateBudgetToolArgs(output.responseFunctionCall.args);
    if (validation.safetyBlock) {
        return {
            responseText: buildSafetyMessage(validation.safetyBlock),
        };
    }

    if (!validation.valid || !validation.normalizedArgs) {
        return {
            responseText: buildRefinementMessage(validation.missing),
        };
    }

    return {
        responseText: output.responseText,
        responseFunctionCall: {
            name: 'generate_budget_link',
            args: { ...validation.normalizedArgs },
        },
    };
}

function buildStructuredHandoff(
    responseFunctionCall: ResponseFunctionCall | undefined,
    source: GenerateHandoff['source'],
): GenerateHandoff | undefined {
    if (responseFunctionCall?.name !== 'generate_budget_link') {
        return undefined;
    }

    const args = responseFunctionCall.args;
    if (!args || typeof args !== 'object') {
        return undefined;
    }

    return buildGenerateHandoff(args as BudgetToolArgs, source);
}

async function repairTextualHandoff(
    response: ModelResponseShape,
    responseText: string,
    options: BuildGenerateSuccessOptions,
    matchedSignal: string,
): Promise<GenerateSuccessBody | null> {
    logger.warn('SERVER: invalid textual handoff detected', {
        responseId: response.responseId,
        modelVersion: response.modelVersion,
        outputLength: responseText.length,
        matchedSignal,
    });

    const repairContents = [
        ...options.contents,
        { role: 'model', parts: [{ text: responseText }] },
        { role: 'user', parts: [{ text: buildHandoffRepairPrompt(responseText) }] },
    ];

    const repairResponse = options.repairModelResponse
        ? await options.repairModelResponse(repairContents)
        : await requestModelResponse(getRepairClientOptions(options), options.modelName, repairContents, {
            systemInstruction: HANDOFF_REPAIR_SYSTEM_INSTRUCTION,
        });

    const repairRawOutput = extractModelOutput(repairResponse);
    const repairValidation = repairRawOutput.responseFunctionCall?.name === 'generate_budget_link'
        ? validateBudgetToolArgs(repairRawOutput.responseFunctionCall.args)
        : undefined;
    const repairNormalizedOutput = normalizeBudgetToolResponse(ensureResponseText(repairResponse, repairRawOutput));
    const repairedHandoff = buildStructuredHandoff(repairNormalizedOutput.responseFunctionCall, 'repair');

    if (repairedHandoff) {
        logger.info('SERVER: handoff repaired', {
            responseId: response.responseId,
            repairResponseId: repairResponse.responseId,
            source: repairedHandoff.source,
        });

        return {
            text: HANDOFF_READY_MESSAGE,
            functionCall: repairNormalizedOutput.responseFunctionCall,
            handoff: repairedHandoff,
        };
    }

    logger.warn('SERVER: handoff repair failed', {
        responseId: response.responseId,
        repairResponseId: repairResponse.responseId,
        missing: repairValidation?.missing || [],
    });

    // The repair pass can itself still carry an invalid CTA (e.g. a bare
    // "wa.me/..." mention with no URL scheme, which stripUnsafeWhatsAppLinks
    // does not remove). stripUnsafeWhatsAppLinks alone is not sufficient here —
    // re-run the same detector used above so an unsanitized handoff never
    // reaches the response, regardless of which client called this endpoint.
    if (detectInvalidTextualHandoffSignal(repairNormalizedOutput.responseText)) {
        logger.warn('SERVER: handoff repair still unsafe, returning fallback message', {
            responseId: response.responseId,
            repairResponseId: repairResponse.responseId,
        });

        return {
            text: HANDOFF_REPAIR_UNSAFE_FALLBACK_MESSAGE,
        };
    }

    const { text, chips } = extractChipsFromText(stripUnsafeWhatsAppLinks(repairNormalizedOutput.responseText));

    return {
        text,
        chips,
    };
}

export async function buildGenerateSuccessBody(
    response: ModelResponseShape,
    options: BuildGenerateSuccessOptions,
): Promise<GenerateSuccessBody> {
    const rawOutput = extractModelOutput(response);
    const normalizedOutput = normalizeBudgetToolResponse(ensureResponseText(response, rawOutput));
    const handoff = buildStructuredHandoff(normalizedOutput.responseFunctionCall, 'tool');

    if (!handoff) {
        const matchedSignal = detectInvalidTextualHandoffSignal(normalizedOutput.responseText);
        if (matchedSignal) {
            const repaired = await repairTextualHandoff(response, normalizedOutput.responseText, options, matchedSignal);
            if (repaired) {
                return repaired;
            }
        }
    }

    const sanitizedText = stripUnsafeWhatsAppLinks(normalizedOutput.responseText);
    const { text, chips } = extractChipsFromText(sanitizedText);

    return {
        text,
        chips,
        functionCall: normalizedOutput.responseFunctionCall,
        handoff,
    };
}

export function buildGeminiErrorResponse(error: unknown, corsHeaders: Record<string, string>): Response {
    const normalized = normalizeError(error);
    const billingExhausted = isGeminiBillingExhausted(normalized);
    reportGeminiProxyError(error, normalized, billingExhausted);

    if (normalized.status === 401 || normalized.status === 403) {
        return buildJsonResponse({
            code: 'GEMINI_AUTH_ERROR',
            error: 'Erro de autenticação com o provedor de IA'
        }, 401, corsHeaders);
    }

    if (normalized.status === 429) {
        return buildJsonResponse({
            code: 'GEMINI_RATE_LIMIT',
            error: 'O serviço de IA atingiu o limite temporário de uso'
        }, 429, corsHeaders);
    }

    // Upstream 402 is our Gemini account running out of prepaid credits, not a
    // problem the traveler can fix. Keep HTTP 503 so the chat treats it as a
    // temporary outage (api conventions: upstream failures are 5xx) and use a
    // distinct code so Sentry and logs are not a generic GEMINI_UPSTREAM_ERROR.
    if (billingExhausted) {
        return buildJsonResponse({
            code: GEMINI_BILLING_ERROR_CODE,
            error: GEMINI_UPSTREAM_UNAVAILABLE_MESSAGE,
        }, 503, corsHeaders);
    }

    if (normalized.status === 404 && /model/i.test(normalized.message)) {
        return buildJsonResponse({
            code: 'GEMINI_MODEL_ERROR',
            error: 'Modelo Gemini inválido ou indisponível no servidor'
        }, 500, corsHeaders);
    }

    // Any remaining HTTP error from the upstream (gateway 404/400/other 4xx, or 5xx)
    // is treated as a temporary upstream unavailability rather than an internal error.
    if (normalized.status && normalized.status >= 400) {
        return buildJsonResponse({
            code: 'GEMINI_UPSTREAM_ERROR',
            error: GEMINI_UPSTREAM_UNAVAILABLE_MESSAGE,
        }, 503, corsHeaders);
    }

    // No HTTP status means a network-level failure (TypeError: Failed to fetch,
    // DNS error, connection refused, etc.) — report as internal error.
    return buildJsonResponse({
        code: 'GEMINI_INTERNAL_ERROR',
        error: 'Error processing request'
    }, 500, corsHeaders);
}

export default async function handler(request: Request) {
    const corsHeaders = buildCorsHeaders();

    if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (request.method !== 'POST') {
        return buildMethodNotAllowedResponse(corsHeaders);
    }

    // Once the rate-limit check passes, every subsequent response — success or
    // failure (config error, invalid payload, Gemini failure) — should carry the
    // checked quota so agents can self-throttle before an eventual 429, not just
    // learn about it once already denied.
    let responseHeaders = corsHeaders;

    try {
        const rateLimitState = await getRateLimitState(request, corsHeaders);
        if (rateLimitState instanceof Response) return rateLimitState;

        responseHeaders = { ...corsHeaders, ...buildRateLimitHeaders(rateLimitState.rateLimit) };

        const providerConfig = resolveGeminiProviderConfig();
        if (providerConfig.ok === false) {
            return buildConfigErrorResponse(providerConfig, responseHeaders);
        }

        logProviderStatus(providerConfig);

        const contents = await parseGenerateContents(request, responseHeaders);
        if (contents instanceof Response) return contents;

        const clientOptions = buildGeminiClientOptions(providerConfig);
        const response = await requestModelResponse(clientOptions, providerConfig.modelName, contents);
        const successBody = await buildGenerateSuccessBody(response, {
            apiKey: providerConfig.apiKey,
            modelName: providerConfig.modelName,
            contents,
            clientOptions,
        });

        return buildJsonResponse(successBody, 200, responseHeaders);
    } catch (error: unknown) {
        return buildGeminiErrorResponse(error, responseHeaders);
    }
}
