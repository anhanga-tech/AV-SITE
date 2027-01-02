/*
  Preços do passaporte comum no site oficial do parque, para compra antecipada.
  Mudam por lote: ao atualizar, troque também a tabela do post
  `quanto-custa-beto-carrero-world-2026` (o teste compara os dois).
  Fonte: https://www.betocarrero.com.br/passaportes/01-dia/257979
*/
export const BETO_PRICES_CHECKED_AT = '2 de janeiro de 2027';

export interface BetoTicketPrice {
  date: string;
  oneDay: string;
  twoDays: string;
}

export const BETO_TICKET_PRICES: readonly BetoTicketPrice[] = [
  { date: 'Sábado de Páscoa, 27 de março', oneDay: 'R$ 219,90', twoDays: 'R$ 329,90' },
  { date: 'Quinta, 13 de maio', oneDay: 'R$ 179,90', twoDays: 'R$ 269,90' },
  { date: 'Quarta, 14 de julho', oneDay: 'R$ 239,90', twoDays: 'R$ 359,90' },
  { date: 'Terça, 12 de outubro', oneDay: 'R$ 219,90', twoDays: 'R$ 329,90' },
  { date: 'Quarta, 15 de dezembro', oneDay: 'R$ 179,90', twoDays: 'R$ 269,90' },
];

export const BETO_AGE_RULES: readonly { age: string; rule: string }[] = [
  { age: 'Até 1 ano e 11 meses', rule: 'Não paga ingresso' },
  { age: 'De 2 a 4 anos e 11 meses', rule: 'Ingresso infantil, cerca de 30% mais barato' },
  { age: 'A partir de 5 anos', rule: 'Ingresso comum' },
];
