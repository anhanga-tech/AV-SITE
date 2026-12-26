# Recusa da medição de audiência

O visitante desliga a medição com **Recusar** no aviso de primeira visita (que também recusa os anúncios) ou em **Gerenciar cookies → Medição de audiência**. Quem recusou antes de 26/12/2026 recusou só os anúncios, e a medição continua até desligá-la no painel. A escolha fica no cookie `anhanga_analytics_optout=1`, em `.anhanga.tur.br`, por 400 dias, renovada a cada visita por `POST /api/analytics-opt-out`. O servidor regrava o cookie porque o Safari apaga em 7 dias os criados por JavaScript.

| Coletor | Como para |
|---|---|
| Traks | `index.html` não injeta o `t.js`. Em outra aba já aberta, os eventos param na hora e o próximo link interno carrega um documento novo, sem o coletor (`utils/traks.ts`) |
| GA4 no Zaraz | Gatilho de bloqueio na Cloudflare (abaixo). **O código não faz isso sozinho** |
| Client id próprio (`anhanga_ga_cid`, `cid`, `sid`) | Apagado e não recriado. Sem ele, os envios de conversão pelo servidor ao GA4 também não saem |
| Estatística do próprio Zaraz | **Não para.** Grava `cfz_zaraz-analytics` (id de visitante, 365 dias) também para quem recusou. Decisão da controladora em 26/12/2026: manter e declarar no aviso, no painel e na política (4.2, 9.2 e 9.4) |
| Web Analytics e Sentry | Não param. Oposição por e-mail (política, seção 9.4) |

A estatística do Zaraz só desliga para todos os visitantes de uma vez (`analytics.enabled` na configuração do Zaraz). Se isso mudar, ajuste no mesmo PR o aviso (`lib/consent-notices.ts`, com versão nova), o painel e a política.

## Configuração no Zaraz

Painel da Cloudflare → Tag setup → Tools Configuration.

1. **Triggers → Create trigger**
   - Nome: `Recusou medição`
   - Rule type: `Match rule`
   - Variable name: `Cookie`, com o nome `anhanga_analytics_optout`
   - Match operation: `Equals`
   - Match string: `1`
2. **Third-party tools → Google Analytics 4 → Edit**. Em **cada uma** das duas ações (`Pageviews` e a de todos os eventos), adicione `Recusou medição` em **Blocking Triggers** e salve. O bloqueio vale por ação: configurar só uma deixa a outra enviando.

Não ponha o GA4 numa purpose de consentimento: ele passaria a exigir aceite de todos os visitantes. Ação nova no GA4 precisa do mesmo gatilho.

## Conferir

Com a medição desligada, abra uma página em produção. Não pode haver requisição a `analytics-collect.anhanga.tur.br`, e a visita não pode aparecer no Tempo real do GA4. As requisições a `/cdn-cgi/zaraz/` continuam: o bloqueio acontece na borda, depois delas.
