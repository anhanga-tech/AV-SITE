// Agenda da landing /shows-em-sao-paulo.
//
// Os destaques (`featured`) saem em card com foto; todos entram no calendário por mês. Só entra
// show com data e local anunciados pela bilheteria, pelo estádio ou pelo festival. O filtro usa a data do BUILD (mesma regra de /achados), então o rebuild diário de
// scheduled-publish.yml tira do ar o que já passou e a hidratação enxerga a mesma lista.

import { optimizeRemoteImageUrl } from '../data/mediaConfig';
import { getAchadosReferenceDate, isValidIsoDate } from './achados';

/** `source` do modal de contato; api/submit-contact.ts aceita a cidade de origem só com ele. */
export const SHOWS_CONTACT_SOURCE = 'shows-sao-paulo';

export const SHOWS_ROUTE = '/shows-em-sao-paulo/';

/**
 * Foto de fundo do card: artista sai com foto da banda; festival, com foto do palco.
 * Autor, fonte e licença vão ao ar na página.
 */
export interface ShowPhoto {
  src: string;
  srcSet?: string;
  alt: string;
  /** Foto que não é do próprio evento: a página avisa. */
  illustrative?: boolean;
  /** Ausente só em foto do acervo da casa. */
  credit?: { author: string; sourceUrl: string; license: string; licenseUrl?: string };
}

export interface Show {
  id: string;
  artist: string;
  venue: string;
  /** Todas as noites, em ISO (YYYY-MM-DD). As que já passaram somem do card. */
  dates: string[];
  /** Página própria do evento, quando existir. */
  href?: string;
  /** Destaque no bento. Os demais aparecem só no calendário. */
  featured?: boolean;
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
  /** Ausente em domínio público, que não tem licença para linkar. */
  licensePath?: string,
): ShowPhoto {
  const base = `/images/shows/${id}`;
  return {
    src: `${base}-1280.webp`,
    srcSet: `${base}-640.webp 640w, ${base}-1280.webp ${largeWidth}w`,
    alt,
    credit: { author, sourceUrl: `${COMMONS}${file}`, license, licenseUrl: licensePath && `${CC}/${licensePath}/` },
  };
}

