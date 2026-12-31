# AI Gateway Operations

Data da ultima verificacao: 2026-05-23

## Escopo

O endpoint `/api/generate` usa Gemini via Cloudflare AI Gateway quando `AI_GATEWAY_ENABLED=true`.
O Gateway esperado em producao e `av-site`, configurado em `wrangler.toml` por:

- `AI_GATEWAY_ENABLED = "true"`
- `CLOUDFLARE_AI_GATEWAY_ID = "av-site"`
- `AI_GATEWAY_BYOK_ALIAS = "chatbot"` (alias da chave do Gemini em Provider Keys; em `[vars]` e em
  `[env.production.vars]`; o default `default` so vale se a variavel for removida)
- `GEMINI_MODEL = "gemini-3.5-flash-lite"`

A chave do Gemini precisa estar cadastrada no gateway `av-site` com o alias `chatbot` (ou o alias no
`wrangler.toml` precisa ser mudado para o cadastrado).

A chave do Gemini fica guardada no proprio AI Gateway (Provider Keys / BYOK). Com o Gateway ligado,
a requisicao sai sem o header `x-goog-api-key` (nem vazio) e sem `key=` na query, apenas com
`cf-aig-authorization` e `cf-aig-byok-alias`, e o Gateway injeta a chave guardada (a Cloudflare so usa
a chave guardada quando o header de autorizacao do provedor esta ausente; um valor presente, mesmo
vazio, e repassado ao Google). O SDK `@google/genai` recoloca o `apiKey` nesse header quando ele falta,
entao `createGatewayFetch` (`lib/ai/gemini-config.ts`, passado em `httpOptions.fetch`) o remove so nas
chamadas do cliente do Gemini, sem alterar `globalThis.fetch`.
`GEMINI_API_KEY` nao e exigida nem enviada nesse modo; se estiver definida, e ignorada e o servidor
registra um aviso apenas com o nome da variavel. Remova-a do ambiente.

Os segredos `CLOUDFLARE_ACCOUNT_ID` e `CLOUDFLARE_AI_GATEWAY_TOKEN` (obrigatorios no modo Gateway)
devem continuar fora do repositorio e so existem no servidor (Pages Functions), nunca com prefixo `VITE_`.

## Contrato de privacidade e cache

Chamadas de chat personalizadas nao devem ser cacheadas por padrao. O historico pode conter
preferencias de viagem, dados de contato ou outros detalhes do usuario, entao o cliente do Gemini
envia:

- `cf-aig-metadata` com apenas chaves operacionais nao sensiveis:
  `endpoint=api-generate`, `feature=travel-chat`, `model`, `environment`, `requestType=chat`.
- `cf-aig-collect-log-payload: false` para manter metricas e metadata sem persistir prompt e resposta brutos.
- `cf-aig-skip-cache: true` para ignorar cache mesmo se uma configuracao global do Gateway for ligada depois.

Cache do AI Gateway so deve ser considerado para chamadas deterministicas, sem dados do usuario,
com chave explicita e TTL curto. Hoje nao ha esse caso no fluxo de `/api/generate`.

## Como conferir em producao

### Dashboard

1. Acesse Cloudflare Dashboard.
2. Selecione a conta `Anhanga Viagens`.
3. Abra `AI > AI Gateway`.
4. Selecione o Gateway `av-site`.
5. Em `Analytics`, confira requests, tokens, errors, cost e cached responses.
6. Em `Logs`, filtre ou procure metadata com `endpoint=api-generate`.
7. Em `Cached Responses`, confirme que o chat nao esta servindo respostas em cache.

Para esse endpoint, o estado esperado e:

- requests recentes em `api-generate` quando houver trafego real de chat;
- `cached responses` igual a zero para `/api/generate`;
- logs com metadata operacional, mas sem payload bruto de prompt/resposta;
- erros 429/5xx acompanhados por volume, modelo e status, nao por PII.

