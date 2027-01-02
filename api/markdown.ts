import { FAQ_SCHEMA_ITEMS } from '../data/faqData';
import { BLOG_POST_MANIFEST } from '../data/blogManifest';
import { BLOG_POST_MARKDOWN } from '../data/blogMarkdown';
import { checkRateLimit } from '../lib/rate-limit';
import { getClientIP, buildRateLimitHeaders } from '../lib/network';
import { logger } from '../lib/logger';
import { memoize0 } from '../lib/memoize';

const SITE_BASE = 'https://www.anhanga.tur.br';
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 20;

function tokenCount(text: string): number {
    return Math.ceil(text.length / 4);
}

function markdownResponse(body: string, status = 200): Response {
    return new Response(body, {
        status,
        headers: {
            'Content-Type': 'text/markdown; charset=utf-8',
            'x-markdown-tokens': String(tokenCount(body)),
            'Vary': 'Accept',
            'Cache-Control': status === 200
                ? 'public, max-age=3600, stale-while-revalidate=86400'
                : 'no-cache, no-store, must-revalidate',
        },
    });
}

// PERFORMANCE: every page builder below is a pure function of module-scope
// constants (FAQ_SCHEMA_ITEMS, BLOG_POST_MANIFEST, SITE_BASE) — its output never
// varies between requests within a deployment. This endpoint exists specifically
// for LLM/agent/crawler consumption (see comment below), so the same handful of
// paths get hit repeatedly by bots re-reading the same static pages. `memoize0`
// (lib/memoize.ts) caches each builder's return value after the first call so
// repeat requests just return the cached string instead of re-running the
// array map + ~90-line template concatenation from scratch.

// Content duplicated from JSX components intentionally — separate Markdown source for LLM/agent consumption
const homePage = memoize0((): string => {
    const faqSection = FAQ_SCHEMA_ITEMS.map(
        ({ question, answer }) => `### ${question}\n\n${answer}`
    ).join('\n\n');

    return `# Anhangá Viagens — Agência de Turismo Personalizada

**Site:** ${SITE_BASE}
**Cadastur:** 37.036.732/0001-41
**Atendimento:** chatbot IA disponível 24h; especialistas humanos de segunda a sexta, das 9h às 19h, e sábado, das 10h às 15h (horário de Brasília)

Agência especializada em roteiros 100% personalizados para destinos nacionais e internacionais.

## Serviços

- Roteiros 100% personalizados — sem pacotes prontos
- Atendimento humano por especialistas de viagem
- Suporte via WhatsApp de segunda a sexta, das 9h às 19h, e sábado, das 10h às 15h (horário de Brasília)
- Emissão de passagens, hotéis, ingressos e passeios
- Tratamento de vistos e documentação internacional
- Turismo 50+ / Melhor Idade — ritmo desacelerado, conforto e acessibilidade
- Pacotes para festivais (Lollapalooza) e parques temáticos (Beto Carrero World, Hopi Hari)

## Destinos

| Destino | País | Avaliação | A partir de |
|---------|------|-----------|-------------|
| Orlando | EUA | ⭐ 4.98 | R$ 15.000 |
| Punta Cana | Rep. Dominicana | ⭐ 4.95 | R$ 3.800 |
| Cancún | México | ⭐ 4.89 | R$ 4.100 |
| Beto Carrero World | Brasil | ⭐ 4.92 | R$ 1.200 |
| Gramado | Brasil | ⭐ 4.91 | R$ 2.200 |
| Rio de Janeiro | Brasil | ⭐ 4.93 | R$ 1.900 |
| Natal | Brasil | ⭐ 4.92 | R$ 2.300 |
| Cusco / Machu Picchu | Peru | ⭐ 4.98 | R$ 4.200 |
| Santiago | Chile | ⭐ 4.88 | R$ 3.500 |
| Cartagena | Colômbia | ⭐ 4.90 | R$ 3.900 |
| Paris | França | ⭐ 4.92 | R$ 6.200 |
| Lisboa | Portugal | ⭐ 4.96 | R$ 5.500 |

## Como funciona (4 passos)

1. **Vamos conversar?** — Você nos conta seus sonhos e orçamento via chatbot IA
2. **Desenhando o sonho** — Especialistas criam um roteiro dia a dia personalizado
3. **Burocracia? Deixa com a gente** — Emitimos voos, hotéis e passeios, parcelamos
4. **Fui! Partiu viajar** — Você recebe os vouchers organizados e conta com suporte via WhatsApp de segunda a sexta, das 9h às 19h, e sábado, das 10h às 15h (horário de Brasília)

## Perguntas Frequentes

${faqSection}

## Páginas Especializadas

- Beto Carrero World: ${SITE_BASE}/beto-carrero
- Lollapalooza Brasil: ${SITE_BASE}/lollapalooza
- Orlando / Disney / Universal: ${SITE_BASE}/orlando
- Turismo Melhor Idade (50+): ${SITE_BASE}/melhor-idade
`;
});

