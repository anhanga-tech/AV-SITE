import { useCallback, useRef, useState } from 'react';
import { useAntiBot } from './useAntiBot';
import { getTrackingDataObject } from '../utils/whatsapp';
import { extractUtms, normalizeLeadTracking } from '../lib/tracking-normalization';
import { readAdsConsentReceipt } from '../lib/consent';
import { describeSubmitFailure } from '../lib/submit-confirmation';
import { describeRequestError, postSubmission } from '../lib/submit-request';
import type { LeadTracking, LeadUtms } from '../types/leadCapture';
import type { SubmitQuizRequest } from '../types/quiz';

export type SubmitQuizResult =
    | { ok: true; requestId: string; warning?: string }
    | { ok: false; requestId?: string; error: string; code: string; status?: number };

function captureTrackingState(): { tracking: LeadTracking; utms: LeadUtms } {
    const tracking = normalizeLeadTracking(getTrackingDataObject());
    return { tracking, utms: extractUtms(tracking) };
}

function pushQuizDataLayerEvent(payload: SubmitQuizRequest): void {
    if (typeof window === 'undefined' || !window.dataLayer) return;

    window.dataLayer.push({
        event: 'quiz_lead',
        quiz_profile: payload.profileKey,
        quiz_profile_name: payload.profileName,
        utm_source: payload.utms.utm_source,
        utm_medium: payload.utms.utm_medium,
        utm_campaign: payload.utms.utm_campaign,
        ga_client_id: payload.tracking?.cid,
        ga_session_id: payload.tracking?.sid,
        page_location: window.location.href,
    });

    window.dataLayer.push({
        event: 'form_submission',
        form_type: 'quiz_lead',
        form_id: 'quiz_anhanga',
        page_location: window.location.href,
    });
}

export function useQuizCapture() {
    const { getAntiBotFields, honeypotProps } = useAntiBot();
    const [isSubmitting, setIsSubmitting] = useState(false);
    const isLocallySubmitting = useRef(false);
    const [error, setError] = useState<string | null>(null);
    const [trackingState, setTrackingState] = useState(() => captureTrackingState());

    // useState setters are stable, so an empty dep list keeps submitQuiz's
    // reference stable across renders — consumers depend on it in their own
    // useCallback hooks (e.g. handlePhoneSubmit).
    const submitQuiz = useCallback(async (
        input: Pick<SubmitQuizRequest, 'firstName' | 'lastName' | 'email' | 'whatsapp' | 'profileKey' | 'profileName' | 'bantSummary' | 'destinos' | 'skipped' | 'newsletterOptIn'>,
        options?: { trackConversion?: boolean },
    ): Promise<SubmitQuizResult> => {
        if (isLocallySubmitting.current) {
            return { ok: false, error: 'Submissão em andamento', code: 'ALREADY_SUBMITTING' };
        }

        setError(null);
        setIsSubmitting(true);
        isLocallySubmitting.current = true;

        const latest = captureTrackingState();
        setTrackingState(latest);

        const payload: SubmitQuizRequest = {
            ...input,
            email: input.email.trim().toLowerCase(),
            firstName: input.firstName.trim(),
            lastName: input.lastName.trim(),
            skipped: input.skipped ?? false,
            sourcePage: typeof window !== 'undefined' ? window.location.pathname : '/quiz',
            utms: latest.utms,
            tracking: latest.tracking,
            attributionConsent: readAdsConsentReceipt(),
        };

        try {
            const { response, data, confirmed } = await postSubmission('/api/submit-quiz', { ...payload, ...getAntiBotFields() });

            if (!confirmed) {
                const failure = describeSubmitFailure(response, data, 'Falha ao registrar');
                setError(failure.error);
                return { ok: false, ...failure, status: response.status };
            }

            // Enrichment calls (e.g. WhatsApp added on the result screen) reuse the
            // same endpoint to update the existing lead, but must not re-fire the
            // conversion event that already fired on the first submit.
            if (options?.trackConversion !== false) {
                pushQuizDataLayerEvent(payload);
            }

            return {
                ok: true,
                requestId: String(data.requestId || response.headers.get('X-Request-Id') || 'unknown'),
                warning: typeof data.warning === 'string' ? data.warning : undefined,
            };
        } catch (requestError: unknown) {
            const failure = describeRequestError(requestError, 'Falha de rede ao enviar resultado.');
            setError(failure.error);
            return { ok: false, ...failure };
        } finally {
            setIsSubmitting(false);
            isLocallySubmitting.current = false;
        }
    }, [getAntiBotFields]);

    return {
        tracking: trackingState.tracking,
        utms: trackingState.utms,
        isSubmitting,
        error,
        honeypotProps,
        submitQuiz,
    };
}
