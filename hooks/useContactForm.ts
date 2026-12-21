import { useCallback, useState, useRef, useEffect } from 'react';
import { useAntiBot } from './useAntiBot';
import { cleanString, splitFullName } from '../lib/lead-logic';
import {
    isFieldCompleteForAnalytics,
    validateContactFormFields,
    type ContactFormFieldErrors,
} from '../lib/form-v1-validation';
import { detectBot } from '../lib/bot-detection';
import { getChatbotWhatsAppUrl, getTrackingDataObject, getWhatsAppLink } from '../utils/whatsapp';
import { createLeadEventId } from './useLeadCapture';
import { extractUtms, normalizeLeadTracking } from '../lib/tracking-normalization';
import { readAdsConsentReceipt } from '../lib/consent';
import type { ContactFormFields, SubmitContactRequest, SubmitContactResponse } from '../types/contactCapture';
import type { LeadTracking } from '../types/leadCapture';
import { appendTripDetailsToMessage, type ContactModalOptions, type ContactTripDetails } from '../utils/contactForm';
import { pushFormAnalyticsEvent } from '../utils/formAnalytics';
import { pushGenerateLeadConversionEvent } from '../utils/generate-lead-analytics';
import { trackTraksWhatsAppHandoff } from '../utils/traks';
import { reserveWhatsAppWindow, type WhatsAppHandoff } from '../utils/whatsappHandoff';

const EMPTY_FIELDS: ContactFormFields = {
    firstName: '',
    lastName: '',
    whatsapp: '',
    email: '',
    emailOptIn: false,
    childrenAges: '',
    tripDays: '',
};

function collectTracking(): { tracking: LeadTracking; utms: SubmitContactRequest['utms'] } {
    const tracking = normalizeLeadTracking(getTrackingDataObject());
    return { tracking, utms: extractUtms(tracking) };
}

function pushContactDataLayerEvent(
    eventId: string,
    action: 'whatsapp' | 'callback',
    source?: string,
    tracking?: LeadTracking,
    utms?: SubmitContactRequest['utms'],
    destination?: string,
): void {
    if (typeof window === 'undefined' || !window.dataLayer) return;

    // 1. Canonical conversion event consumed by GTM web and sGTM.
    pushGenerateLeadConversionEvent({
        eventId,
        destination: destination ?? action,
        utms,
        tracking,
    });

    // 2. Internal contact event
    window.dataLayer.push({
        event: 'contact_form_submission',
        event_id: eventId,
        form_action: action,
        cta_source: source ?? null,
        page_location: window.location.href,
    });

    // 3. Unified form submission event for GA4/Ads
    window.dataLayer.push({
        event: 'form_submission',
        form_type: 'contact_modal',
        form_id: eventId,
        destination: action,
        page_location: window.location.href,
    });
}