const lollapaloozaPage = memoize0((): string => {
    return `# Lollapalooza Brasil — Anhangá Viagens

**URL:** ${SITE_BASE}/lollapalooza
**Status:** Hospedagem para a edição de 2027.
**Datas:** 19, 20 e 21 de março de 2027, no Autódromo de Interlagos, em São Paulo.

## Sobre

A Anhangá Viagens procura hospedagem em São Paulo para quem vai ao Lollapalooza Brasil 2027. Ingresso e transporte não estão inclusos. Pedido de cotação em: ${SITE_BASE}/lollapalooza

## Perguntas Frequentes

### Ainda dá para reservar hospedagem para o Lollapalooza 2027?

Sim. A Anhangá procura hospedagem em São Paulo para quem vai ao festival, de acordo com os dias, a cidade de saída e o orçamento. As opções dependem da disponibilidade dos hotéis na hora da cotação.

### Quando é o Lollapalooza Brasil 2027?

Nos dias 19, 20 e 21 de março de 2027, no Autódromo de Interlagos, em São Paulo. Segundo a organização, os portões abrem às 11h e o evento termina à 1h da manhã.

### O pacote inclui ingresso?

Não. A gente cuida da hospedagem. O ingresso é vendido no canal oficial do festival, a Ticketmaster Brasil.

### O pacote inclui transporte até o autódromo?

Não. O transporte não está incluso. A gente considera o acesso à Linha 9-Esmeralda na hora de sugerir o hotel.

### Qual a melhor região para se hospedar durante o festival?

Bairros com acesso à Linha 9-Esmeralda, que atende a estação Autódromo, facilitam a chegada. Pinheiros e Vila Olímpia são boas opções para quem também quer bares e restaurantes por perto.

### Quantas noites devo reservar?

Conte a noite de cada dia de festival, inclusive a do último, porque os shows terminam de madrugada. Quem vai nos três dias costuma precisar de pelo menos três noites, de sexta para segunda.
`;
});

const betoCarreroPage = memoize0((): string => {
    return `# Pacote Beto Carrero World — Anhangá Viagens

**URL:** ${SITE_BASE}/beto-carrero
**A partir de:** R$ 1.200 a R$ 1.800 por pessoa
**Avaliação:** ⭐ 5.0

## Sobre

Beto Carrero World é o maior parque temático da América Latina, localizado em Penha, Santa Catarina. A Anhangá oferece pacotes completos com hotel próximo, ingressos e, opcionalmente, transfers. Somos parceiros credenciados oficiais do parque.

## O que está incluído nos pacotes

- Ingressos oficiais Beto Carrero World (parceiro credenciado)
- Hospedagem em hotéis próximos ao parque (várias categorias)
- Opção de transfer privativo ou coletivo
- Roteiro sugerido por especialistas
- Suporte via WhatsApp durante a viagem, de segunda a sexta, das 9h às 19h, e sábado, das 10h às 15h (horário de Brasília)

## Principais atrações

- Hot Wheels (família e crianças)
- FireWhip (montanha-russa radical)
- Zoológico interno
- Área temática Madagascar

## Perguntas Frequentes

### Quanto custa em média um pacote para o Beto Carrero?

O valor varia conforme a temporada e o tipo de hospedagem, mas pacotes personalizados que incluem hotel próximo e ingressos costumam começar em torno de R$ 1.200 a R$ 1.800 por pessoa, dependendo da origem e duração.

### Qual a idade recomendada para visitar o parque?

O Beto Carrero World possui atrações para todas as idades. Desde a área temática da Hot Wheels e Madagascar para os pequenos, até montanhas-russas radicais como a FireWhip para os mais velhos. É um destino perfeito para famílias com crianças de todas as faixas etárias.

### Como funciona o estacionamento no Beto Carrero?

O parque oferece um amplo estacionamento oficial pago e seguro. Para quem quer mais comodidade, nossos pacotes podem incluir transfers privativos ou coletivos saindo direto do hotel, eliminando preocupações com trânsito e vagas.

### Qual a duração ideal para viajar ao Beto Carrero?

Para aproveitar o parque com conforto e conhecer as principais atrações, recomendamos roteiros de 3 a 4 dias, permitindo pelo menos 2 dias inteiros dentro do parque.
`;
});

