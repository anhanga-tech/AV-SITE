# Consultoria paga e conversões do CRM

## Quem registra cada evento

| Origem | Condição | Destino |
|---|---|---|
| Embed do Cal.com | `bookingSuccessfulV2` | `consultoria_booking_created` no dataLayer e `form_submission` auxiliar, sem receita |
| Cal.com | `BOOKING_PAID` assinado para a consultoria configurada | `/api/cal-webhook` → GA4 purchase e Meta Purchase conforme atribuição e consentimento |
| Odoo | Primeira qualificação de uma oportunidade | `/api/purchase-dispatch` com `lead_qualificado` e `attributionKey=qualified_<id>`, valor zero |
| Odoo | Venda ganha com valor efetivo confirmado, excluindo consultorias já pagas no Cal.com | `/api/purchase-dispatch` com `purchase`, `dealId` estável, `currency` e `value` em unidades monetárias |

No Zaraz, configurar apenas o primeiro evento do embed como etapa do funil. Ignorar o auxiliar para essa conversão. Se houver mapeamento para Meta Schedule, exigir consentimento de medição. Nunca disparar compra pela abertura, criação ou início do pagamento. O fallback fora do embed não emite o evento do navegador.

## Homologação do Cal.com

1. Usar ambiente isolado com Upstash, propriedade GA4 de teste e pixel de teste da Meta. Configurar `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `GA4_MEASUREMENT_ID`, `GA4_API_SECRET`, `META_PIXEL_ID`, `META_ACCESS_TOKEN` e `META_TEST_EVENT_CODE`. Revisar aviso, base e transferências com o Encarregado antes de usar dados reais.
2. Assinar o [webhook Booking Paid do Cal.com](https://cal.com/help/webhooks) com segredo aleatório exclusivo de alta entropia em `CAL_WEBHOOK_SECRET`. Usar o corpo padrão e a URL HTTPS do ambiente em `/api/cal-webhook`. O servidor valida [X-Cal-Signature-256](https://site.cal.com/features/webhooks) nos bytes originais. A assinatura confirma a origem, mas o visitante pode preencher metadados.
3. Conferir o ID numérico da consultoria em `CAL_EVENT_TYPE_ID` e o preço fixo integral em BRL em `CAL_PRICE_CENTS` (25000 para R$ 250,00). A receita é calculada pelo preço cadastrado. Não habilitar se houver cupons, depósitos, preços variáveis, outras moedas ou divergência com o Stripe. Este fluxo não reconcilia estornos. Desabilitar antes de mudar o preço e conciliar pagamentos pendentes.
4. Habilitar `VITE_CAL_ATTRIBUTION_ENABLED=true` no build e `CAL_WEBHOOK_ENABLED=true` no servidor de teste. Com opt-in, verificar o envio de `metadata[ads_receipt]` no modal e no fallback. O webhook consulta o ledger pelo ID opaco. Sem recibo ativo, apenas GA4 com identificadores analíticos pode receber a compra. A Meta exige também fbp, fbc ou fbclid. Não há envio dos dados de contato do participante.
5. Fazer uma reserva com pagamento de teste. Confirmar no evento assinado `triggerEvent=BOOKING_PAID`, `createdAt` ISO, `payload.uid`, `payload.eventTypeId` numérico e `payload.metadata` com cid, sid e campos de campanha disponíveis. Conferir valor e moeda com o Stripe. Se presentes, `payload.price` em centavos e `payload.currency` devem coincidir com a configuração. Não gravar o corpo em logs ou tickets. Um evento sintético não comprova esse contrato.
6. Conferir no GA4 `transaction_id=cal_<uid>` e na Meta `event_id=<uid>`. Repetir o evento e simular falha parcial. Confirmar uma compra por destino. Testar recusa e revogação entre criação e pagamento. Só então avaliar ativação em produção.

## Operação

O limite é 128 KiB. Recebimentos fora da janela de 72 horas ou mais de cinco minutos no futuro retornam 400. Uma divergência de preço retorna 422. Eventos alheios e pagamentos sem identificadores retornam 200 com `IGNORED` ou `NO_ATTRIBUTION`. Investigar perda de metadados se ocorrer o segundo resultado. Uma falha temporária retorna 503. Conferir a entrega no painel e reenviar o mesmo evento assinado dentro da janela, após 60 segundos se houver trava. O Upstash mantém o sucesso por provedor por sete dias. Em caso de interrupção entre envio e gravação, a proteção restante depende dos IDs estáveis nos provedores.

Para interromper apenas a consultoria, pausar o webhook, desligar `CAL_WEBHOOK_ENABLED` e refazer o build sem a flag de atribuição. `PURCHASE_DISPATCH_ENABLED=false` interrompe também as conversões do Odoo.

## Odoo direto

A [decisão de arquitetura](../product/odoo-ads-conversion-decision.md) descreve as dependências externas. O receptor aceita `X-Webhook-Secret` com `ODOO_WEBHOOK_SECRET`. Ao configurar esse segredo, o anterior deixa de autenticar. Coordenar a troca com o emissor. Não incluir o segredo no endereço.

Antes de ativar, confirmar campos de tracking no Studio, suporte a cabeçalhos secretos, valor de venda, deduplicação por estágio e reprocessamento de falhas. Só então habilitar `ODOO_CONVERSION_FIELDS_ENABLED`. Validar autorização vigente de medição no emissor antes de qualquer envio. O opt-in de e-mail não comprova essa autorização. O receptor legado confia no emissor e não consulta o ledger. Manter o gatilho desligado até haver essa verificação, revisão do Encarregado e uma regra verificável para excluir compras do Cal.com. O envio ao GA4 não equivale à importação direta no Google Ads.
