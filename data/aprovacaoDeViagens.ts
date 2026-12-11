// Textos e destinos da página /corporativo/aprovacao-de-viagens (separados do componente
// para os testes lerem sem compilar o MDX).
export const PAGE_URL = 'https://www.anhanga.tur.br/corporativo/aprovacao-de-viagens/';
export const TITLE = 'Aprovação de viagens corporativas: guia para pequenas empresas | Anhangá';
export const DESCRIPTION =
  'Quem pede, quem aprova e como acompanhar uma viagem a trabalho até a emissão. Guia simples para pequenas empresas.';

export const INFOGRAPHIC_SRC = '/images/corporativo/aprovacao-de-viagens-infografico-1080.webp';
export const INFOGRAPHIC_ALT =
  'Infográfico: Quem aprova a viagem a trabalho? Linha do tempo em seis passos: pedido (a empresa informa os dados e o pedido ganha protocolo), cotação (Anhangá), aprovação (gestor), pagamento antes da emissão (empresa), emissão (Anhangá) e pós-emissão no mesmo protocolo. Se o preço ou a condição mudar, pedimos nova aprovação. Os planos Básico e Gestão têm atendimento no horário comercial e emissão e alterações simples; só o Gestão tem consultor dedicado, política de viagens, aprovação do gestor, relatório mensal e controle de créditos. Horário comercial: segunda a sexta, 9h às 19h; sábado, 10h às 15h. Em risco imediato, procure primeiro o serviço de emergência do local.';

// Destino do pedido de proposta corporativa: o formulário de leads da /corporativo.
export const PROPOSAL_HREF = '/corporativo/#contato';

// Mesmo texto da seção "Perguntas frequentes" do MDX (dado estruturado precisa bater com o visível).
export const APROVACAO_FAQ_ITEMS = [
  {
    question: 'Preciso ter política de viagens por escrito?',
    answer: 'Para começar, bastam as cinco regras acima. No plano Gestão, ajustamos a política com você.',
  },
  {
    question: 'E se o aprovador estiver fora?',
    answer: 'O suplente decide. Por isso vale indicar um desde o começo.',
  },
  {
    question: 'A aprovação garante o preço?',
    answer:
      'Não. Preço e vaga só ficam garantidos conforme as condições do fornecedor na emissão. Se algo mudar antes, pedimos nova aprovação.',
  },
];