const orlandoPage = memoize0((): string => {
    return `# Pacotes para Orlando — Anhangá Viagens

**URL:** ${SITE_BASE}/orlando
**A partir de:** R$ 15.000
**Avaliação:** ⭐ 4.98

## Sobre

Orlando é a capital mundial da diversão. A Anhangá planeja viagens completas incluindo Disney World, Universal Studios, compras nos outlets e toda a logística para que você foque apenas em aproveitar.

## O que está incluído nos pacotes

- Passagens aéreas (consultadas para o melhor preço do dia)
- Hospedagem em hotéis próximos aos parques ou resorts dentro da Disney
- Ingressos para Disney e Universal (com orientação sobre Genie+ e Lightning Lane)
- Roteiro personalizado dia a dia
- Orientação para visto americano (documentação e prazos)
- Suporte via WhatsApp durante a viagem, de segunda a sexta, das 9h às 19h, e sábado, das 10h às 15h (horário de Brasília)

## Perguntas Frequentes

### Qual a melhor época para viajar para Orlando?

Para quem busca economia e parques menos cheios, os meses de maio, setembro e final de outubro são excelentes. Se o foco for clima agradável e eventos sazonais, novembro e dezembro oferecem a magia das festas, embora com maior movimento.

### Preciso de visto americano para viajar para Orlando?

Sim, cidadãos brasileiros necessitam de visto americano válido. Nossa equipe orienta sobre os passos necessários e prazos recomendados para que você organize sua documentação com antecedência e segurança.

### A Anhangá oferece suporte se eu tiver algum problema lá fora?

Sim. Nosso diferencial é o suporte especializado via WhatsApp, de segunda a sexta, das 9h às 19h, e sábado, das 10h às 15h (horário de Brasília). Seja um ajuste no roteiro, dúvida em um hotel ou imprevisto, nossa equipe ajuda você dentro desse horário.

### É a nossa primeira viagem. Vocês ajudam com o roteiro detalhado?

Com certeza. Entregamos um roteiro personalizado dia a dia, indicando quais parques visitar primeiro, dicas de filas (Genie+ e Lightning Lane) e até sugestões de restaurantes onde as crianças mais se divertem.

### Qual a duração ideal de uma viagem para Orlando?

Para conseguir visitar os principais parques da Disney e Universal com calma, recomendamos uma estadia de 10 a 14 dias. Isso permite intercalar dias intensos de parque com dias de descanso ou compras.
`;
});

const melhorIdadePage = memoize0((): string => {
    return `# Turismo 50+ / Melhor Idade — Anhangá Viagens

**URL:** ${SITE_BASE}/melhor-idade
**Avaliação:** ⭐ 4.96 (18 avaliações)

## Sobre

A Anhangá é especialista em viagens para o público 50+. Nossos roteiros focam em ritmo desacelerado, conforto extremo, hotéis com acessibilidade, suporte por WhatsApp em horário de atendimento e curadoria de experiências culturais enriquecedoras, sem o estresse de deslocamentos exaustivos.

## Diferenciais para o público 50+

- Ritmo de viagem desacelerado — sem correria
- Hotéis com boa acessibilidade e conforto premium
- Curadoria cultural: gastronomia, história, arte
- Suporte via WhatsApp durante a viagem, de segunda a sexta, das 9h às 19h, e sábado, das 10h às 15h (horário de Brasília)
- Guias acompanhantes especializados (para grupos)
- Atenção a restrições alimentares e de mobilidade

## Destinos favoritos para o público 50+

- Portugal (Lisboa, Porto, Douro) — infraestrutura e cultura
- Itália (Toscana, Roma, Veneza) — riqueza histórica
- Gramado (Brasil) — clima europeu, conforto e romanticismo
- Cruzeiros de luxo — logística simplificada
- Orlando (adaptado) — com foco em conforto e ritmo adequado

## Perguntas Frequentes

### O que define uma viagem para a melhor idade na Anhangá?

Nossos roteiros focam em ritmo desacelerado, conforto extremo, hotéis com acessibilidade, suporte por WhatsApp em horário de atendimento e curadoria de experiências que valorizam a cultura e a gastronomia local, sem o estresse de deslocamentos exaustivos.

### A agência oferece acompanhamento durante a viagem?

Oferecemos suporte remoto via WhatsApp de segunda a sexta, das 9h às 19h, e sábado, das 10h às 15h (horário de Brasília). Para grupos específicos, podemos organizar guias acompanhantes especializados no público 50+ que cuidam de toda a logística e bem-estar do grupo.

### Quais os destinos mais recomendados para o público 50+?

Destinos como Portugal, Itália (especialmente Toscana), Gramado no Brasil, e cruzeiros de luxo são favoritos pela infraestrutura e riqueza cultural. Também adaptamos destinos como Orlando com foco em ritmo adequado e conforto.

### Como funciona o atendimento personalizado?

Realizamos uma conversa detalhada para entender preferências de mobilidade, restrições alimentares e interesses culturais. A partir disso, desenhamos um roteiro que respeita o seu tempo e prioriza sua segurança.
`;
});

