import { BedDouble, Headset, HeartHandshake, Map, Music2, ShieldCheck, Ticket, TrainFront, UserCheck } from 'lucide-react';
import type { FAQItem } from '../../LandingFAQ';
import type { FeatureItem } from '../lollapalooza/PackageFeatures';
import type { Poi, PoiStyle, VenueMapCopy } from '../lollapalooza/venueMapData';
import type { WhyUsItem } from '../lollapalooza/WhyUs';

export const PLANNER_SECTION_ID = 'planejar';
export const AGENDA_SECTION_ID = 'agenda';
export const PLANNER_CTA_LABEL = 'Planejar minha ida';

export const SHOWS_NAV_LINKS = [
  { name: 'Agenda', href: `#${AGENDA_SECTION_ID}` },
  { name: 'O que inclui', href: '#pacote' },
  { name: 'Por que Anhangá', href: '#diferenciais' },
];

export const SHOWS_NAV_CTA = {
  href: `#${PLANNER_SECTION_ID}`,
  label: PLANNER_CTA_LABEL,
  mobileLabel: PLANNER_CTA_LABEL,
  ariaLabel: `${PLANNER_CTA_LABEL}: ir para o formulário`,
  trackingId: 'shows-planner',
};

export const SHOWS_FEATURES: FeatureItem[] = [
  {
    id: 'city',
    title: 'São Paulo a partir do palco',
    subtitle: 'Você compra o ingresso no canal oficial. A gente encontra a hospedagem para a data e o local do show.',
    icon: Map,
    image: 'images/lollapalooza/package/sp-noite.jpg',
    className: 'col-span-1 md:col-span-2 md:row-span-2 min-h-[400px] sm:min-h-[500px]',
  },
  {
    id: 'hotel',
    title: 'Hotel na medida',
    subtitle: 'Escolhido pelo local do show e pelo acesso ao metrô ou trem, não só pela diária.',
    icon: BedDouble,
    image: 'images/lollapalooza/package/hotel-medida.jpg',
    className: 'col-span-1 md:col-span-1 md:row-span-2 min-h-[300px] sm:min-h-[400px] md:min-h-full',
  },
  {
    id: 'transport',
    title: 'Transporte é à parte',
    subtitle: 'A gente não vende transporte. O mapa mostra a estação de cada local, e isso entra na escolha do hotel.',
    icon: TrainFront,
    bgColor: 'bg-anhanga-yellow',
    className: 'col-span-1 md:col-span-1 md:row-span-1 min-h-[250px] sm:min-h-[300px]',
  },
  {
    id: 'ticket',
    title: 'Ingresso é com você',
    subtitle: 'A gente não vende ingresso. Compre só na bilheteria oficial do evento.',
    icon: Ticket,
    bgColor: 'bg-anhanga-blue',
    className: 'col-span-1 md:col-span-1 md:row-span-1 min-h-[250px] sm:min-h-[300px]',
  },
  {
    id: 'support',
    title: 'Suporte humano',
    subtitle: 'WhatsApp de segunda a sexta, das 9h às 19h, e sábado, das 10h às 15h (horário de Brasília).',
    icon: Headset,
    bgColor: 'bg-anhanga-yellow',
    className: 'col-span-1 md:col-span-1 md:row-span-1 min-h-[250px] sm:min-h-[300px]',
  },
];

export const SHOWS_WHY_US: WhyUsItem[] = [
  {
    Icon: UserCheck,
    title: 'Gente de verdade, não robô',
    text: 'Você conta qual é o show e de onde sai. Um consultor procura o hotel com você.',
    color: 'yellow',
  },
  {
    Icon: ShieldCheck,
    title: 'Feito para o local do show',
    text: 'Ficar bem para um show no MorumBIS é diferente de ficar bem para Interlagos. O hotel muda com o palco.',
    color: 'blue',
  },
  {
    Icon: HeartHandshake,
    title: 'Regras claras antes de fechar',
    text: 'Diária, localização e condições de cancelamento explicadas antes de você confirmar o hotel.',
    color: 'green',
  },
];

