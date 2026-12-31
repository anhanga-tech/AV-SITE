# Matriz de Operadores e Transferências Internacionais

**Base legal:** Arts. 33 a 36 da Lei nº 13.709/2018 (LGPD) e Resolução CD/ANPD nº 19/2024 (Regulamento de Transferência Internacional de Dados)

---

| Campo | Informação |
|---|---|
| **Controlador (exportador)** | Anhangá Turismo Ltda. — CNPJ 37.036.732/0001-41 |
| **Encarregado (DPO)** | Felipe William Rodrigues Silva — privacidade@anhanga.tur.br |
| **Versão** | 0.30 |
| **Data de elaboração** | 11/09/2026 |
| **Última revisão** | 30/12/2026 |
| **Status** | Rascunho — levantamento técnico feito a partir do código; evidências contratuais e revisão jurídica **pendentes** |
| **Issue** | [#1542](https://github.com/anhanga-tech/AV-SITE/issues/1542) (achados LGPD-04 e LGPD-05 da auditoria de 28/08/2026) |
| **Documentos relacionados** | [`ripd-legitimo-interesse.md`](./ripd-legitimo-interesse.md) · [`direitos-dos-titulares.md`](./direitos-dos-titulares.md) · Política de Privacidade (`components/privacy/`, seções 5 a 8 e 10) · `pages/ExclusaoDados.tsx` |

---

## 1. Como ler esta matriz

Este repositório é **público**. A matriz registra apenas o *inventário* e *ponteiros* para as evidências — nunca o texto de DPA, IDs de conta, hostnames de instâncias ou URLs de console. As evidências contratuais ficam no repositório documental com acesso controlado (ver seção 4) e são referenciadas aqui pela coluna **Evidência**.

Cada afirmação sobre país/região traz a **fonte**, porque o achado da auditoria foi justamente a falta de evidência verificável:

| Fonte | Significado |
|---|---|
| `código` | Verificado no código deste repositório (arquivo citado) |
| `política do fornecedor` | Afirmação pública do fornecedor, ainda não conferida contra o contrato assinado |
| `indício técnico` | Resolução DNS / geolocalização de IP feita em 11/09/2026. **Não é confirmação** de onde os dados são armazenados — só aponta a hipótese a confirmar |
| `a confirmar` | Sem evidência ainda; precisa de consulta ao console/contrato do fornecedor |

Status possíveis do mecanismo do art. 33: `não verificado` · `evidência obtida` · `revisado pelo DPO/jurídico`. **Nenhum fornecedor passou de `não verificado` nesta versão.**

## 2. Matriz de operadores ativos

Exportador em todas as linhas: Anhangá Turismo Ltda. (Brasil).

### 2.1 Cloudflare, Inc. — hospedagem, edge, tags server-side, mídia, analytics próprio

| Campo | Detalhe |
|---|---|
| **Importador** | Cloudflare, Inc. (EUA) |
| **Serviços em uso** | Pages + Pages Functions (site e `api/*`), Zaraz (tags server-side), R2 (`media.anhanga.tur.br`), AI Gateway (proxy das chamadas ao Gemini), Worker de coleta do Traks (ver 2.3), **Web Analytics (beacon RUM de zona)** — ativo após a mudança de 10/09/2026, servido pelo próprio domínio e disparando `POST /cdn-cgi/rum` no carregamento e no `pagehide` (`docs/ops/cloudflare-rules.md`) |
| **Dados** | IP e cabeçalhos de toda requisição; corpo dos formulários (lead, contato, quiz, waitlist, NPS) em trânsito pelas Functions; **no R2, os depoimentos do Google** (`reviews/google-reviews.json`: nome do autor, identificador do review, nota, data e texto) **e as fotos de perfil dos autores** (`reviews/<id do review>.jpg`), enviados por `scripts/fetch-google-reviews.ts` e servidos publicamente pelo CDN. O objeto é sobrescrito a cada coleta; incluir o id em `data/reviewsBlocklist.json` tira o depoimento do próximo build e, na execução seguinte do workflow, apaga-o do JSON e a foto do bucket, mesmo que a coleta falhe — `código`; conversa do chatbot em trânsito pelo AI Gateway; eventos de navegação/conversão via Zaraz. **Web Analytics (RUM):** página visitada, referrer, dados técnicos do navegador e métricas de Core Web Vitals, sem cookie e sem identificador que persista entre visitas — coleta que ocorre **fora do aviso de cookies**, no mesmo caso do Traks (2.3) — `código`/`indício técnico`. **Estatística do próprio Zaraz:** cookie `HttpOnly` `cfz_zaraz-analytics`, com id aleatório de visitante (365 dias, renovado a cada visita) e id de sessão (30 min), gravado também para quem recusa a medição — `indício técnico` (medido em produção em 26/12/2026). Os demais dados tratados por ela e a retenção na Cloudflare estão `a confirmar` |
| **Finalidade** | Hospedagem, entrega, segurança, mensuração e intermediação server-side de conversões |
| **Duração** | Contínua enquanto houver contrato. AI Gateway configurado **sem** persistir prompt/resposta (cabeçalho `cf-aig-collect-log-payload: false` enviado em `lib/ai/gemini-config.ts`) — `código` |
| **País/região** | Rede global (processamento no PoP mais próximo; requisições brasileiras observadas em GRU) — `indício técnico`. Região de armazenamento de R2/D1/logs — `a confirmar` |
| **Suboperadores** | `a confirmar` — lista pública de subprocessadores da Cloudflare, versão vigente a arquivar |
| **Mecanismo art. 33** | `não verificado`. Confirmar se o DPA da Cloudflare aceito na conta cobre Zaraz e AI Gateway (pendência já aberta no RIPD, Atividade 1) e se incorpora as cláusulas-padrão da Res. CD/ANPD nº 19/2024 |
| **Evidência** | — |

### 2.2 Google LLC — Gemini, GA4, Google Ads

| Campo | Detalhe |
|---|---|
| **Importador** | Google LLC (EUA) |
| **Serviços em uso** | Gemini API via Google AI Studio (`lib/ai/gemini-config.ts`, provider `google-ai-studio` no AI Gateway); GA4 via Zaraz (`hideOriginalIP`) — a única tool do Google configurada no Zaraz hoje (`docs/superpowers/plans/2026-09-01-zaraz-tag-migration.md`). **Google Ads: previsto, ainda não implementado pelo Zaraz** — o `GOOGLE_ADS_CONVERSION_ID` (`AW-…`) está no `wrangler.toml` mas nenhum código o lê, e a propagação de conversões do GA4 para o Ads depende do link de contas e da marcação de conversão no painel, ambos `a confirmar` (`docs/product/odoo-ads-conversion-decision.md`). O Google Ads já recebe dados como plataforma de campanha (os cliques que trazem `gclid`/`wbraid`/`gbraid`); o que não existe hoje é o envio de conversões por esta via. |
| **Dados** | Gemini: texto das conversas do chatbot (pode conter nome, datas, destino, orçamento). GA4/Ads: eventos de navegação com identificador pseudonimizado, IP suprimido. **São dois identificadores distintos:** (a) o `client_id` do protocolo, gerado e persistido pelo próprio Zaraz em cookie `HttpOnly` — ilegível por JavaScript de página e já presente no Pageview automático, antes de qualquer código nosso rodar; (b) o cookie próprio `anhanga_ga_cid`, enviado apenas em eventos customizados como propriedade `ga_client_id` (`utils/generate-lead-analytics.ts`), que o Managed Component **não** reconhece como `cid` — logo não unifica a sessão GA4 e é o único dos dois que também é gravado no CRM. Consequência para direitos do titular: um pedido de exclusão alcança o `anhanga_ga_cid` (navegador e CRM), mas o identificador do Zaraz só pode ser tratado pela exclusão de dados no painel do GA4 — `código` + `docs/superpowers/plans/2026-09-01-zaraz-tag-migration.md`; além dos eventos de navegação, os eventos customizados levam **dados de interesse de viagem declarados pelo titular**, ligados aos identificadores persistentes: `destination` (texto livre digitado no formulário, filtrado por `isSafeTrackingValue` contra e-mail/telefone mas não contra outros dados) no `generate_lead` (`utils/generate-lead-analytics.ts`) e o perfil de viajante derivado (`quiz_profile`, `quiz_profile_name`) no `quiz_lead` (`hooks/useQuizCapture.ts`) — `código`. No fluxo Odoo → GA4 (`/api/purchase-dispatch` → `lib/conversions/google.ts`, Measurement Protocol) vão `client_id`, `session_id`, `gclid`, destino, valor e `transaction_id` do negócio ganho. |
| **Finalidade** | Atendimento automatizado (chatbot), mensuração, publicidade |
| **Duração** | GA4: 14 meses (painel). Gemini: `a confirmar` — depende do nível da conta (os termos do nível gratuito do AI Studio permitem uso do conteúdo para melhoria de produto; o nível pago não) |
| **País/região** | EUA / infraestrutura global — `política do fornecedor` |
| **Suboperadores** | `a confirmar` |
| **Mecanismo art. 33** | `não verificado`. Arquivar: Google Ads Data Processing Terms / Data Processing Addendum aceito no GA4 e no Ads; termos da Gemini API com o nível de faturamento vigente |
| **Evidência** | — |

> **Achado (P1) — corrigido:** o link de convite do NPS (`/nps?token=…`) levava na query uma credencial que autoriza escrita no registro do cliente no Odoo e um payload `base64url` reversível com e-mail e nome, e o Pageview automático do Zaraz enviava a URL com query ao GA4 (`page_location`). Desde a correção da [#1666](https://github.com/anhanga-tech/AV-SITE/issues/1666), a borda (`functions/[[path]].ts` → `lib/nps-invite-redirect.ts`) responde ao link com um redirect 303 para `/nps/` limpo **antes** de servir qualquer HTML: o token passa a um cookie `HttpOnly`, `SameSite=Strict`, restrito a `/api/submit-nps`, e o nome exibido na saudação vem do payload verificado — os parâmetros `token`, `firstname` e `email` saem da URL. GA4/Zaraz, o beacon do Web Analytics (2.1) e o Traks (2.3) passam a receber `/nps/?i=<ref>` sem credencial nem identificador do titular: o `ref` é aleatório a cada abertura do link e só nomeia os cookies daquela aba; parâmetros de campanha (`utm_*`) que o e-mail acrescentar continuam na URL — `código` (`tests/nps-invite-redirect.test.ts`, `tests/e2e/nps-form.spec.ts`). Desde a [#1814](https://github.com/anhanga-tech/AV-SITE/issues/1814) o token é opaco: leva só um identificador aleatório assinado, e quem vê o link (provedor de e-mail, encaminhamento) não lê e-mail nem nome — `código` (`tests/nps-link-hook.test.ts`). Resíduo temporário: os links emitidos antes disso continuam legíveis e aceitos até expirar (30 dias) — `docs/ops/nps-invite.md`.

> **Achado — corrigido:** a landing `/quiz` aceita `?email=&nome=&sobrenome=&skip=true` para pré-preencher (ou pular) o formulário a partir de links de e-mail, e o Pageview automático do Zaraz levava essa URL ao GA4 (`page_location`) do mesmo jeito que levava o convite do NPS — os eventos customizados já redigiam esses campos (`utils/formAnalytics.ts`), o Pageview automático não. Agora a borda (`functions/[[path]].ts` → `lib/quiz-prefill-redirect.ts`) responde ao link com um redirect 303 para `/quiz/` limpo **antes** de servir qualquer HTML: `email`, `nome`, `sobrenome` e `skip` saem da URL e vão para o cookie `quiz_prefill` (`Path=/quiz`, `SameSite=Strict`, no máximo 30 min), que a página lê uma vez e apaga em seguida. Diferente do `nps_invite`, ele não pode ser `HttpOnly` — é a própria página que preenche o formulário —, mas não é credencial: são os mesmos dados que o visitante digitaria. GA4/Zaraz, o beacon do Web Analytics (2.1) e o Traks (2.3) passam a receber `/quiz/` sem dado do titular; `utm_*` continuam na URL — `código` (`tests/quiz-prefill-redirect.test.ts`, `tests/e2e/quiz-prefill.spec.ts`). Resíduo: quem vê o link em si (provedor de e-mail, encaminhamento) continua vendo e-mail e nome em claro; não foi possível confirmar, pelo repositório, qual fluxo de e-mail gera esses links.

> **Achado — corrigido (#1641):** as landings não carregam mais CSS nem fontes do Google. Outfit e Space Mono são geradas por `scripts/build-fonts.mjs` e servidas pela própria origem, com CSS carregado só nas rotas que as usam. Beto Carrero já usa Poppins local; os links sem uso de Fredoka/Nunito foram removidos. Não há mais transferência direta de IP e user agent ao Google para renderização de fontes nessas páginas. O preview standalone de design em `docs/design/brand-system/` permanece fora do bundle do site.

### 2.3 Traks (software de analytics self-hosted)

| Campo | Detalhe |
|---|---|
| **Importador** | Hipótese: nenhum importador novo — o coletor responde como `traks-collect` em `analytics-collect.anhanga.tur.br` (servido pela Cloudflare) e o Traks se descreve como "self-hosted on Cloudflare, your data in your own account". Se confirmado, o operador é a Cloudflare (2.1) e o Traks é só software — `indício técnico` + `política do fornecedor` |
| **Dados** | Pageviews (caminho, referrer, largura de tela), eventos de conversão, identificador de sessão aleatório em `sessionStorage` (30 min). Sem cookies e sem gate de consentimento para o script em si — o bloqueio de cookies não impede a coleta analítica — `código` (`index.html`, `utils/traks.ts`). Desde 13/10/2026, se não houver consentimento de medição registrado, `index.html` remove UTM e click IDs da URL com `history.replaceState` antes de agendar o `t.js`, então o coletor não observa esses parâmetros na query. O script analítico continua a carregar (legítimo interesse). Declarado na política, seção 4.2; oposição por e-mail ao Encarregado (seção 9.4) |
| **Finalidade** | Mensuração própria de conversões |
| **Duração** | `a confirmar` no painel do Traks. Os 30 minutos citados acima são só do identificador de sessão no `sessionStorage` do navegador — não dizem nada sobre quanto tempo os pageviews, UTMs e eventos ficam no armazenamento do Worker. A seção 7.1 da política publica 14 meses **com base no GA4**, prazo que não se aplica a este conjunto: definir o próprio na tabela de retenção (#1544) antes de publicá-lo |
| **País/região** | `a confirmar` — região do banco (D1/Analytics Engine) onde o Worker grava |
| **Mecanismo art. 33** | Herda o da Cloudflare, se a hipótese se confirmar |
| **Evidência** | — |
| **Pendência** | Confirmar no dashboard Cloudflare que o Worker `traks-collect` e o armazenamento estão na conta da Anhangá. Se o Traks for serviço gerenciado de terceiro, ele vira operador próprio e precisa entrar na seção 6.1 da política |

### 2.4 Meta Platforms, Inc. e TikTok Pte. Ltd. — conversões server-side

| Campo | Detalhe |
|---|---|
| **Importador** | Meta Platforms, Inc. (EUA) / Meta Platforms Ireland Ltd.; TikTok Pte. Ltd. (Singapura) |
| **Serviços em uso** | (a) Conversions API (Meta) e Events API (TikTok) disparadas pelo Zaraz **somente após consentimento de marketing** (sem pixel no navegador). (b) Loop Odoo → Meta: `/api/purchase-dispatch` → `lib/conversions/meta.ts` (`graph.facebook.com`), acionado por webhook do n8n quando um negócio é ganho. O kill switch `PURCHASE_DISPATCH_ENABLED` vem **ligado por padrão** (`api/purchase-dispatch.ts`); se o fluxo está de fato ativo depende do workflow no n8n — `a confirmar` |
| **Dados** | (a) Eventos de conversão, identificadores de clique (fbclid/ttclid), dados técnicos do navegador. (b) **E-mail, telefone, nome e sobrenome em hash SHA-256**, `fbp`/`fbc`, **IP e user agent em claro** (exigência da CAPI), destino e valor da compra — `código` (`lib/conversions/meta.ts`). Esse envio é independente do Customer Match (seção 5.5 da política, que segue **inativo**) e **não está descrito na política pública** — se o fluxo (b) estiver ativo, a política precisa declará-lo, com finalidade e base legal |
| **Finalidade** | Mensuração e otimização de campanhas pagas |
| **País/região** | EUA / Singapura e infraestrutura global — `política do fornecedor` |
| **Suboperadores** | `a confirmar` |
| **Mecanismo art. 33** | `não verificado`. Arquivar Meta Business Tools Terms + Data Processing Terms; TikTok Business Products (Data) Terms |
| **Evidência** | — |

### 2.5 Odoo S.A. — CRM

| Campo | Detalhe |
|---|---|
| **Importador** | Odoo S.A. (Bélgica) |
| **Serviços em uso** | Odoo Online — recebe os 5 formulários do site via JSON-RPC (`services/odoo.ts`) e as notas internas do link de proposta no `crm.lead` (`lib/proposal-odoo-notes.ts`) |
| **Dados** | Nome, e-mail, telefone, perfil de viagem/BANT, **empresa, cargo e indicação** do formulário corporativo (`partner_name`, `function` e descrição do `crm.lead` — `lib/odoo-lead-mapping.ts`), UTMs e click IDs, `x_ga_client_id`, consentimento LGPD, nota NPS e **respostas livres do NPS** (motivo da nota e destaque da viagem, gravados no campo `comment` do parceiro — `lib/odoo-lead-mapping.ts`), que podem conter dados pessoais adicionais. Link de proposta (#1894): nota "Proposta enviada" com o link do cliente e a validade, nota "Proposta aberta" com data, hora e número da abertura, e tarefa de retorno com mensagem sugerida, primeiro nome e destino — `código` |
| **Finalidade** | Gestão comercial de leads e relacionamento |
| **Duração** | 5 anos após a última interação (política, seção 7.1) — aprovação da tabela de retenção em #1544 |
| **País/região** | O IP do banco resolve para OVH em Montréal, Canadá — `indício técnico`. Região do datacenter do banco — `a confirmar` no painel da assinatura Odoo |
| **Suboperadores** | Odoo publica lista (OVH, Google Cloud etc.) — `a confirmar` versão vigente |
| **Mecanismo art. 33** | `não verificado`. Arquivar o Odoo Data Processing Agreement vigente e verificar se incorpora as cláusulas-padrão ANPD |
| **Evidência** | — |

### 2.6 Upstash, Inc. — rate limiting

| Campo | Detalhe |
|---|---|
| **Importador** | Upstash, Inc. (EUA) |
| **Serviços em uso** | Redis REST para rate limit dos endpoints de API (`lib/rate-limit.ts`), convite de NPS (`lib/nps-invite-store.ts`) e controle de replay (`lib/nps-invite-replay.ts`) e lock de idempotência das submissões que criam lead/parceiro no Odoo (`lib/odoo-lead-idempotency.ts`). Link de proposta (#1894): registro da proposta (`lib/proposal-store.ts`) e das aberturas (`lib/proposal-opens.ts`) |
| **Dados** | Chave de rate limit pseudonimizada (`<prefixo>:<subjectKey>`, HMAC-SHA-256 do IP com `RATE_LIMIT_KEY_SECRET`, truncada; o IP em claro não é gravado) e um contador — `código` (`lib/rate-limit.ts`). Envio do formulário interno de propostas (`proposta:form:<id>`): identificador aleatório, sem dado de pessoa, por 24 horas — `código` (`lib/proposal-store.ts`). Registro de uso único do convite de NPS (`nps:invite:used:<hash>`, resumo SHA-256 do identificador do convite, ou o `jti` nos links antigos; sem dados de contato) — `código` (`lib/nps-invite-replay.ts`, `api/submit-nps.ts`). Convite de NPS (`nps:invite:rec:<hash>`): primeiro nome do cliente, id do contato no Odoo e vencimento, sem e-mail; a chave é o resumo SHA-256 do identificador, que não permite remontar o link — `código` (`lib/nps-invite-store.ts`). Lock de concorrência de toda submissão que gera lead no Odoo (`odoo:lead:lock:<chave>`): a chave é o `event_id` gerado no navegador ou, na ausência dele, um resumo SHA-256 derivado de e-mail, telefone, destino, resumo BANT e nome (`lib/odoo-submit-handler.ts`) — dado pseudonimizado, gravado sem valor associado — `código`. Proposta (`proposta:rec:<id>`): no modo página, primeiro nome do cliente, número de adultos, de crianças e de bebês (sem idades), roteiro, itens e valor total (em reais e, para cliente no exterior, também em dólar) obtidos da operadora ou, nas passagens aéreas, da cotação da consolidadora preparada pela skill `cotacao-aerea-anhanga` (#1905; sem RAV, Fee, DU nem preço por trecho), `leadId` do Odoo; no modo redirect, o link da operadora (`premium.infotravel.com.br`, com o token de acesso ao orçamento) e o `leadId`; marcador de vencimento (`proposta:exp:<id>`) só com a data de expiração. Aberturas (`proposta:abr:<id>`): só o instante UTC de cada abertura — `código`. Link de oferta do canal (`oferta:rec:<slug>`): texto da mensagem de WhatsApp, título opcional e data de encerramento, sem dado de pessoa. Cliques (`oferta:clk:<slug>`): só o instante UTC de cada clique humano — `código` |
| **Finalidade** | Prevenção de abuso (segurança); prevenção de registros duplicados no CRM (integridade); exibição e acompanhamento do link de proposta (atendimento comercial); medir a adesão dos links de oferta do canal, sem aviso no CRM |
| **Duração** | Piloto de conversões do Odoo, valor e instante originais por 72 horas, estado de entrega por ID de oportunidade, etapa e provedor por cinco anos ([RIPD §3.8](ripd-legitimo-interesse.md)). Piloto de consultoria desativado por padrão, com marcador por UID e provedor por sete dias e trava de 60 segundos. Rate limit: TTL igual à janela, no máximo 10 minutos. Convite de NPS: apagado quando a avaliação é enviada ou o convite é revogado; senão, no vencimento, 30 dias por padrão (`lib/nps-invite-store.ts`). Marca de uso único: até o vencimento do convite. Lock de idempotência: TTL de 15 segundos, apagado ao fim da submissão. Proposta: TTL igual à validade, no máximo 15 dias; marcador de vencimento: validade + 30 dias. Aberturas: 90 dias contados da primeira abertura (`EXPIRE NX`) — `código`. Oferta: até a data de encerramento mais 30 dias, ou 366 dias quando não há data, renovados a cada atualização. Cliques da oferta: 90 dias contados do primeiro clique (`EXPIRE NX`) — `código` |
| **País/região** | Banco global com primário em São Paulo (sa-east-1) — `indício técnico`. Um banco global replica para outras regiões: lista de réplicas — `a confirmar` no console |
| **Suboperadores** | AWS — `a confirmar` |
| **Mecanismo art. 33** | `não verificado`. Se todas as réplicas ficarem no Brasil, pode não haver transferência de armazenamento; ainda assim há um importador estrangeiro (Upstash, Inc.) com acesso |
| **Evidência** | — |

### 2.7 Functional Software, Inc. (Sentry) — monitoramento de erros

| Campo | Detalhe |
|---|---|
| **Importador** | Functional Software, Inc. (EUA) |
| **Serviços em uso** | Sentry no navegador (`lib/sentry-client.ts`) e nas Functions (`functions/_middleware.ts`), 10% de amostragem de transações, logs de console |
| **Dados** | Stack traces, URL (credenciais do convite NPS removidas por `scrubEventUrls` — desde a [#1666](https://github.com/anhanga-tech/AV-SITE/issues/1666) o token só aparece na URL da primeira requisição, que a borda responde com redirect; depois ele viaja no cookie `nps_invite_<ref>`, e cabeçalhos `Cookie`/`Set-Cookie` não são coletados, `SENTRY_DATA_COLLECTION.cookies: false` em `lib/error-tracking.ts`), user agent, logs estruturados. Os formulários de lead e quiz registram etapas, contagens e indicadores, sem destino, perfil, resumo, UTMs ou corpo do erro do provedor. O logger também mascara chaves conhecidas de dados pessoais e atribuição. O filtro de URLs do Sentry remove valores de UTMs e identificadores de clique das requisições, navegação e spans. A filtragem por chave não inspeciona o conteúdo de strings arbitrárias. **IP:** o SDK não liga `sendDefaultPii`, mas o Sentry infere o IP da requisição de ingestão a menos que a opção "Prevent Storing of IP Addresses" esteja ativa no projeto — `a confirmar`. Os logs de rate limit não carregam mais o IP em claro: o atributo é `subjectKey`, HMAC-SHA-256 truncado do IP (`lib/rate-limit.ts`), tanto no 429 rotineiro (formulários, `purchase-dispatch`, `api/generate.ts`, `api/markdown.ts`, OAuth) quanto na falha do Upstash — `código`. Fechado em [#1642](https://github.com/anhanga-tech/AV-SITE/issues/1642). O início do OAuth também usa `subjectKey`, com teste em `tests/auth-handlers.test.ts`. O logger mascara `clientIP` independentemente da capitalização (#1831). |
| **Finalidade** | Detecção e correção de falhas |
| **Duração** | Retenção do plano Sentry — `a confirmar`; definir na tabela de retenção (#1544) antes de publicar prazo na política |
| **País/região** | Região da organização (US ou DE) — `a confirmar` pelo host de ingestão do DSN (o DSN não está no repositório) |
| **Mecanismo art. 33** | `não verificado`. Arquivar o Sentry DPA |
| **Evidência** | — |

### 2.8 Cal.com, Inc. — agendamento

| Campo | Detalhe |
|---|---|
| **Importador** | Cal.com, Inc. (EUA) |
| **Serviços em uso** | Embed de agendamento na landing `/consultoria-de-viagem` e na página de links (`lib/cal-embed.ts`) |
| **Dados** | Nome, e-mail, notas e horário informados pelo titular no agendamento; IP/UA ao carregar o embed; **metadados de atribuição** gravados no booking e repassados nos webhooks: identificador pseudonimizado `anhanga_ga_cid` (sempre) e, quando existirem, UTMs e click IDs como `gclid` — `código` (`lib/cal-embed.ts`, `buildAttributionMetadataConfig`). No piloto opcional, o Cal.com recebe também o ID opaco do recibo de medição quando registrado e, no modal, o agente do navegador e a URL sem parâmetros. Ver [RIPD §3.7](ripd-legitimo-interesse.md) |
| **Finalidade** | Agendar a consultoria de viagem e atribuir o agendamento à campanha de origem |
| **Duração** | Retenção dos bookings e metadados na conta Cal.com — `a confirmar`; definir na tabela de retenção (#1544) |
| **País/região** | EUA — `política do fornecedor`; região da conta — `a confirmar` |
| **Mecanismo art. 33** | `não verificado`. Arquivar o Cal.com DPA |
| **Evidência** | — |

### 2.9 Conteúdo de terceiros carregado no navegador

Requisições feitas direto pelo navegador do visitante, fora do consentimento de cookies. Cada uma revela ao terceiro pelo menos o IP e o user agent — como ocorria com o Google Fonts, agora removido das landings (2.2, [#1641](https://github.com/anhanga-tech/AV-SITE/issues/1641)). Em rigor são destinatários independentes (controladores dos próprios logs de acesso), não operadores contratados; ficam na matriz porque a política precisa informá-los (art. 9º, V).

| Destinatário | Onde | Código | País — fonte | Alternativa |
|---|---|---|---|---|
| OpenStreetMap Foundation | Mapas das páginas de destinos e das landings Lollapalooza e Shows em São Paulo (tiles) | `components/destinations/useDestinationMap.ts`, `components/landings/lollapalooza/VenueMap.tsx` | Reino Unido — `política do fornecedor` | Carregar o mapa só após interação, ou servir tiles por proxy próprio |
| Iconify | 5 logos da barra de pesquisa com IA na página inicial | `components/AIResearchBar.tsx` | `a confirmar` | Versionar os SVGs no repositório |
| Spotify AB | Player de playlist na landing Lollapalooza | `components/landings/lollapalooza/LineupSection.tsx` | Suécia — `política do fornecedor` | Carregar o iframe só após clique (facade) |
| media.infotravel.com.br | Fotos de hotéis na página de proposta `/proposta/<id>` (URLs vindas da cotação da operadora; permitido no CSP `img-src`) | `lib/proposal-template.ts`, `lib/proposal-page.ts` | `a confirmar` — domínio da Infotravel (sistema de cotação da operadora) | Copiar as fotos para o R2 próprio ao criar a proposta |
| media.staticontent.com | Fotos de hotéis na página de proposta, como acima | `lib/proposal-template.ts`, `lib/proposal-page.ts` | `a confirmar` — responsável pelo domínio não identificado | Idem |
| unpkg (Cloudflare) | Bundle do Decap CMS em `/admin/` — rota **publicamente acessível**: qualquer visitante ou robô que a abra baixa o script antes de qualquer autenticação, então não é fluxo só de colaborador. O `X-Robots-Tag: noindex` de `public/_headers` desestimula indexação, não é controle de acesso | `public/admin/index.html` | `a confirmar` | Versionar o bundle do CMS no repositório (elimina a requisição), ou colocar a rota atrás de autenticação na borda |

Campos de transferência dos destinatários da tabela acima, no formato das entradas de operador — preenchidos na medida do que dá para afirmar:

| Campo | Detalhe |
|---|---|
| **Dados** | IP e user agent do visitante, mais o `Referer` da página e a URL do recurso pedido (que revela qual página/destino ele está vendo) — `indício técnico`. Exceção: as páginas de proposta respondem com `Referrer-Policy: no-referrer` (`lib/proposal-page.ts`), então os dois domínios de fotos de hotéis recebem só IP, user agent e a URL da foto, sem o endereço da proposta — `código` |
| **Finalidade** | Exibir o mapa, os ícones, o player e as fotos de hotéis da proposta |
| **Duração** | Retenção dos logs de acesso de cada destinatário — `a confirmar` nas políticas públicas; não temos controle nem acesso a esses registros |
| **Suboperadores** | `a confirmar` — CDNs próprias de cada um |
| **Mecanismo art. 33** | `não verificado`. Como são controladores independentes (não operadores contratados), não há DPA a arquivar: a hipótese aplicável é o art. 33, IX (transferência necessária à execução de política pública) — inaplicável — ou o consentimento/legítimo interesse do art. 7º combinado com a informação ao titular do art. 9º, V, que é o que a seção 6.1 da política faz. A via que elimina a questão é a mitigação da última coluna |
| **Evidência** | — |

### 2.10 WhatsApp (Meta Platforms) — handoff do chatbot e CTAs

| Campo | Detalhe |
|---|---|
| **Importador** | WhatsApp Ireland Ltd. / Meta Platforms, Inc. (EUA) |
| **Serviços em uso** | Links `wa.me` nos CTAs de WhatsApp e no handoff do chatbot (`utils/whatsapp.ts`, `hooks/useLeadCapture.ts`, `components/ChatLeadForm.tsx`) |
| **Dados** | A Meta recebe IP, dados do navegador e o texto pré-preenchido ao abrir o link. No chatbot, o link de orçamento identifica o canal. Após o envio do formulário, o chatbot acrescenta um protocolo pseudônimo à mensagem. O atendente pode buscar na descrição da oportunidade do Odoo o sufixo aleatório de `idempotency_key` (12 caracteres do UUID ou 6 no modo de compatibilidade). O protocolo não autentica o cliente. E-mail e roteiro permanecem fora da URL. O gerador compartilhado não anexa identificadores de campanha. Outros formulários podem incluir primeiro nome, duração da viagem ou idades das crianças na mensagem (`hooks/useContactForm.ts`). A landing Shows em São Paulo inclui o show escolhido ou digitado e, se informada, a cidade de origem (`lib/shows.ts`). |
| **Finalidade** | Continuidade do atendimento humano |
| **Duração** | Retenção da conta WhatsApp Business da agência e da Meta — `a confirmar`; definir na tabela de retenção (#1544) |
| **País/região** | Irlanda / EUA e infraestrutura global — `política do fornecedor` |
| **Suboperadores** | `a confirmar` |
| **Mecanismo art. 33** | `não verificado`. Arquivar os termos do WhatsApp Business |
| **Evidência** | — |

> **Revisão de 12/12/2026 (#1661)** — O chatbot usa uma saudação fixa e um protocolo curto após o cadastro. Avaliar separadamente a necessidade de incluir dados da viagem nos demais formulários de contato.

### 2.11 GitHub, Inc. — repositório, OAuth do CMS e publicação dos depoimentos

| Campo | Detalhe |
|---|---|
| **Importador** | GitHub, Inc. (EUA), subsidiária da Microsoft |
| **Serviços em uso** | Hospedagem do repositório e CI; OAuth do Decap CMS (`api/auth.ts`); execução do workflow agendado `refresh-reviews.yml`, que busca os reviews do Google e grava o resultado no R2 (2.1) |
| **Dados** | Dados de colaboradores (contas dos editores no OAuth). **Depoimentos do Google:** desde a #1664 passam pelo runner do workflow só em memória, sem commit nem artefato, e o log da execução não registra nome, texto nem identificador dos autores coletados — `código`. O **histórico do repositório, que é público**, conserva as versões antigas de `data/googleReviews.json` (nome do autor, identificador do review, nota, data e texto). São dados que o próprio titular publicou no Google Maps, mas a cópia versionada é tratamento nosso |
| **Finalidade** | Desenvolvimento e operação do site; coleta dos depoimentos exibidos na página inicial |
| **Duração** | Novas coletas: nenhuma cópia no GitHub. Depoimentos commitados antes da #1664: indefinida, no histórico do Git — `código` |
| **País/região** | EUA / infraestrutura global — `política do fornecedor` |
| **Suboperadores** | `a confirmar` |
| **Mecanismo art. 33** | `não verificado`. Arquivar o GitHub DPA (Data Protection Agreement dos termos corporativos) |
| **Evidência** | — |

> **Achado resolvido para novas coletas (#1664):** os depoimentos passaram do repositório para o R2 (2.1). O histórico do Git anterior à mudança continua público com o nome e o texto dos depoimentos já commitados. Ele **não foi reescrito**: a reescrita exigiria force-push na `main`, quebraria as PRs abertas e não alcançaria clones, forks nem o cache do GitHub. A limitação está declarada em `/exclusao-de-dados`, e um pedido que dependa desse histórico é escalado ao Encarregado.

### 2.12 Outscraper — coleta dos depoimentos do Google

| Campo | Detalhe |
|---|---|
| **Importador** | Outscraper — `a confirmar` a razão social e a sede |
| **Serviços em uso** | API `api.app.outscraper.com/maps/reviews-v3`, chamada pelo workflow agendado `refresh-reviews.yml` (`scripts/fetch-google-reviews.ts`) para coletar os reviews do perfil da agência no Google Maps |
| **Dados** | Retorna nome do autor, identificador estável do review, nota, data, texto livre do depoimento e URL da foto de perfil — `código`. É o fornecedor que **coleta** os dados que depois são gravados no R2 (ver 2.1) |
| **Finalidade** | Obter os depoimentos exibidos na página inicial |
| **Duração** | Retenção dos resultados do job na conta Outscraper — `a confirmar` |
| **País/região** | `a confirmar` |
| **Suboperadores** | `a confirmar` |
| **Mecanismo art. 33** | `não verificado`. Arquivar os termos/DPA da Outscraper |
| **Evidência** | — |

### 2.13 Fora do escopo desta matriz (sem fluxo de dados pelo site)

| Fornecedor | Motivo |
|---|---|
| ONER Travel | Citado na política (seção 6.1), mas sem integração no código do site. Se houver transferência internacional no fluxo operacional (fora do site), registrar no ROPA (#1547) |
| GitHub OAuth do Decap CMS | O login de `/admin` autentica por OAuth no GitHub (`api/auth.ts`) — dados de conta de colaboradores, não de clientes nem de visitantes. Registrar no ROPA (#1547). O GitHub como destinatário de dados de clientes está na 2.11; o carregamento do bundle do CMS, na 2.9 |

### 2.14 Anysphere, Inc. — assistente comercial (Cursor / Grok Bot), encerrado

| Campo | Detalhe |
|---|---|
| **Importador** | Anysphere, Inc. (EUA), que opera o Cursor e o Grok Bot. Desde agosto de 2026 é subsidiária da SpaceX — `indício técnico` (Wikipedia, lida em 28/12/2026). A documentação do Grok Bot passou para docs.grok.com |
| **Serviços em uso** | Nenhum nas propostas desde a decisão de 28/12/2026 ([#2034](https://github.com/anhanga-tech/AV-SITE/issues/2034)): a equipe cria os links no formulário interno `/interno/propostas` (`lib/proposal-form-page.ts`). Antes, a Clara, um agente do Grok Bot, criava os links em `POST /api/create-proposal`. Até a decisão de 28/12/2026 ([#2034](https://github.com/anhanga-tech/AV-SITE/issues/2034)), também recebia um aviso a cada abertura relevante e lia o lead no Odoo para preparar o rascunho de retorno. O aviso saiu do código e deu lugar a uma tarefa no próprio Odoo (`lib/proposal-followup-activity.ts`) |
| **Dados** | **Encerrados pela segunda decisão de 28/12/2026:** na criação da proposta, número do lead, primeiro nome do cliente e cotação ou link da operadora — `código` (`api/create-proposal.ts`). **Encerrados pela primeira:** aviso de abertura e leitura do lead no Odoo. O que foi enviado antes permanece na plataforma até ser apagado |
| **Finalidade** | Criar o link da proposta pedida pelo cliente |
| **Duração** | Conversas, memória, agentes e rotinas ficam guardados; prazo não encontrado na documentação pública — `a confirmar` (#2035) |
| **País/região** | EUA: conversas, memória e rotinas ficam em servidores nos EUA — `doc pública` (docs.grok.com/grok-bot/security, 28/12/2026). Onde os provedores de modelo processam — `a confirmar` |
| **Suboperadores** | Cada pedido vai a um modelo da xAI ou de outro provedor da lista de suboperadores da Anysphere; a lista de modelos permitidos do time não se aplica ao Grok Bot — `doc pública` (cursor.com/docs/grok-bot/security). Privacy Mode ligado na conta (Felipe, 23/10/2026): nem a Anysphere nem os provedores de modelo, xAI incluída, treinam com os dados. O Grok Bot exige armazenamento de dados e não roda no Privacy Mode legado |
| **Mecanismo art. 33** | `não verificado`. A conta é de plano individual (Felipe, 23/10/2026), ao qual o DPA não se aplica. **Achado de 28/12/2026:** mudar de plano não basta. Os DPAs públicos do Cursor (cursor.com/terms/dpa, cópia de 27/10/2026) e da SpaceXSI (spacexsi.com/legal/data-processing-addendum, vigente desde 22/09/2026) trazem cláusulas da União Europeia e do Reino Unido (o segundo, também da Suíça), não as brasileiras, que a Resolução CD/ANPD 19/2024 exige na íntegra e sem alteração (art. 16). **Decisão do Encarregado (28/12/2026):** suspender a leitura do Odoo pelo assistente e o aviso de abertura e, no mesmo dia, encerrar a criação de propostas por ele. `PROPOSAL_API_SECRET`, que dava ao assistente o acesso à criação de propostas, trocado em 28/12/2026 (Felipe). **Pendente:** apagar o que restou na plataforma (#2035) |
| **Evidência** | — |

### 2.15 OpenAI — assistentes internos (OpenBot), leitura do Odoo suspensa

| Campo | Detalhe |
|---|---|
| **Importador** | OpenAI OpCo, LLC (EUA) — `política do fornecedor` (termos públicos). Os assistentes Otto e Lis rodam no OpenBot, em servidor da agência na Oracle Cloud, no Brasil (informado pelo Felipe em 28/12/2026); a região não foi conferida no console — `a confirmar` |
| **Serviços em uso** | Modelo de linguagem por conta pessoal do ChatGPT (Felipe, 28/12/2026). O servidor fica no Brasil (informado, não conferido), mas cada pedido, com o que o assistente leu, vai à OpenAI |
| **Dados** | O que os assistentes liam no Odoo para consultar atendimentos e preparar respostas, de outubro a 28/12/2026 (Felipe, 28/12/2026); campos — `a confirmar`. No link de proposta, número do lead, primeiro nome e cotação, quando o Otto criava o link — `código` (`api/create-proposal.ts`) |
| **Finalidade** | Apoio interno ao atendimento comercial |
| **Duração** | Conversas no servidor da agência e na conta do ChatGPT até serem apagadas; retenção pela OpenAI — `a confirmar` |
| **País/região** | EUA — `política do fornecedor`. O Brasil não está entre as regiões de dados da API (developers.openai.com, cópia de 19/12/2026) |
| **Suboperadores** | Lista pública da OpenAI (openai.com/policies/sub-processor-list), não conferida — `a confirmar`. Oracle, como hospedagem do servidor |
| **Mecanismo art. 33** | `não verificado`. A conta pessoal não tem DPA e o conteúdo pode ser usado para treinar modelos, salvo opt-out. **Mudar de conta não basta:** nas contas empresariais e na API não há treino por padrão e há DPA, mas o DPA público (vigente desde 01/01/2026) não cita o Brasil nem as cláusulas da Resolução CD/ANPD 19/2024. **Decisão do Encarregado (28/12/2026):** suspender o acesso dos dois assistentes ao Odoo; eles seguem só em tarefas sem dados de clientes. Credencial do Odoo usada por eles revogada em 28/12/2026; no teste feito em seguida, nenhum dos dois conseguiu mais ler o Odoo (Felipe). Conversas com dados de clientes apagadas no OpenBot e no ChatGPT em 28/12/2026 (Felipe). **Pendente:** prazo da OpenAI para eliminar em definitivo o que foi apagado — `a confirmar` |
| **Evidência** | — |

### 2.16 Anthropic, PBC — assistente interno (Claude), leitura do Odoo em avaliação

| Campo | Detalhe |
|---|---|
| **Importador** | Anthropic, PBC (EUA), que contrata com clientes fora da Europa — `política do fornecedor` (termos comerciais e política de privacidade, lidos em 30/12/2026) |
| **Serviços em uso** | Claude, com um conector que consulta o Odoo. Conta de plano individual, Claude Pro (Felipe, 30/12/2026) |
| **Dados** | O que o assistente consulta no CRM durante uma tarefa da equipe, como nome, contato e dados da viagem. Início do uso e campos — `a confirmar`. Outros conectores da conta, como e-mail e arquivos, também podem alcançar dados de clientes — `a confirmar` |
| **Finalidade** | Apoio interno ao atendimento e à manutenção dos sistemas da agência |
| **Duração** | Conversas até serem apagadas; depois, até 30 dias, com exceções mais longas por segurança, feedback e melhoria de modelos — `política do fornecedor` |
| **País/região** | EUA — `política do fornecedor`. Local do servidor do conector — `a confirmar` |
| **Suboperadores** | Lista pública da Anthropic, não conferida, e quem hospeda o conector — `a confirmar` |
| **Mecanismo art. 33** | `não verificado`. O plano Pro segue os termos de consumidor: não há DPA, a Anthropic se declara controladora e pode treinar modelos com as conversas, salvo opt-out (configuração da conta — `a confirmar`). **Mudar de conta não basta:** os planos comerciais incluem DPA e vedam o treinamento, mas os contratos públicos não trazem as cláusulas da Resolução CD/ANPD 19/2024 (art. 16); o DPA (vigente desde 24/02/2025) só cobre União Europeia, Reino Unido e Suíça. **Decisão do Encarregado (30/12/2026):** manter o acesso até a consulta a um advogado. **Pendente:** parecer jurídico, opção de treinamento da conta e, se for o caso, pedido das cláusulas da ANPD à Anthropic |
| **Evidência** | — |

## 3. Fornecedores aposentados

Registrados porque houve transferência no passado e podem aparecer em pedidos de titulares (art. 18, VII).

| Fornecedor | Uso anterior | Encerramento | Pendência |
|---|---|---|---|
| Stape (sGTM gerenciado) | Server-side tagging | Container desativado pela Stape em 31/08/2026; migração para Zaraz (RIPD v1.9) | Confirmar exclusão dos dados/logs e encerrar a conta |
| Google Tag Manager (client-side) | Tags no navegador | Removido na migração para o Zaraz | — |
| Mautic | Automação de marketing | Não é mais carregado pelo `index.html` (restou só comentário) | Confirmar onde a instância estava hospedada e o destino da base |
| Salesforce, HubSpot | CRM | Aposentados no cut-over para o Odoo (jun/2026) | Confirmar exclusão/exportação das bases |
| n8n | Intake de formulários | Só resta o webhook de entrada `purchase-dispatch` | Confirmar onde a instância n8n roda (se for serviço de nuvem estrangeiro, entra na matriz) |

## 4. Evidências contratuais

Local: repositório documental com acesso controlado **fora deste repositório público** (definir: pasta restrita no Drive corporativo ou equivalente). Estrutura sugerida por fornecedor:

```
LGPD/Operadores/<fornecedor>/
  DPA-<versão ou data>.pdf          # termo aceito/assinado
  subprocessadores-<data>.pdf       # lista vigente na data da coleta
  regiao-<data>.png                 # print do console mostrando região
  clausulas-anpd-<data>.pdf         # cláusulas-padrão da Res. 19/2024, se aplicável
```

Na coluna **Evidência** de cada fornecedor, registrar o caminho e a versão/data (ex.: `Drive: LGPD/Operadores/Odoo/DPA-2026-09`).

## 5. Pendências — mapa para os critérios de aceite da #1542

O que depende de acesso a painéis, contas e contratos — e portanto não sai da leitura do código — está consolidado em **[#1667](https://github.com/anhanga-tech/AV-SITE/issues/1667)**: os 30 campos `a confirmar` da seção 2, o arquivamento dos DPAs e a revisão do Encarregado fornecedor por fornecedor.

| Critério de aceite | Estado nesta versão | O que falta |
|---|---|---|
| Matriz preenchida e revisada fornecedor por fornecedor | Inventário técnico preenchido (seção 2) | Revisão fornecedor por fornecedor pelo DPO — [#1667](https://github.com/anhanga-tech/AV-SITE/issues/1667) |
| Evidências contratuais armazenadas com acesso controlado e referenciadas | Estrutura definida (seção 4) | Baixar/arquivar os DPAs e preencher a coluna **Evidência** — [#1667](https://github.com/anhanga-tech/AV-SITE/issues/1667) |
| Países, regiões, suboperadores e mecanismo legal confirmados | Só indícios técnicos e políticas públicas. Também pendente: confirmar se o loop Odoo → Meta/GA4 (`/api/purchase-dispatch`) está ativo — se estiver, declarar na política (2.4) | Odoo: região do banco. Upstash: primário + réplicas. Sentry: região da organização e opção de IP. Cloudflare: cobertura do DPA sobre Zaraz/AI Gateway/R2 e local do armazenamento do Traks. Gemini: nível da conta (gratuito × pago). Listas de suboperadores de todos — [#1667](https://github.com/anhanga-tech/AV-SITE/issues/1667) |
| Revisão do encarregado/assessoria jurídica registrada | — | Registrar data, responsável e parecer nesta tabela de metadados (campo **Status**) — [#1667](https://github.com/anhanga-tech/AV-SITE/issues/1667) |
| Legítimo interesse da seção 5.8 avaliado e registrado | **Concluído em 13/12/2026**. Base definida pelo Encarregado em 14/09/2026. Teste e oposição na [atividade 7 do RIPD](ripd-legitimo-interesse.md#8-atividade-7--segurança-dos-formulários-e-estabilidade-do-site) (#1665) | Acompanhar as evidências do Sentry (§2.7) |
| Minimização das transferências identificadas | Google Fonts removido das landings ([#1641](https://github.com/anhanga-tech/AV-SITE/issues/1641)). IP em claro no Upstash e nos logs de rate limit pseudonimizado ([#1642](https://github.com/anhanga-tech/AV-SITE/issues/1642)). Mensagem fixa no chatbot (#1661) e remoção de campos livres dos logs de formulários (#1662) | Verificar outros formulários de contato que incluem dados da viagem no WhatsApp |
| Oposição ao tratamento analítico efetivamente aplicável | O titular desliga a medição com "Recusar" no aviso ou em "Gerenciar cookies". O cookie `anhanga_analytics_optout` impede o Traks de carregar e aciona o gatilho que bloqueia o GA4 no Zaraz ([#1663](https://github.com/anhanga-tech/AV-SITE/issues/1663), `docs/ops/analytics-opt-out.md`) | A recusa vale por navegador. O Web Analytics e a estatística do próprio Zaraz (com cookie de 365 dias) não são desligados por ela: a oposição segue por e-mail. Manter e declarar a do Zaraz foi decisão da controladora em 26/12/2026; o RIPD ainda não a avalia |
| Exclusão dos depoimentos publicados pelo workflow | Novas coletas ficam no R2, com rotina de exclusão ([#1664](https://github.com/anhanga-tech/AV-SITE/issues/1664)), e são copiadas para o HTML e o JavaScript de cada deploy do Cloudflare Pages | A exclusão no R2 não altera deploys já publicados: o site só muda com um novo build bem-sucedido, e deployments antigos e prévias precisam ser apagados à parte (roteiro em `direitos-dos-titulares.md`). Depoimentos commitados antes da mudança permanecem no histórico público do Git (2.11); limitação declarada em `/exclusao-de-dados` |
| Política pública consistente com as evidências | Afirmações não comprovadas removidas da seção 10; operadores faltantes incluídos na seção 6.1; finalidade de segurança/estabilidade declarada na seção 5.8 com base no legítimo interesse (Art. 7º, IX), decisão do Encarregado em 14/09/2026 — avaliação registrada na seção 8 do RIPD; página `/exclusao-dados` atualizada de Salesforce/GTM para Odoo/Zaraz | Reescrever a seção 10 citando o mecanismo concreto quando as evidências chegarem |

## 6. Histórico

| Versão | Data | Alteração |
|---|---|---|
| 0.30 | 30/12/2026 | Anthropic (Claude) inventariada como assistente interno com leitura do Odoo (2.16); sem mecanismo do art. 33 verificado; acesso mantido até consulta a advogado, por decisão do Encarregado |
| 0.29 | 28/12/2026 | Assistentes internos Otto e Lis (OpenBot, modelo da OpenAI) inventariados (2.15); leitura do Odoo suspensa por decisão do Encarregado. Troca do `PROPOSAL_API_SECRET` registrada (2.14) |
| 0.28 | 28/12/2026 | Assistente comercial (2.14): criação de propostas encerrada por decisão do Encarregado; formulário interno no lugar ([#2034](https://github.com/anhanga-tech/AV-SITE/issues/2034)) |
| 0.27 | 28/12/2026 | Assistente comercial (2.14): leitura do Odoo e aviso de abertura suspensos por decisão do Encarregado; aviso trocado por tarefa no Odoo; DPAs públicos sem cláusulas da ANPD; criação de propostas segue sem mecanismo ([#2034](https://github.com/anhanga-tech/AV-SITE/issues/2034)) |
| 0.26 | 26/12/2026 | Estatística do próprio Zaraz e cookie `cfz_zaraz-analytics` declarados (2.1 e seção 5) |
| 0.25 | 26/12/2026 | Oposição à medição de audiência por "Recusar" no aviso e pelo painel de cookies, com efeito no Traks e no GA4 (seção 5, [#1663](https://github.com/anhanga-tech/AV-SITE/issues/1663)) |
| 0.24 | 25/12/2026 | Link do convite NPS passa a ser opaco (2.2) e o convite passa a ficar no Upstash com o primeiro nome e o id do contato no Odoo, sem e-mail (2.6) ([#1814](https://github.com/anhanga-tech/AV-SITE/issues/1814)) |
| 0.23 | 25/12/2026 | Depoimentos do Google saem do repositório e passam ao R2, com exclusão da foto pela lista de bloqueio (2.1, 2.11, 2.12, [#1664](https://github.com/anhanga-tech/AV-SITE/issues/1664)) |
| 0.22 | 13/12/2026 | Teste da seção 5.8 registrado (#1665) e fluxo opcional da consultoria (#1297) |
| 0.21 | 12/12/2026 | Revisão dos logs e URLs do Sentry, do início do OAuth e dos links de WhatsApp do chatbot (2.7 e 2.10, #1661, #1662, #1831 e #1860) |
| 0.20 | 09/11/2026 | Upstash (2.6): link de oferta do canal (`oferta:rec` com a mensagem guardada, sem dado de pessoa; `oferta:clk` só com o instante do clique, 90 dias, sem IP e sem aviso no CRM) |
| 0.19 | 24/10/2026 | Upstash (2.6): conteúdo da proposta aérea (#1905): bebês sem idades, total em dólar para cliente no exterior, origem na cotação da consolidadora; comissão e preço por trecho nunca gravados |
| 0.18 | 23/10/2026 | Assistente comercial (2.14): Clara roda no Grok Bot; EUA e suboperadores (xAI e outros provedores de modelo) confirmados em documentação pública; Privacy Mode ligado; plano individual sem DPA registrado como achado |
| 0.17 | 23/10/2026 | Link de proposta: aberturas reduzidas ao instante, sem país, cidade, aparelho, hash do IP nem sal diário (2.6); lista de campos do Odoo para o assistente decidida, configuração pendente (2.14) |
| 0.16 | 22/10/2026 | Link de proposta (#1894, #1925): notas no Odoo (2.5), proposta (página ou link da operadora no redirect) e aberturas no Upstash (2.6), fotos de hotéis carregadas de domínios externos — um da Infotravel, outro com responsável a identificar (2.9) e Anysphere, Inc. (Cursor) como operador do assistente comercial (2.14) |
| 0.15 | 13/10/2026 | Traks (2.3): UTM e click IDs saem da URL antes do coletor quando não há consentimento de medição registrado (issues #1543 e #1545). O script analítico segue carregando por legítimo interesse |
| 0.14 | 12/10/2026 | IP do rate limit pseudonimizado com HMAC antes do Upstash e dos logs enviados ao Sentry (2.6, 2.7, [#1642](https://github.com/anhanga-tech/AV-SITE/issues/1642)); removida a oportunidade de minimização da 2.6. O log de sucesso do OAuth permanece com IP em claro — [#1831](https://github.com/anhanga-tech/AV-SITE/issues/1831) |
| 0.13 | 11/10/2026 | Fontes das landings auto-hospedadas (#1641), links sem uso removidos de Beto Carrero; Google Fonts sai dos serviços ativos (2.2) e da política (6.1) |
| 0.12 | 08/10/2026 | PII na query string de `/quiz` corrigida: e-mail e nome saem da URL por redirect na borda e passam ao cookie `quiz_prefill` antes do Pageview do Zaraz (2.2) |
| 0.11 | 06/10/2026 | Achado P1 do convite NPS corrigido ([#1666](https://github.com/anhanga-tech/AV-SITE/issues/1666)): token sai da URL por redirect na borda e passa a cookie `HttpOnly` (2.2, 2.7); PII na query string de `/quiz` registrada como achado pendente (2.2) |
| 0.10 | 14/09/2026 | Sétima rodada de review da PR #1640: IP em claro no Sentry ampliado para todos os endpoints com rate limit, não só os formulários (2.7); `unpkg` movido para os destinatários carregados no navegador (2.9), porque `/admin/` é rota pública; página de exclusão deixa de prometer exclusão automática da foto do depoimento; teste de consistência passa a derivar os operadores da própria matriz |
| 0.9 | 14/09/2026 | Pendências que dependem de confirmação externa consolidadas na [#1667](https://github.com/anhanga-tech/AV-SITE/issues/1667) (30 campos `a confirmar`, DPAs e revisão do Encarregado), encerrando o escopo desta PR no levantamento técnico |
| 0.8 | 14/09/2026 | Sexta rodada de review da PR #1640: Google Ads reclassificado como previsto, não ativo pelo Zaraz (2.2); preferências de viagem enviadas ao GA4 inventariadas (2.2); campo `Duração` criado para o Traks (2.3); campos de transferência dos destinatários independentes preenchidos (2.9); escopo da exclusão do Decap CMS explicitado (2.13) |
| 0.7 | 14/09/2026 | Quinta rodada de review da PR #1640: fotos de perfil dos depoimentos no R2 inventariadas (2.1) e incluídas no achado de exclusão (2.11); achado P1 da credencial do convite NPS na query string enviada ao GA4 ([#1666](https://github.com/anhanga-tech/AV-SITE/issues/1666)); Meta e TikTok e a foto do depoimento incluídos na página de exclusão; atividade 5.9 (publicação de depoimentos) criada na política |
| 0.6 | 14/09/2026 | Pendências dos achados convertidas em issues rastreáveis: #1661 (handoff de WhatsApp), #1662 (texto livre nos logs do Sentry), #1663 (opt-out do tratamento analítico), #1664 (depoimentos no histórico do Git) e #1665 (RIPD da seção 5.8) |
| 0.5 | 14/09/2026 | Quarta rodada de review da PR #1640: Outscraper inventariada como coletora dos depoimentos (2.12); IP em claro no Sentry reclassificado como caminho rotineiro de rate limit, não exceção de falha do Upstash (2.7); Google Fonts e depoimentos declarados na política; Bélgica incluída nos destinos da 10.1; pendência do RIPD para a base legal da 5.8 |
| 0.4 | 14/09/2026 | Terceira rodada de review da PR #1640: WhatsApp sai de "fora do escopo" e ganha inventário próprio (2.10) pelos campos do titular na URL do handoff; os dois identificadores de cliente do GA4 separados (2.2); lock de idempotência do Odoo registrado no Upstash (2.6); mascaramento do logger qualificado como filtro por nome de campo (2.7); beacon do Cloudflare Web Analytics inventariado (2.1); publicação automática dos reviews do Google pelo GitHub inventariada (2.11) |
| 0.3 | 11/09/2026 | Segunda rodada de review: Traks declarado na política, registro de convite NPS no Upstash, empresa/cargo/indicação no Odoo, Cal.com na página de exclusão, CMS fora do escopo |
| 0.2 | 11/09/2026 | Achados do review da PR #1640: conteúdo de terceiros no navegador (2.9), dados do loop Odoo → Meta/GA4, respostas livres do NPS no Odoo, metadados de atribuição no Cal.com, IP em claro nos logs enviados ao Sentry |
| 0.1 | 11/09/2026 | Levantamento inicial a partir do código e de verificações técnicas (DNS/IP). Os arquivos citados pela issue (`docs/privacy/transferencias-internacionais.md`, `docs/audits/lgpd-site-2026-08-28.md`) não existem no repositório — este documento substitui o "modelo inicial" |