export function useContactForm(options: ContactModalOptions = {}) {
    const { getAntiBotFields, honeypotProps } = useAntiBot();
    const [fields, setFieldsState] = useState<ContactFormFields>(EMPTY_FIELDS);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const isLocallySubmitting = useRef(false);
    const submissionTokenRef = useRef(0);
    const eventIdRef = useRef<string | null>(null);
    // Tracks the WhatsApp tab reserved by the in-flight submission (if any) so
    // `reset()` can close it immediately on dismissal, instead of waiting for
    // a slow or hung `/api/submit-contact` request to eventually settle.
    const activeHandoffRef = useRef<WhatsAppHandoff | null>(null);
    const hasStarted = useRef(false);
    const completedFields = useRef<Set<keyof ContactFormFields> | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [fieldErrors, setFieldErrors] = useState<ContactFormFieldErrors>({});
    const [submitted, setSubmitted] = useState(false);
    const [lastAction, setLastAction] = useState<'whatsapp' | 'callback' | null>(null);
    const [whatsappUrl, setWhatsappUrl] = useState<string | null>(null);

    const canAttemptSubmit = Boolean(fields.firstName.trim() && fields.whatsapp.trim());
    const formId = options.source ?? 'contact-modal';

    // `reset()` (called on modal close) already cancels a pending handoff,
    // but a consumer like CtaBody can also unmount outright — e.g. SPA
    // navigation away from the homepage while /api/submit-contact is still
    // pending — without ever calling reset(). Without this, the reserved
    // tab would stay open until that detached request eventually settles.
    useEffect(() => {
        return () => {
            activeHandoffRef.current?.cancel();
            activeHandoffRef.current = null;
        };
    }, []);

    const setField = useCallback(
        (key: keyof ContactFormFields, value: string | boolean) => {
            setFieldsState((prev) => ({ ...prev, [key]: value }));
            setError(null);
            setFieldErrors((prev) => (key in prev ? { ...prev, [key]: undefined } : prev));
            // Any edit after a failed submit invalidates the retry key preserved
            // for that failure — otherwise a retry could resend corrected data
            // under the stale event_id, and the Odoo dedup would return the
            // already-created lead without applying the edit.
            eventIdRef.current = null;

            if (!hasStarted.current) {
                hasStarted.current = true;
                pushFormAnalyticsEvent({
                    event: 'form_start',
                    formType: 'contact_modal',
                    formId,
                });
            }

            const completed = isFieldCompleteForAnalytics(key, value);
            const trackedFields = completedFields.current ?? (completedFields.current = new Set());
            if (completed && !trackedFields.has(key)) {
                trackedFields.add(key);
                pushFormAnalyticsEvent({
                    event: 'field_complete',
                    formType: 'contact_modal',
                    formId,
                    fieldName: key,
                });
            }
        },
        [formId],
    );

    // Preenche sem disparar form_start: quem preencheu foi a página (perfil do
    // "Quem vai?" no hub de parques), não a pessoa digitando no modal.
    const prefillTripDetails = useCallback((details: ContactTripDetails | undefined) => {
        if (!details) return;
        setFieldsState((prev) => ({
            ...prev,
            childrenAges: details.childrenAges?.slice(0, 60) ?? prev.childrenAges,
            tripDays: details.tripDays?.slice(0, 60) ?? prev.tripDays,
        }));
    }, []);

    const reset = useCallback(() => {
        activeHandoffRef.current?.cancel();
        activeHandoffRef.current = null;
        submissionTokenRef.current += 1;
        eventIdRef.current = null;
        isLocallySubmitting.current = false;
        setFieldsState(EMPTY_FIELDS);
        setIsSubmitting(false);
        setError(null);
        setFieldErrors({});
        setSubmitted(false);
        setLastAction(null);
        setWhatsappUrl(null);
        hasStarted.current = false;
        completedFields.current = null;
    }, []);

    const submit = useCallback(
        async (action: 'whatsapp' | 'callback'): Promise<void> => {
            if (isLocallySubmitting.current) return;

            const validation = validateContactFormFields(fields);
            if (!validation.valid) {
                setFieldErrors(validation.errors);
                const firstErrorField = Object.keys(validation.errors)[0] as keyof ContactFormFieldErrors | undefined;
                pushFormAnalyticsEvent({
                    event: 'field_error',
                    formType: 'contact_modal',
                    formId,
                    fieldName: firstErrorField,
                    errorType: firstErrorField ?? 'validation',
                    destination: action,
                });
                return;
            }

            isLocallySubmitting.current = true;
            const submissionToken = ++submissionTokenRef.current;
            setIsSubmitting(true);
            setError(null);
            setFieldErrors({});
            setWhatsappUrl(null);
            pushFormAnalyticsEvent({
                event: 'submit_attempt',
                formType: 'contact_modal',
                formId,
                destination: action,
            });

            const eventId = eventIdRef.current ?? createLeadEventId();
            eventIdRef.current = eventId;
            const { tracking, utms } = collectTracking();
            // Só lidos quando o modal os exibiu — evita mandar resto de estado de
            // um CTA anterior que pedia esses campos.
            const childrenAges = options.askTripDetails ? fields.childrenAges.trim() : '';
            const tripDays = options.askTripDetails ? fields.tripDays.trim() : '';
            const whatsappMessage = appendTripDetailsToMessage(
                options.message
                ?? `Olá! Meu nome é ${validation.normalized.firstName}. Gostaria de saber mais sobre viagens.`,
                { childrenAges, tripDays },
            );

            // Reserve the tab synchronously — before the network round-trip
            // below — so Safari still treats the navigation as a direct
            // result of this click (see utils/whatsappHandoff.ts).
            const whatsappHandoff = action === 'whatsapp' ? reserveWhatsAppWindow() : null;
            if (whatsappHandoff) {
                activeHandoffRef.current = whatsappHandoff;
            }
            // reset() or the unmount cleanup above may already have cancelled
            // and cleared `activeHandoffRef` by the time this continuation
            // resumes after the `await` below — guard so this function's own
            // cancel calls don't redundantly close an already-closed handle.
            const cancelActiveHandoff = () => {
                if (!whatsappHandoff || activeHandoffRef.current !== whatsappHandoff) return;
                activeHandoffRef.current = null;
                whatsappHandoff.cancel();
            };

            // The UI dropped the separate sobrenome input (ContactModal/CtaBody now
            // ask for the full name in `firstName`), so split it here to keep the
            // last name flowing into the CRM instead of leaving it empty.
            const { firstName, lastName } = splitFullName(validation.normalized.firstName, fields.lastName);
            const requestBody: SubmitContactRequest = {
                firstName: cleanString(firstName),
                lastName: cleanString(lastName) || undefined,
                whatsapp: validation.normalized.whatsapp,
                email: validation.normalized.email,
                emailOptIn: fields.emailOptIn,
                source: options.source,
                destination: options.destination,
                originCity: options.originCity,
                ...options.chatbotTrip,
                childrenAges: childrenAges || undefined,
                tripDays: tripDays || undefined,
                eventId,
                utms,
                tracking,
                attributionConsent: readAdsConsentReceipt(),
            };

            try {
                const antiBotFields = getAntiBotFields();
                const response = await fetch('/api/submit-contact', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ ...requestBody, ...antiBotFields }),
                    keepalive: true,
                });

                const data = (await response.json()) as SubmitContactResponse;
                if (submissionTokenRef.current !== submissionToken) {
                    cancelActiveHandoff();
                    return;
                }

                if (!response.ok || !data.ok) {
                    cancelActiveHandoff();
                    const errData = data as Extract<SubmitContactResponse, { ok: false }>;
                    const retryableFailure = !response.ok && response.status >= 500;
                    if (!retryableFailure) eventIdRef.current = null;
                    if (action === 'whatsapp') {
                        console.warn('[submit-contact] tracking failed:', errData.code);
                        pushFormAnalyticsEvent({
                            event: 'submit_failure',
                            formType: 'contact_modal',
                            formId,
                            errorType: errData.code,
                            destination: action,
                        });
                        setError(errData.error || 'Não foi possível registrar seu contato. Tente novamente.');
                    } else {
                        setError(errData.error || 'Não foi possível enviar. Tente novamente.');
                        pushFormAnalyticsEvent({
                            event: 'submit_failure',
                            formType: 'contact_modal',
                            formId,
                            errorType: errData.code,
                            destination: action,
                        });
                    }
                    return;
                }

                if (options.chatbotTrip && detectBot(antiBotFields).bot) {
                    cancelActiveHandoff();
                    setError('Não foi possível salvar seu contato. Tente novamente.');
                    return;
                }

                if (action === 'whatsapp') {
                    const whatsappLink = options.chatbotTrip ? getChatbotWhatsAppUrl(eventId) : getWhatsAppLink(whatsappMessage);
                    // If the consumer unmounted mid-flight (e.g. SPA navigation
                    // away from CtaBody before this request settled), the
                    // unmount cleanup already cancelled and cleared
                    // activeHandoffRef — distinct from the reset()/stale-token
                    // case above, which is caught by the submissionToken check.
                    const handoffWasAbandoned = activeHandoffRef.current !== whatsappHandoff;

                    // CRM confirmation comes first. Opening WhatsApp before this
                    // request made it possible to lose the lead silently. The tab
                    // itself was already reserved synchronously above; if it never
                    // opened (blocked) or can't be navigated, keep the URL as an
                    // explicit fallback link in the success state.
                    const opened = whatsappHandoff?.open(whatsappLink) ?? false;

                    if (!handoffWasAbandoned) {
                        if (!opened) {
                            setWhatsappUrl(whatsappLink);
                        }

                        // The lead is confirmed at this point. Record the handoff
                        // even when the browser blocks the popup, because the
                        // success state exposes the same WhatsApp URL as a link.
                        pushFormAnalyticsEvent({
                            event: 'whatsapp_opened',
                            formType: 'contact_modal',
                            formId,
                            destination: action,
                        });
                        // Only when the tab actually navigated — when it falls back to
                        // the rendered link instead, the global `<a href="wa.me/...">`
                        // click listener (utils/traks.ts) already tracks it if/when the
                        // visitor clicks it, so tracking it here too would double-count
                        // the handoff.
                        if (opened) {
                            trackTraksWhatsAppHandoff();
                        }
                    }
                }

                pushContactDataLayerEvent(
                    eventId,
                    action,
                    options.source,
                    tracking,
                    utms,
                    options.destination,
                );
                pushFormAnalyticsEvent({
                    event: 'submit_success',
                    formType: 'contact_modal',
                    formId,
                    destination: action,
                });
                setLastAction(action);
                setSubmitted(true);
                eventIdRef.current = null;
            } catch {
                cancelActiveHandoff();
                if (submissionTokenRef.current !== submissionToken) return;
                if (action === 'whatsapp') {
                    console.warn('[submit-contact] fetch failed before opening WhatsApp');
                    pushFormAnalyticsEvent({
                        event: 'submit_failure',
                        formType: 'contact_modal',
                        formId,
                        errorType: 'network',
                        destination: action,
                    });
                    setError('Não foi possível registrar seu contato. Tente novamente.');
                } else {
                    setError('Erro de conexão. Verifique sua internet e tente novamente.');
                    pushFormAnalyticsEvent({
                        event: 'submit_failure',
                        formType: 'contact_modal',
                        formId,
                        errorType: 'network',
                        destination: action,
                    });
                }
            } finally {
                if (activeHandoffRef.current === whatsappHandoff) {
                    activeHandoffRef.current = null;
                }
                if (submissionTokenRef.current === submissionToken) {
                    setIsSubmitting(false);
                    isLocallySubmitting.current = false;
                }
            }
        },
        [fields, options.askTripDetails, options.chatbotTrip, options.destination, options.originCity, options.message, options.source, getAntiBotFields, formId],
    );

    return { fields, setField, canAttemptSubmit, isSubmitting, error, fieldErrors, submitted, lastAction, whatsappUrl, submit, reset, prefillTripDetails, honeypotProps };
}