const blogIndexPage = memoize0((): string => {
    const postList = BLOG_POST_MANIFEST.map(
        (post) =>
            `- [${post.title}](${SITE_BASE}/blog/${post.slug}/) — ${post.date}\n  ${post.excerpt}`
    ).join('\n');

    return `# Blog Anhangá Viagens

**URL:** ${SITE_BASE}/blog/

Guias práticos de viagem escritos pela equipe da Anhangá Viagens: destinos, documentação (vistos, ETIAS), seguros, festivais, parques e roteiros para viajantes brasileiros.

## Posts

${postList}
`;
});

function routeMarkdown(rawPath: string): Response {
    if (rawPath.length > 512) {
        return markdownResponse('# Erro\n\nCaminho muito longo.', 400);
    }

    // Normalize: single leading slash, no trailing slash, lowercase for case-insensitive matching
    const path = ('/' + rawPath.replace(/^\/+/, '').replace(/\/+$/, '')).toLowerCase();

    switch (path) {
        case '/':
            return markdownResponse(homePage());
        case '/lollapalooza':
            return markdownResponse(lollapaloozaPage());
        case '/beto-carrero':
            return markdownResponse(betoCarreroPage());
        case '/orlando':
            return markdownResponse(orlandoPage());
        case '/melhor-idade':
            return markdownResponse(melhorIdadePage());
        case '/blog':
            return markdownResponse(blogIndexPage());
        default: {
            const blogMatch = path.match(/^\/blog\/([a-z0-9-]+)$/);
            if (blogMatch) {
                // typeof guard: slugs como "constructor" alcançariam propriedades
                // herdadas do prototype em vez de retornar undefined.
                const markdown = BLOG_POST_MARKDOWN[blogMatch[1]];
                if (typeof markdown === 'string') {
                    return markdownResponse(markdown);
                }
            }
            // Sanitize before including in response body
            const safeDisplay = rawPath.slice(0, 80).replace(/[^\w\-/]/g, '');
            return markdownResponse(
                `# Página não encontrada\n\nNão há versão em Markdown para o caminho \`${safeDisplay}\`.\n\nConsulte [${SITE_BASE}](${SITE_BASE}) para o conteúdo completo.\n`,
                404
            );
        }
    }
}

export default async function handler(req: Request): Promise<Response> {
    const clientIP = getClientIP(req);
    const rateLimit = await checkRateLimit(clientIP, {
        limit: RATE_LIMIT_MAX_REQUESTS,
        windowMs: RATE_LIMIT_WINDOW_MS,
        prefix: 'ratelimit:markdown',
    });

    if (!rateLimit.allowed) {
        logger.warn('RATE_LIMIT:markdown', { subjectKey: rateLimit.subjectKey });
        return new Response('Muitas requisições. Tente novamente em breve.', {
            status: 429,
            headers: {
                'Content-Type': 'text/plain; charset=utf-8',
                'Retry-After': String(Math.ceil(rateLimit.resetIn / 1000)),
                ...buildRateLimitHeaders({ ...rateLimit, remaining: 0 }, RATE_LIMIT_MAX_REQUESTS),
            },
        });
    }

    const url = new URL(req.url);
    const rawPath = url.searchParams.get('path') ?? '/';
    const response = routeMarkdown(rawPath);

    // The 200 path is `Cache-Control: public`, shared across every client requesting
    // the same page — attaching this client's per-IP quota there would let a CDN or
    // browser cache replay one visitor's remaining/reset values to another for up to
    // an hour. Only the non-200 paths here are already no-store, so only those are
    // safe to carry per-client rate-limit state.
    const headers = new Headers(response.headers);
    if (response.status !== 200) {
        for (const [name, value] of Object.entries(buildRateLimitHeaders(rateLimit, RATE_LIMIT_MAX_REQUESTS))) {
            headers.set(name, value);
        }
    }

    return new Response(response.body, { status: response.status, headers });
}
