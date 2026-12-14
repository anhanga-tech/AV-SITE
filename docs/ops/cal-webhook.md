# Consultoria paga e conversões do CRM

## Quem registra cada evento

| Origem | Condição | Destino |
|---|---|---|
| Embed do Cal.com | `bookingSuccessfulV2` | `consultoria_booking_created` no dataLayer e `form_submission` auxiliar, sem receita |
| Cal.com | `BOOKING_PAID` assinado para a consultoria configurada | `/api/cal-webhook` → GA4 purchase e Meta Purchase conforme atribuição e consentimento |
| Odoo | Primeira qualificação de uma oportunidade | `/api/odoo-conversion-hook` com `lead_qualificado` e ID `qualified_<id>`, valor zero |
| Odoo | Venda ganha com valor efetivo confirmado, excluindo consultorias já pagas no Cal.com | `/api/odoo-conversion-hook` com `purchase`, ID `purchase_<id>`, `currency` e `value` em unidades monetárias |

No Zaraz, configurar apenas o primeiro evento do embed como etapa do funil. Ignorar o auxiliar para essa conversão. Se houver mapeamento para Meta Schedule, exigir consentimento de medição. Nunca disparar compra pela abertura, criação ou início do pagamento. O fallback fora do embed não emite o evento do navegador.

## Homologação do Cal.com

1. Usar ambiente isolado com Upstash, propriedade GA4 de teste e pixel de teste da Meta. Configurar `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `GA4_MEASUREMENT_ID`, `GA4_API_SECRET`, `META_PIXEL_ID`, `META_ACCESS_TOKEN` e `META_TEST_EVENT_CODE`. Revisar aviso, base e transferências com o Encarregado antes de usar dados reais.
2. Assinar o [webhook Booking Paid do Cal.com](https://cal.com/help/webhooks) com segredo aleatório exclusivo de alta entropia em `CAL_WEBHOOK_SECRET`. Usar o corpo padrão e a URL HTTPS do ambiente em `/api/cal-webhook`. O servidor valida [X-Cal-Signature-256](https://site.cal.com/features/webhooks) nos bytes originais. A assinatura confirma a origem, mas o visitante pode preencher metadados. No `BOOKING_PAID`, o `payload.metadata` traz só os dados do pagamento (o Cal.com o monta em `handlePaymentSuccess`), sem a atribuição do embed. Por isso o webhook busca a reserva pelo `uid` na API v2 (`GET /v2/bookings/{uid}`, versão `2024-08-13`) com a chave secreta `CAL_API_KEY` e usa a metadata dela. A reserva precisa ser do `CAL_EVENT_TYPE_ID` e estar `accepted`. Cancelada ou recusada retorna `IGNORED`. Falha, demora de mais de cinco segundos ou reserva ainda pendente retornam 503 `RETRY`, e o log leva só o status da consulta, nunca a metadata. Sem a chave, o webhook fica `DISABLED`.
3. Conferir o ID numérico da consultoria em `CAL_EVENT_TYPE_ID` e o preço fixo integral em BRL em `CAL_PRICE_CENTS` (25000 para R$ 250,00). A receita é calculada pelo preço cadastrado. Não habilitar se houver cupons, depósitos, preços variáveis, outras moedas ou divergência com o Stripe. Este fluxo não reconcilia estornos. Desabilitar antes de mudar o preço e conciliar pagamentos pendentes.
4. Habilitar `VITE_CAL_ATTRIBUTION_ENABLED=true` no build e `CAL_WEBHOOK_ENABLED=true` no servidor de teste. Numa prévia do Pages, definir também `VITE_CAL_LINK` com o evento oculto de teste da mesma conta e `CAL_PREVIEW_SOURCE_ORIGIN` com a origem fixa da prévia (`https://<alias>.av-site-8ex.pages.dev`), para a Meta aceitar o `source_url` dela. Produção não define nenhuma das duas. Com opt-in, verificar o envio de `metadata[ads_receipt]` no modal e no fallback. O webhook consulta o ledger pelo ID opaco. Sem recibo ativo, apenas GA4 com identificadores analíticos pode receber a compra. A Meta exige também fbp, fbc ou fbclid e, no modal, o agente do navegador e a URL de origem sem query ou fragmento. O fallback não leva esses dois campos e fica fora da Meta. Não há envio dos dados de contato do participante.
5. Fazer uma reserva com pagamento de teste. Antes de pagar, conferir pela API que a reserva tem na metadata o cid, o sid e os campos de campanha disponíveis. Depois do pagamento, confirmar no evento assinado `triggerEvent=BOOKING_PAID`, `createdAt` ISO, `payload.uid` e `payload.eventTypeId` numérico. A metadata desse evento não é usada. Conferir valor e moeda com o Stripe. Se presentes, `payload.price` em centavos e `payload.currency` devem coincidir com a configuração. Não gravar o corpo em logs ou tickets. Um evento sintético não comprova esse contrato.
6. Conferir no GA4 `transaction_id=cal_<uid>` e na Meta `event_id=<uid>`. Repetir o evento e simular falha parcial. Confirmar uma compra por destino. Testar recusa e revogação entre criação e pagamento. Só então avaliar ativação em produção.

## Operação

O limite é 128 KiB. Recebimentos fora da janela de 72 horas ou mais de cinco minutos no futuro retornam 400. Uma divergência de preço retorna 422. Eventos alheios e pagamentos sem identificadores retornam 200 com `IGNORED` ou `NO_ATTRIBUTION`. Investigar a metadata da reserva no Cal.com se ocorrer o segundo resultado. Uma falha temporária, inclusive na consulta da reserva, retorna 503. O painel do Cal.com não mostra histórico nem reenvia entregas. Um reenvio, quando houver, precisa ser do mesmo evento assinado, dentro da janela e após 60 segundos se houver trava. O Upstash mantém o sucesso por provedor por sete dias. Em caso de interrupção entre envio e gravação, a proteção restante depende dos IDs estáveis nos provedores.

Para interromper apenas a consultoria, pausar o webhook, desligar `CAL_WEBHOOK_ENABLED` e refazer o build sem a flag de atribuição. `PURCHASE_DISPATCH_ENABLED=false` interrompe também as conversões do Odoo.

## Odoo direto

Seguir o [procedimento de conversões do CRM](odoo-conversions.md). O webhook nativo consulta a origem e o consentimento antes de enviar. Ativá-lo bloqueia o receptor legado de payload completo.
