import { useCallback, useState } from 'react';
import { useAntiBot } from './useAntiBot';
import { getTrackingDataObject, getChatbotWhatsAppUrl } from '../utils/whatsapp';
import type { LeadTracking, LeadUtms, SubmitLeadRequest } from '../types/leadCapture';
import { detectBot } from '../lib/bot-detection';
import { cleanString, normalizeNullable, normalizeWhatsappNumber } from '../lib/lead-logic';
import { extractUtms, normalizeLeadTracking } from '../lib/tracking-normalization';
import { readAdsConsentReceipt } from '../lib/consent';
import { describeSubmitFailure, isSubmitConfirmed } from '../lib/submit-confirmation';
import { pushGenerateLeadConversionEvent } from '../utils/generate-lead-analytics';

export interface LeadDraft {
    firstName: string;
    lastName: string;
    email: string;
    whatsapp: string;
    bantSummary: string;
    origin: string;
    destination: string;
    dates: string;
    baggagePreference: string;
    empresa?: string;
    cargo?: string;
    referred?: string;
}

export type LeadDraftPartial = Partial<LeadDraft>;

type SubmitLeadResponseData = {
    ok?: boolean;
    error?: string;
    code?: string;
    requestId?: string;
    warning?: string;
};

export type SubmitLeadHookResult =
    | {
        ok: true;
        requestId: string;
        warning?: string;
    }
    | {
        ok: false;
        requestId?: string;
        error: string;
        code: string;
        status?: number;
    };

type SubmitLeadSuccessResult = Extract<SubmitLeadHookResult, { ok: true }>;
type SubmitLeadFailureResult = Extract<SubmitLeadHookResult, { ok: false }>;

const EMPTY_LEAD_DRAFT: LeadDraft = {
    firstName: '',
    lastName: '',
    email: '',
    whatsapp: '',
    bantSummary: '',
    origin: '',
    destination: '',
    dates: '',
    baggagePreference: '',
    empresa: '',
    cargo: '',
    referred: '',
};

function cleanValue(value: unknown): string {
    return cleanString(value);
}

function mergeLeadDraft(base: LeadDraft, overrides: LeadDraftPartial): LeadDraft {
    return {
        ...base,
        ...overrides,
    };
}

function asResponseData(value: unknown): SubmitLeadResponseData {
    if (!value || typeof value !== 'object') {
        return {};
    }

    return value as SubmitLeadResponseData;
}

function parseResponseData(value: string): SubmitLeadResponseData {
    if (!value) return {};

    try {
        return asResponseData(JSON.parse(value));
    } catch {
        return {};
    }
}

function captureInitialTracking(): LeadTracking {
    return normalizeLeadTracking(getTrackingDataObject());
}

function referralFromTracking(tracking?: LeadTracking | null): string {
    return cleanValue(tracking?.extras?.ref);
}

function resolveSubmitLeadEndpoint(): string {
    return '/api/submit-lead';
}

function isHtmlPayload(value: string): boolean {
    const normalized = value.trim().toLowerCase();
    return normalized.startsWith('<!doctype html') || normalized.startsWith('<html');
}

function truncateResponseText(value: string): string {
    const normalized = value.trim().replace(/\s+/g, ' ');
    return normalized.length > 180 ? `${normalized.slice(0, 177)}...` : normalized;
}

