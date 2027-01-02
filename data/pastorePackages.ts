// Pacotes em grupo da Pastore Turismo exibidos em /melhor-idade/pacotes-pastore.
//
// A Anhangá é parceira revendedora da Pastore (ver docs/seo/melhor-idade-content-cluster.md).
// Curadoria sobre catálogo (PRODUCT.md), mesmo critério de data/cruiseOffers.ts:
// poucas saídas escolhidas a dedo, com uma nota autoral, não a grade completa
// que a Pastore vende. Mantenha entre ~4 e 8.
//
// Fonte dos dados: catálogo 2027 em
// https://viagens.pastoreturismo.com.br/programacao-pastore-operadora
// (checado em 02/01/2027). Só entram pacotes com vagas abertas no momento da
// checagem ("Vagas disponíveis" ou "Lançamento") — nunca "Grupo completo".
// O status em si NÃO é renderizado na página: ele muda de um rebuild para o
// outro e a Anhangá não tem como garantir disponibilidade em tempo real, só
// confirmar na conversa. Por isso o CTA dos cards nunca promete vaga.
//
// Expiração: `expiraEm` (YYYY-MM-DD, fuso de São Paulo) é o último dia em que o
// pacote aparece — normalmente ~2 semanas antes da saída, para dar tempo de
// reserva. O rebuild diário do Cloudflare Pages remove os vencidos sem PR — ver
// lib/cruise-offers-schedule.js (reaproveitado aqui: a lógica de expiração é
// genérica, não específica de cruzeiro).
//
// Revisão periódica necessária: o catálogo da Pastore roda por temporada — os
// pacotes abaixo vencem com o tempo (o mais próximo em 2027-04-08). Reconferir
// a URL acima e repor a lista com a mesma cadência de data/cruiseOffers.ts,
// antes que a página fique vazia.
//
// Imagens: `imagem` é opcional e só aparece no card em destaque. Use um path
// relativo servido pelo R2 (media.anhanga.tur.br) com foto do próprio destino.
// Sem foto honesta do lugar, deixe o campo fora: melhor card só com texto do
// que foto de outro destino.

export interface PastorePackage {
  /** Slug estável — vira React key, data-tracking e não muda ao editar o mix. */
  id: string;
  /** Nome do pacote como aparece no catálogo da Pastore. */
  destino: string;
  categoria: 'Nacional' | 'Internacional';
  /** Rótulo de período legível ("Outubro 2026", "Dezembro 2026 – Janeiro 2027"). */
  periodo: string;
  /** Total de dias informado no catálogo, com deslocamento. */
  dias: number;
  /** Foto do destino no R2 (path sem host). Só o card em destaque exibe. */
  imagem?: { src: string; alt: string };
  /** 1–2 linhas autorais: por que ESTE pacote foi destacado. */
  notaCuratorial: string;
  /** Tags curtas — vira badge no card. */
  perfis: string[];
  /** No máximo um pacote em destaque por vez (ver layout da página). */
  featured?: boolean;
  /** Último dia visível (YYYY-MM-DD, São Paulo). */
  expiraEm: string;
}

export const PASTORE_PACKAGES: readonly PastorePackage[] = [
  {
    id: 'sicilia-malta-abr-2027',
    destino: 'Sicília e Malta',
    categoria: 'Internacional',
    periodo: '22 de abril a 4 de maio de 2027',
    dias: 13,
    notaCuratorial:
      'Palermo, Taormina, Siracusa, La Valletta e a ilha de Gozo no mesmo roteiro. Bom para quem já conhece Roma e Florença e quer outra Itália.',
    perfis: ['História', 'Quem já foi à Itália'],
    expiraEm: '2027-04-08',
  },
  {
    id: 'lencois-maranhenses-mai-2027',
    destino: 'Lençóis Maranhenses e São Luís',
    categoria: 'Nacional',
    periodo: '16 a 21 de maio de 2027',
    dias: 6,
    notaCuratorial:
      'Dunas, lagoas e o centro histórico de São Luís em seis dias. Em maio as lagoas costumam estar cheias.',
    perfis: ['Natureza', 'Sem voo internacional'],
    expiraEm: '2027-05-02',
  },
  {
    id: 'turquia-mai-2027',
    destino: 'Turquia: a rota dos impérios',
    categoria: 'Internacional',
    periodo: '22 de maio a 6 de junho de 2027',
    dias: 16,
    notaCuratorial:
      'Istambul, Capadócia, Pamukkale e Éfeso. São muitos trechos internos, e aqui eles já vêm resolvidos.',
    perfis: ['História', 'Roteiro longo'],
    expiraEm: '2027-05-08',
  },
  {
    id: 'foz-do-iguacu-jun-2027',
    destino: 'Foz do Iguaçu',
    categoria: 'Nacional',
    periodo: '13 a 17 de junho de 2027',
    dias: 5,
    notaCuratorial:
      'O mais curto da seleção. Serve de teste para quem nunca viajou em grupo.',
    perfis: ['Primeira vez em grupo', 'Roteiro curto'],
    expiraEm: '2027-05-30',
  },
  {
    id: 'franca-provence-jun-2027',
    destino: "França: Paris, Provence e Côte d'Azur",
    categoria: 'Internacional',
    periodo: '27 de junho a 11 de julho de 2027',
    dias: 15,
    imagem: { src: 'images/destinations/paris.jpg', alt: 'Vista de Paris' },
    notaCuratorial:
      'Paris e o sul da França na mesma viagem, na época em que os campos de lavanda da Provence costumam florescer.',
    perfis: ['Clássico europeu', 'Casal ou sozinho'],
    featured: true,
    expiraEm: '2027-06-13',
  },
  {
    id: 'marrocos-ago-2027',
    destino: 'Marrocos: palácios e desertos',
    categoria: 'Internacional',
    periodo: '28 de agosto a 8 de setembro de 2027',
    dias: 12,
    notaCuratorial:
      'As cidades imperiais e as dunas do Saara, com hospedagem em hotéis cinco estrelas.',
    perfis: ['Cultura', 'Hotéis 5 estrelas'],
    expiraEm: '2027-08-14',
  },
  {
    id: 'cidades-historicas-minas-set-2027',
    destino: 'Cidades históricas de Minas Gerais',
    categoria: 'Nacional',
    periodo: '13 a 18 de setembro de 2027',
    dias: 6,
    notaCuratorial:
      'Igrejas barrocas, casarões e ruas de pedra, com hospedagem em pousadas. Vale pelo ritmo e pela história, perto de casa.',
    perfis: ['História', 'Sem voo internacional'],
    expiraEm: '2027-08-30',
  },
];