### API

Use um token com permissao `AI Gateway - Read`. O OAuth local do Wrangler pode conseguir listar
Pages, mas nao necessariamente autentica essas rotas da API.

```bash
export CLOUDFLARE_ACCOUNT_ID="..."
export CLOUDFLARE_API_TOKEN="..."
export CLOUDFLARE_AI_GATEWAY_ID="av-site"

curl -sS \
  "https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/ai-gateway/gateways/$CLOUDFLARE_AI_GATEWAY_ID/logs?per_page=10&direction=desc" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  | jq '.result[] | {
      created_at,
      cached,
      model,
      path,
      provider,
      success,
      status_code,
      tokens_in,
      tokens_out,
      cost,
      metadata
    }'
```

Nao use os endpoints `/logs/{id}/request` ou `/logs/{id}/response` para rotina operacional.
Eles existem para inspecao pontual, mas podem expor payload se a configuracao do Gateway permitir.

## Limites, retries e fallback

O aplicativo ja mantem rate limit proprio em `/api/generate`: `10` requests por minuto por IP,
com prefixo `ratelimit:generate`. Esse limite deve continuar ativo mesmo com AI Gateway.

Cada chamada ao modelo tambem tem tamanho limitado em `api/generate.ts`: resposta de ate `2048` tokens
(`MAX_OUTPUT_TOKENS`) e historico de ate `24.000` caracteres (`MAX_MODEL_HISTORY_CHARS`, em
`lib/ai/utils.ts`). Acima disso, as mensagens mais antigas saem do envio. Esses limites reduzem o custo por
mensagem, mas nao sao um teto de gasto.

Configuracao recomendada no Gateway:

- Rate limiting: iniciar com um limite agregado conservador para o Gateway `av-site` e ajustar com base
  em analytics reais. Use o dashboard em `AI > AI Gateway > av-site > Settings > Rate-limiting`.
- Retries: habilitar apenas para erros transitorios com no maximo 2 tentativas, delay curto e backoff
  exponencial. Nao usar retry para 4xx de autenticacao, validacao, rate limit ou modelo indisponivel.
- Fallback de modelo: manter como follow-up separado. Trocar modelo pode alterar tom, handoff e tool calling,
  entao precisa de validacao funcional do fluxo de atendimento antes de ligar em producao.

## Resultado da verificacao de 2026-05-23

- `pnpm exec wrangler whoami` confirmou login na conta `Anhanga Viagens`.
- `pnpm exec wrangler pages project list` confirmou o projeto Pages `av-site` com
  `av-site-8ex.pages.dev` e `www.anhanga.tur.br`.
- A CLI Wrangler 4.91.0 nao expoe comandos especificos de AI Gateway.
- Consulta direta a
  `/accounts/{account_id}/ai-gateway/gateways/av-site` e `/logs` usando o OAuth local do Wrangler
  retornou `403 Authentication error`.

Conclusao: a presenca de trafego em `api-generate` ainda precisa ser confirmada no dashboard ou via token
API com `AI Gateway - Read`. A ausencia de confirmacao via repo local nao prova ausencia de trafego;
prova apenas que a credencial local nao serve para essa API.

## Validacao local

```bash
pnpm exec tsx --test tests/ai-gateway-config.test.ts
pnpm test:regression
```

## Referencias

- Cloudflare AI Gateway Analytics: https://developers.cloudflare.com/ai-gateway/observability/analytics/
- Cloudflare AI Gateway Logging: https://developers.cloudflare.com/ai-gateway/observability/logging/
- Cloudflare AI Gateway Caching: https://developers.cloudflare.com/ai-gateway/features/caching/
- Cloudflare AI Gateway Rate Limiting: https://developers.cloudflare.com/ai-gateway/features/rate-limiting/
- Cloudflare AI Gateway Request Handling: https://developers.cloudflare.com/ai-gateway/configuration/request-handling/
