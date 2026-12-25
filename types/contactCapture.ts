import type { AttributionConsentReceipt, LeadTracking, LeadUtms } from './leadCapture';

export interface ContactFormFields {
    firstName: string;
    lastName: string;
    whatsapp: string;
    email: string;
    emailOptIn: boolean;
    /** Opcional, só pedido quando o CTA abre o modal com `askTripDetails`. */
    childrenAges: string;
    tripDays: string;
}

export interface ChatbotTrip {
    originCity?: string;
    dates?: string;
    baggagePreference?: string;
    bantSummary?: string;
}

export interface SubmitContactRequest extends ChatbotTrip {
    firstName: string;
    lastName?: string;
    whatsapp: string;
    email?: string;
    emailOptIn: boolean;
    source?: string;
    destination?: string;
    /** Texto livre ("4 e 9 anos") — vai para a descrição da oportunidade. */
    childrenAges?: string;
    /** Texto livre ("4 dias", "um feriado") — vai para a descrição da oportunidade. */
    tripDays?: string;
    eventId?: string;
    utms: LeadUtms;
    tracking?: LeadTracking;
    attributionConsent?: AttributionConsentReceipt | null;
}