/** Datas conferidas em 21/12/2026. Ao incluir um show, confira na bilheteria oficial. */
export const SHOWS: Show[] = [
  {
    id: 'rush',
    artist: 'Rush',
    venue: 'Nubank Parque (antigo Allianz Parque)',
    dates: ['2027-01-24', '2027-01-26'],
    featured: true,
    photo: commonsPhoto(
      'rush', 800, 'Alex Lifeson, Geddy Lee e Neil Peart, do Rush, tocando juntos no palco',
      'Enrico Frangi', 'Rush-in-concert.jpg', 'domínio público',
    ),
  },
  {
    id: 'karol-g',
    artist: 'Karol G',
    venue: 'Mercado Livre Arena Pacaembu',
    dates: ['2027-02-12'],
    featured: true,
    photo: commonsPhoto(
      'karol-g', 1110, 'Karol G cantando no palco da Bichota Tour, em El Salvador',
      'La Prensa Gráfica', 'Karol_G_en_El_Salvador.jpg', 'CC BY 3.0', 'by/3.0',
    ),
  },
  {
    id: 'foo-fighters',
    artist: 'Foo Fighters',
    venue: 'MorumBIS',
    dates: ['2027-02-20'],
    featured: true,
    photo: commonsPhoto(
      'foo-fighters', 1060, 'Foo Fighters abraçados no palco diante do público, em Londres, em 2026',
      'Raph_PH', "Foo_Fighters_-_O2_Shepherd's_Bush_Empire_-_Thursday_26th_February_2026.jpg", 'CC BY 4.0', 'by/4.0',
    ),
  },
  {
    id: 'u2',
    artist: 'U2',
    venue: 'MorumBIS',
    dates: ['2027-03-10', '2027-03-12', '2027-03-14', '2027-03-16'],
    featured: true,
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
    featured: true,
    href: '/lollapalooza/',
    photo: {
      src: optimizeRemoteImageUrl('images/lollapalooza/why-us/multidao-festival.jpg', 1000, 750),
      alt: 'Multidão no Lollapalooza Brasil',
    },
  },
  {
    id: 'sandy-junior',
    artist: 'Sandy e Junior',
    venue: 'Nubank Parque',
    dates: [
      '2027-07-01', '2027-07-03', '2027-07-09', '2027-07-11',
      '2027-07-23', '2027-07-25', '2027-07-29', '2027-07-31',
    ],
    featured: true,
    // A original tem 599 px de largura: um arquivo só, sem versão maior.
    photo: {
      src: '/images/shows/sandy-junior-640.webp',
      alt: 'Junior, com um violão, e Sandy sorrindo em um estúdio, em 2019',
      credit: {
        author: 'Cartão ELO', sourceUrl: `${COMMONS}Sandy_e_Junior_2019_3.jpg`,
        license: 'CC BY 3.0', licenseUrl: `${CC}/by/3.0/`,
      },
    },
  },
  {
    id: 'the-town',
    artist: 'The Town',
    venue: 'Autódromo de Interlagos',
    dates: ['2027-09-04', '2027-09-05', '2027-09-06', '2027-09-11', '2027-09-12'],
    featured: true,
    // Sem foto do The Town com licença livre: palco do acervo, sem marca de outro festival.
    photo: {
      src: optimizeRemoteImageUrl('images/lollapalooza/hero/crowd-poster.jpg', 1000, 750),
      alt: 'Público de braços erguidos diante de um palco com fogos',
      illustrative: true,
    },
  },
  {
    id: 'andrea-bocelli',
    artist: 'Andrea Bocelli',
    venue: 'Nubank Parque',
    dates: ['2027-11-13'],
    featured: true,
    photo: commonsPhoto(
      'andrea-bocelli', 1280, 'Andrea Bocelli cantando no palco, em Poznań, em 2019',
      'Jakub Janecki', 'Andrea_Bocelli_20190511_017-2.jpg', 'CC BY-SA 4.0', 'by-sa/4.0',
    ),
  },
  {
    id: 'alanis-morissette',
    artist: 'Alanis Morissette',
    venue: 'Nubank Parque',
    dates: ['2027-11-18', '2027-11-19'],
    featured: true,
    photo: commonsPhoto(
      'alanis-morissette', 1190, 'Alanis Morissette cantando no palco, em Londres, em 2022',
      'Raph_PH', 'AlanisO2280622_(10_of_24)_(52185780593).jpg', 'CC BY 2.0', 'by/2.0',
    ),
  },
  { id: 'fugees', artist: 'Ms. Lauryn Hill & Wyclef Jean', venue: 'Nubank Parque', dates: ['2027-01-16'] },
  { id: 'ney-matogrosso', artist: 'Ney Matogrosso', venue: 'Nubank Parque', dates: ['2027-01-30'] },
  { id: 'pitbull', artist: 'Pitbull', venue: 'Nubank Parque', dates: ['2027-01-31'] },
  { id: 'jack-johnson', artist: 'Jack Johnson', venue: 'Nubank Parque', dates: ['2027-02-20'] },
  { id: 'laura-pausini', artist: 'Laura Pausini', venue: 'Mercado Livre Arena Pacaembu', dates: ['2027-02-27'] },
  { id: 'xuxa', artist: 'Xuxa', venue: 'Nubank Parque', dates: ['2027-03-13', '2027-03-14', '2027-09-04'] },
  { id: 'entretempos', artist: 'Chitãozinho & Xororó e Jorge & Mateus', venue: 'Nubank Parque', dates: ['2027-03-20', '2027-03-21'] },
  { id: 'jao', artist: 'Jão', venue: 'Nubank Parque', dates: ['2027-03-27'] },
  { id: 'wu-tang-clan', artist: 'Wu-Tang Clan', venue: 'Mercado Livre Arena Pacaembu', dates: ['2027-04-10'] },
  { id: 'thiaguinho', artist: 'Thiaguinho', venue: 'Mercado Livre Arena Pacaembu', dates: ['2027-04-17'] },
  { id: 'bangers-open-air', artist: 'Bangers Open Air', venue: 'Memorial da América Latina', dates: ['2027-04-24', '2027-04-25'] },
  { id: 'nomade', artist: 'Nômade Festival', venue: 'Parque Villa-Lobos', dates: ['2027-04-24', '2027-04-25'] },
  { id: 'simple-plan', artist: 'Simple Plan', venue: 'Nubank Parque', dates: ['2027-05-16'] },
  { id: 'c6-fest', artist: 'C6 Fest', venue: 'Parque Ibirapuera', dates: ['2027-05-20', '2027-05-21', '2027-05-22', '2027-05-23'] },
  { id: 'lulu-santos', artist: 'Lulu Santos', venue: 'Nubank Parque', dates: ['2027-05-22'] },
  { id: 'capital-inicial', artist: 'Capital Inicial', venue: 'Nubank Parque', dates: ['2027-06-05'] },
  { id: 'bruno-marrone', artist: 'Bruno & Marrone', venue: 'Nubank Parque', dates: ['2027-06-12'] },
  { id: 'titas', artist: 'Titãs', venue: 'Nubank Parque', dates: ['2027-08-07'] },
  { id: 'santana', artist: 'Santana', venue: 'Nubank Parque', dates: ['2027-08-31'] },
  { id: 'sandy-junior-morumbis', artist: 'Sandy e Junior', venue: 'MorumBIS', dates: ['2027-09-24', '2027-09-26', '2027-09-30', '2027-10-02'] },
  { id: 'faith-no-more', artist: 'Faith No More, Alice in Chains e Mastodon', venue: 'Nubank Parque', dates: ['2027-10-29'] },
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

export interface ShowMonth {
  /** YYYY-MM */
  id: string;
  label: string;
  /** `dates` traz só as noites do mês. */
  shows: Show[];
}

/** Agrupa por mês. Temporada que atravessa o mês aparece em cada um, com as noites dele. */
export function groupShowsByMonth(shows: readonly Show[]): ShowMonth[] {
  const ids = [...new Set(shows.flatMap((show) => show.dates.map((date) => date.slice(0, 7))))].sort();
  return ids.map((id) => ({
    id,
    label: `${MONTHS[Number(id.slice(5)) - 1]} de ${id.slice(0, 4)}`,
    shows: shows
      .map((show) => ({ ...show, dates: show.dates.filter((date) => date.startsWith(id)) }))
      .filter((show) => show.dates.length > 0)
      .sort((a, b) => a.dates[0].localeCompare(b.dates[0])),
  }));
}

/** ['2027-01-24', '2027-01-26'] → "24 e 26" */
export function formatShowDays(dates: readonly string[]): string {
  return joinWithE(dates.map((date) => String(Number(date.slice(8)))));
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
export function buildShowContact(show: { artist: string; venue?: string; when?: string } | null, originCity = '') {
  const origin = originCity.trim();
  const label = show ? [show.artist, show.venue, show.when].filter(Boolean).join(', ') : '';
  return {
    source: SHOWS_CONTACT_SOURCE,
    destination: label ? `Show em São Paulo: ${label}` : 'Show em São Paulo',
    originCity: origin || undefined,
    message: `Olá! Quero hospedagem para ${label ? `o show: ${label}` : 'um show em São Paulo'}.${
      origin ? ` Saio de ${origin}.` : ''
    }`,
  };
}
