import { formatShowDates } from './shows';

/** `source` do modal de contato; api/submit-contact.ts aceita a cidade de origem com ele. */
export const LOLLA_CONTACT_SOURCE = 'lollapalooza';

/** Conferidas em lollapaloozabr.com em 02/01/2027. */
export const LOLLA_2027_DAYS = [
  { date: '2027-03-19', label: 'Sexta, 19/03' },
  { date: '2027-03-20', label: 'Sábado, 20/03' },
  { date: '2027-03-21', label: 'Domingo, 21/03' },
] as const;

/** Contexto do modal de contato: os dias vão para o CRM e abrem a conversa no WhatsApp. */
export function buildLollaStayContact(days: readonly string[], originCity = '') {
  const origin = originCity.trim();
  const when = days.length > 0 ? formatShowDates([...days].sort()) : '';
  return {
    source: LOLLA_CONTACT_SOURCE,
    destination: `Hospedagem Lollapalooza Brasil 2027${when ? `: ${when}` : ''}`,
    originCity: origin || undefined,
    message: `Olá! Quero hospedagem para o Lollapalooza Brasil 2027${when ? `, para os shows de ${when}` : ''}.${
      origin ? ` Saio de ${origin}.` : ''
    }`,
  };
}
