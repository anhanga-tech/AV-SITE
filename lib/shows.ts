// Agenda da landing /shows-em-sao-paulo.
//
// Curadoria, não catálogo: só shows com data e local anunciados pela bilheteria ou pelo
// festival. O filtro usa a data do BUILD (mesma regra de /achados), então o rebuild diário de
// scheduled-publish.yml tira do ar o que já passou e a hidratação enxerga a mesma lista.

import { getAchadosReferenceDate, isValidIsoDate } from './achados';

/** `source` do modal de contato; api/submit-contact.ts aceita a cidade de origem só com ele. */
export const SHOWS_CONTACT_SOURCE = 'shows-sao-paulo';

export const SHOWS_ROUTE = '/shows-em-sao-paulo/';

export interface Show {
  id: string;
  artist: string;
  venue: string;
  /** Todas as noites, em ISO (YYYY-MM-DD). As que já passaram somem do card. */
  dates: string[];
  /** Página própria do evento, quando existir. */
  href?: string;
}

/** Datas conferidas em 21/12/2026. Ao incluir um show, confira na bilheteria oficial. */
export const SHOWS: Show[] = [
  { id: 'rush', artist: 'Rush', venue: 'Nubank Parque (antigo Allianz Parque)', dates: ['2027-01-24', '2027-01-26'] },
  { id: 'karol-g', artist: 'Karol G', venue: 'Mercado Livre Arena Pacaembu', dates: ['2027-02-12'] },
  { id: 'foo-fighters', artist: 'Foo Fighters', venue: 'MorumBIS', dates: ['2027-02-20'] },
  { id: 'u2', artist: 'U2', venue: 'MorumBIS', dates: ['2027-03-10', '2027-03-12', '2027-03-14', '2027-03-16'] },
  {
    id: 'lollapalooza',
    artist: 'Lollapalooza Brasil',
    venue: 'Autódromo de Interlagos',
    dates: ['2027-03-19', '2027-03-20', '2027-03-21'],
    href: '/lollapalooza/',
  },
  {
    id: 'the-town',
    artist: 'The Town',
    venue: 'Autódromo de Interlagos',
    dates: ['2027-09-04', '2027-09-05', '2027-09-06', '2027-09-11', '2027-09-12'],
  },
];

/** Shows com ao menos uma noite a partir de `today` (inclusive), do mais próximo ao mais distante. */
export function getUpcomingShows(shows: readonly Show[], today: string): Show[] {
  return shows
    .map((show) => ({
      ...show,
      dates: show.dates.filter((date) => isValidIsoDate(date) && date >= today).sort(),
    }))
    .filter((show) => show.dates.length > 0)
    .sort((a, b) => a.dates[0].localeCompare(b.dates[0]));
}

export const getShowsReferenceDate = getAchadosReferenceDate;

const MONTHS = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

function joinWithE(parts: string[]): string {
  return parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} e ${parts[parts.length - 1]}`;
}

/** ['2027-01-24', '2027-01-26'] → "24 e 26 de janeiro de 2027" */
export function formatShowDates(dates: readonly string[]): string {
  const byMonth = new Map<string, string[]>();
  for (const date of dates) {
    const key = date.slice(0, 7);
    byMonth.set(key, [...(byMonth.get(key) ?? []), String(Number(date.slice(8)))]);
  }
  return joinWithE(
    [...byMonth].map(([key, days]) => `${joinWithE(days)} de ${MONTHS[Number(key.slice(5)) - 1]} de ${key.slice(0, 4)}`),
  );
}

/** Contexto do modal de contato: o show vai para o CRM e abre a conversa no WhatsApp. */
export function buildShowContact(show: { artist: string; venue?: string } | null, originCity = '') {
  const origin = originCity.trim();
  const label = show ? [show.artist, show.venue].filter(Boolean).join(', ') : '';
  return {
    source: SHOWS_CONTACT_SOURCE,
    destination: label ? `Show em São Paulo: ${label}` : 'Show em São Paulo',
    originCity: origin || undefined,
    message: `Olá! Quero hospedagem e transporte para ${label ? `o show: ${label}` : 'um show em São Paulo'}.${
      origin ? ` Saio de ${origin}.` : ''
    }`,
  };
}