export function createLeadEventId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return `lead_${crypto.randomUUID()}`;
    }

    return `lead_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function tripFields(trip: Pick<LeadDraftPartial, 'origin' | 'dates' | 'baggagePreference'>) {
    return {
        originCity: normalizeNullable(trip.origin, 255) ?? undefined,
        dates: normalizeNullable(trip.dates, 255) ?? undefined,
        baggagePreference: normalizeNullable(trip.baggagePreference, 255) ?? undefined,
    };
}

export function buildSubmitLeadPayload(
    leadDraft: LeadDraft,
    overrides: LeadDraftPartial,
    latestTracking: LeadTracking,
    latestUtms: LeadUtms,
    eventId?: string,
): SubmitLeadRequest {
    const merged = mergeLeadDraft(leadDraft, overrides);
    const payload: SubmitLeadRequest = {
        firstName: cleanValue(merged.firstName),
        lastName: cleanValue(merged.lastName),
        email: cleanValue(merged.email).toLowerCase(),
        whatsapp: normalizeWhatsappNumber(merged.whatsapp) ?? '',
        event_id: eventId,
        bantSummary: cleanValue(merged.bantSummary),
        destination: cleanValue(merged.destination),
        ...tripFields(merged),
        utms: latestUtms,
        tracking: {
            ...latestTracking,
            ...latestUtms,
        },
        attributionConsent: readAdsConsentReceipt(),
    };
    const empresa = cleanValue(merged.empresa);
    const cargo = cleanValue(merged.cargo);
    const referred = cleanValue(merged.referred) || referralFromTracking(latestTracking);

    if (empresa) payload.empresa = empresa;
    if (cargo) payload.cargo = cargo;
    if (referred) payload.referred = referred;

    return payload;
}

export function isPreparedSubmitLeadRequest(value: LeadDraftPartial | SubmitLeadRequest): value is SubmitLeadRequest {
    const candidate = value as Partial<SubmitLeadRequest>;

    return Boolean(
        candidate
        && typeof candidate.firstName === 'string'
        && typeof candidate.lastName === 'string'
        && typeof candidate.email === 'string'
        && typeof candidate.whatsapp === 'string'
        && typeof candidate.bantSummary === 'string'
        && typeof candidate.destination === 'string'
        && candidate.utms
        && typeof candidate.utms === 'object',
    );
}

export type LeadFormType = 'ai_chatbot_lead' | 'event_lead' | 'corporate_lead';

export function pushGenerateLeadDataLayerEvent(
    payload: SubmitLeadRequest,
    formType: LeadFormType = 'ai_chatbot_lead',
): void {
    if (typeof window === 'undefined' || !window.dataLayer) {
        return;
    }

    // 1. Internal generation event
    pushGenerateLeadConversionEvent({
        eventId: payload.event_id,
        destination: payload.destination,
        utms: payload.utms,
        tracking: payload.tracking,
    });

    // 2. Unified form submission event for GA4/Ads
    window.dataLayer.push({
        event: 'form_submission',
        form_type: formType,
        form_id: payload.event_id,
        destination: 'whatsapp',
        page_location: window.location.href,
    });
}

function getSubmitLeadValidationError(payload: SubmitLeadRequest): string | null {
    if (!payload.firstName || !payload.lastName || !payload.email || !payload.whatsapp || !payload.bantSummary || !payload.destination) {
        return 'Preencha todos os campos obrigatórios (incluindo destino) antes de enviar.';
    }

    return null;
}

type ParsedSubmitLeadResponse = {
    responseRequestId?: string;
    responseText: string;
    rawData: SubmitLeadResponseData;
};

async function parseSubmitLeadResponse(response: Response): Promise<ParsedSubmitLeadResponse> {
    const responseText = await response.text();

    return {
        responseText,
        rawData: parseResponseData(responseText),
        responseRequestId: response.headers.get('x-request-id') || undefined,
    };
}

function buildSubmitLeadErrorResult(
    status: number,
    parsed: ParsedSubmitLeadResponse,
): SubmitLeadFailureResult {
    const apiError = typeof parsed.rawData.error === 'string'
        ? parsed.rawData.error
        : parsed.responseText && !isHtmlPayload(parsed.responseText)
            ? truncateResponseText(parsed.responseText)
            : `Falha ao enviar lead (status ${status}).`;
    const apiCode = typeof parsed.rawData.code === 'string'
        ? parsed.rawData.code
        : 'API_ERROR';

    return {
        ok: false,
        requestId: parsed.rawData.requestId || parsed.responseRequestId,
        error: apiError,
        code: apiCode,
        status,
    };
}

function buildSubmitLeadSuccessResult(parsed: ParsedSubmitLeadResponse): SubmitLeadSuccessResult {
    return {
        ok: true,
        requestId: typeof parsed.rawData.requestId === 'string'
            ? parsed.rawData.requestId
            : (parsed.responseRequestId || 'unknown'),
        warning: typeof parsed.rawData.warning === 'string' ? parsed.rawData.warning : undefined,
    };
}

function buildNetworkErrorResult(requestError: unknown): SubmitLeadFailureResult {
    const message = requestError instanceof Error
        ? requestError.message
        : 'Falha de rede ao enviar lead.';

    return {
        ok: false,
        error: message,
        code: 'NETWORK_ERROR',
    };
}

export function useLeadCapture() {
    const { getAntiBotFields, honeypotProps } = useAntiBot();
    const [tracking, setTracking] = useState<LeadTracking>(() => captureInitialTracking());
    const [utms, setUtms] = useState<LeadUtms>(() => extractUtms(captureInitialTracking()));
    const [leadDraft, setLeadDraftState] = useState<LeadDraft>(EMPTY_LEAD_DRAFT);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Tracking is captured at first render by the lazy `useState` initializers above
    // (which run on the client during hydration too), and re-captured fresh at submit
    // time via `refreshTrackingState()`. An extra post-mount effect that re-set the
    // identical value was redundant — no consumer reads `tracking`/`utms` reactively.

    const refreshTrackingState = (): { tracking: LeadTracking; utms: LeadUtms } => {
        const latestTracking = captureInitialTracking();
        const latestUtms = extractUtms(latestTracking);
        setTracking(latestTracking);
        setUtms(latestUtms);

        return { tracking: latestTracking, utms: latestUtms };
    };

    const setLeadDraft = useCallback((partial: LeadDraftPartial): void => {
        setLeadDraftState((prev) => mergeLeadDraft(prev, partial));
    }, []);

    const resetLeadDraft = (): void => {
        setLeadDraftState(EMPTY_LEAD_DRAFT);
        setError(null);
    };

    const prepareLeadSubmitPayload = (
        overrides: LeadDraftPartial = {},
        eventId: string = createLeadEventId(),
    ): SubmitLeadRequest => {
        const { tracking: latestTracking, utms: latestUtms } = refreshTrackingState();
        return buildSubmitLeadPayload(leadDraft, overrides, latestTracking, latestUtms, eventId);
    };

    const submitLead = async (
        input: LeadDraftPartial | SubmitLeadRequest = {},
        options: {
            eventId?: string;
            pushDataLayerEvent?: boolean;
            formType?: LeadFormType;
            /** E-mail-marketing opt-in → Odoo x_lgpd_consent. */
            marketingOptIn?: boolean;
        } = {},
    ): Promise<SubmitLeadHookResult> => {
        setError(null);
        setIsSubmitting(true);

        const basePayload = isPreparedSubmitLeadRequest(input)
            ? input
            : prepareLeadSubmitPayload(input, options.eventId ?? createLeadEventId());
        const payload: SubmitLeadRequest = options.marketingOptIn === undefined
            ? basePayload
            : { ...basePayload, marketingOptIn: options.marketingOptIn };
        const validationError = getSubmitLeadValidationError(payload);

        if (validationError) {
            setIsSubmitting(false);
            setError(validationError);

            return {
                ok: false,
                error: validationError,
                code: 'VALIDATION_ERROR',
            };
        }

        try {
            const antiBotFields = getAntiBotFields();
            const response = await fetch(resolveSubmitLeadEndpoint(), {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ ...payload, ...antiBotFields }),
            });

            const parsed = await parseSubmitLeadResponse(response);

            if (!response.ok) {
                const failure = buildSubmitLeadErrorResult(response.status, parsed);
                setError(failure.error);
                setIsSubmitting(false);
                return failure;
            }

            // The handler deliberately mirrors success on a silent drop. Check
            // the exact signals sent, not a new elapsed time after the fetch.
            const confirmed = isSubmitConfirmed(response, parsed.rawData);
            if (options.formType === 'ai_chatbot_lead' && (!confirmed || detectBot(antiBotFields).bot)) {
                setIsSubmitting(false);
                return { ok: false, code: 'UNCONFIRMED', error: 'Não foi possível confirmar o atendimento. Tente novamente.' };
            }

            if (!confirmed) {
                const failure: SubmitLeadFailureResult = {
                    ok: false,
                    requestId: parsed.rawData.requestId || parsed.responseRequestId,
                    ...describeSubmitFailure(response, parsed.rawData, 'Falha ao enviar lead'),
                    status: response.status,
                };
                setError(failure.error);
                setIsSubmitting(false);
                return failure;
            }

            if (options.pushDataLayerEvent !== false) {
                pushGenerateLeadDataLayerEvent(payload, options.formType);
            }
            setIsSubmitting(false);
            return buildSubmitLeadSuccessResult(parsed);
        } catch (requestError: unknown) {
            const failure = buildNetworkErrorResult(requestError);
            setError(failure.error);
            setIsSubmitting(false);
            return failure;
        }
    };

    return {
        utms,
        tracking,
        leadDraft,
        isSubmitting,
        error,
        honeypotProps,
        getLeadWhatsAppUrl: getChatbotWhatsAppUrl,
        prepareLeadSubmitPayload,
        setLeadDraft,
        resetLeadDraft,
        submitLead,
    };
}