/** Sem marca de festival na foto: a de /lollapalooza/ mostra o palco com o logo do evento. */
export const SHOWS_WHY_US_IMAGE = {
  path: 'images/lollapalooza/hero/crowd-poster.jpg',
  alt: 'Público de braços erguidos diante do palco em um show à noite',
};

export const VENUES: Poi[] = [
  {
    name: 'Nubank Parque',
    coords: [-23.5275, -46.6784],
    type: 'venue',
    distance: 'Zona Oeste',
    time: 'Linha 3',
    description: 'Antigo Allianz Parque, estádio do Palmeiras, na Água Branca. Barra Funda, Perdizes e Pinheiros são boas bases.',
    transitInfo: 'Estação Palmeiras-Barra Funda (Linha 3-Vermelha e trens), com o trecho final a pé.',
  },
  {
    name: 'MorumBIS',
    coords: [-23.6001, -46.7202],
    type: 'venue',
    distance: 'Zona Sul',
    time: 'Linha 4',
    description: 'Estádio do São Paulo, no Morumbi. Pinheiros e a região da Paulista facilitam a chegada pela Linha 4.',
    transitInfo: 'Estação São Paulo-Morumbi (Linha 4-Amarela), com o trecho final a pé ou de carro.',
  },
  {
    name: 'Autódromo de Interlagos',
    coords: [-23.701186, -46.697076],
    type: 'venue',
    distance: 'Zona Sul',
    time: 'Linha 9',
    description: 'Casa do Lollapalooza e do The Town. É o mais distante do centro, então a hospedagem perto da Linha 9 faz diferença.',
    transitInfo: 'Estação Autódromo (Linha 9-Esmeralda), com o trecho final a pé.',
  },
  {
    name: 'Arena Pacaembu',
    coords: [-23.5486, -46.6654],
    type: 'venue',
    distance: 'Zona Oeste',
    time: 'Linha 2',
    description: 'No Pacaembu, perto de Higienópolis e da Paulista, com boa oferta de hotéis por perto.',
    transitInfo: 'Estação Clínicas (Linha 2-Verde), com o trecho final a pé.',
  },
];

export const VENUES_MAP_COPY: VenueMapCopy = {
  titleLead: 'Onde ficam os palcos de',
  titleHighlight: 'São Paulo',
  transitLabel: 'Como chegar de transporte público:',
  showDriveTimes: false,
};

const VENUE_STYLE: PoiStyle = { Icon: Music2, bgColor: '#FFD600', iconColor: '#003B8E', label: 'Local de show' };
export const getVenueStyle = (): PoiStyle => VENUE_STYLE;

export const SHOWS_FAQ: FAQItem[] = [
  {
    question: 'O ingresso do show está incluso?',
    answer: 'Não. A gente cuida da hospedagem. O ingresso você compra direto na bilheteria oficial do evento.',
  },
  {
    question: 'Vocês oferecem transporte até o show?',
    answer: 'Não. O transporte não está incluso. O mapa desta página mostra a estação de metrô ou trem de cada local, e o consultor leva isso em conta na hora de sugerir o hotel.',
  },
  {
    question: 'Preciso ter o ingresso antes de falar com vocês?',
    answer: 'Não precisa, mas a gente recomenda garantir o ingresso antes de fechar o hotel, porque as regras de cancelamento são diferentes.',
  },
  {
    question: 'E se o show for adiado ou cancelado?',
    answer: 'As condições de alteração e reembolso dependem do hotel escolhido. O consultor explica essas regras antes de você fechar.',
  },
  {
    question: 'O show que eu quero não está na agenda. Vocês atendem?',
    answer: 'Sim. A agenda é uma seleção. Escolha "Outro show" no formulário e conte qual é.',
  },
  {
    question: 'Onde é melhor se hospedar para um show em São Paulo?',
    answer: 'Depende do local. Barra Funda e Perdizes funcionam bem para o Nubank Parque, Pinheiros e a região da Paulista para o MorumBIS, e hotéis perto da Linha 9-Esmeralda para Interlagos.',
  },
];
