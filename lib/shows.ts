// Agenda da landing /shows-em-sao-paulo.
//
// Curadoria, não catálogo: só shows com data e local anunciados pela bilheteria ou pelo
// festival. O filtro usa a data do BUILD (mesma regra de /achados), então o rebuild diário de
// scheduled-publish.yml tira do ar o que já passou e a hidratação enxerga a mesma lista.

import { optimizeRemoteImageUrl } from '../data/mediaConfig';
import { getAchadosReferenceDate, isValidIsoDate } from './achados';

/** `source` do modal de contato; api/submit-contact.ts aceita a cidade de origem só com ele. */
export const SHOWS_CONTACT_SOURCE = 'shows-sao-paulo';

export const SHOWS_ROUTE = '/shows-em-sao-paulo/';

/** Foto de fundo do card. Licença Creative Commons: autor, fonte e licença vão ao ar na página. */
export interface ShowPhoto {
  src: string;
  srcSet?: string;
  alt: string;
  /** Ausente só em foto do acervo da casa. */
  credit?: { author: string; sourceUrl: string; license: string; licenseUrl: string };
}

export interface Show {
  id: string;
  artist: string;
  venue: string;
  /** Todas as noites, em ISO (YYYY-MM-DD). As que já passaram somem do card. */
  dates: string[];
  /** Página própria do evento, quando existir. */
  href?: string;
  /** Sem foto com licença confirmada, o card sai em cor sólida. */
  photo?: ShowPhoto;
}

const CC = 'https://creativecommons.org/licenses';
const COMMONS = 'https://commons.wikimedia.org/wiki/File:';

function commonsPhoto(
  id: string,
  largeWidth: number,
  alt: string,
  author: string,
  file: string,
  license: string,
  licensePath: string,
): ShowPhoto {
  const base = `/images/shows/${id}`;
  return {
    src: `${base}-1280.webp`,
    srcSet: `${base}-640.webp 640w, ${base}-1280.webp ${largeWidth}w`,
    alt,
    credit: { author, sourceUrl: `${COMMONS}${file}`, license, licenseUrl: `${CC}/${licensePath}/` },
  };
}

/** Datas conferidas em 21/12/2026. Ao incluir um show, confira na bilheteria oficial. */
export const SHOWS: Show[] = [
  {
    id: 'rush',
    artist: 'Rush',
    venue: 'Nubank Parque (antigo Allianz Parque)',
    dates: ['2027-01-24', '2027-01-26'],
    photo: commonsPhoto(
      'rush', 1280, 'Palco do Rush com luzes roxas e vermelhas em show de 2010',
      'Big D2112', 'Rush_-_Mountain_View,_CA_8_9_2010_(4878140809).jpg', 'CC BY-SA 2.0', 'by-sa/2.0',
    ),
  },
  {
    id: 'karol-g',
    artist: 'Karol G',
    venue: 'Mercado Livre Arena Pacaembu',
    dates: ['2027-02-12'],
    photo: commonsPhoto(
      'karol-g', 1106, 'Palco da Karol G iluminado de roxo na Bichota Tour, em El Salvador',
      'La Prensa Gráfica', 'Karol_G_Bichota_Tour_en_El_Salvador.jpg', 'CC BY 3.0', 'by/3.0',
    ),
  },
  {
    id: 'foo-fighters',
    artist: 'Foo Fighters',
    venue: 'MorumBIS',
    dates: ['2027-02-20'],
    photo: commonsPhoto(
      'foo-fighters', 1280, 'Estádio lotado diante do palco azul do Foo Fighters em 2024',
      'Pink Floyd Fan 101', 'Foo_Fighters_at_Petco_2024_(Image_1).jpg', 'CC BY-SA 4.0', 'by-sa/4.0',
    ),
  },
  {
    id: 'u2',
    artist: 'U2',
    venue: 'MorumBIS',
    dates: ['2027-03-10', '2027-03-12', '2027-03-14', '2027-03-16'],
    photo: commonsPhoto(
      'u2', 1280, 'Os quatro integrantes do U2 no palco da Joshua Tree Tour, em 2017',
      'Mikey Brown', 'U2_on_tree_stage_on_Joshua_Tree_Tour_2017_in_Kansas_City_9-12-17.jpg', 'CC BY-SA 4.0', 'by-sa/4.0',
    ),
  },
  {
    id: 'lollapalooza',
    artist: 'Lollapalooza Brasil',
    venue: 'Autódromo de Interlagos',
    dates: ['2027-03-19', '2027-03-20', '2027-03-21'],
    href: '/lollapalooza/',
    photo: {
      src: optimizeRemoteImageUrl('images/lollapalooza/why-us/multidao-festival.jpg', 1000, 750),
      alt: 'Multidão no Lollapalooza Brasil',
    },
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
