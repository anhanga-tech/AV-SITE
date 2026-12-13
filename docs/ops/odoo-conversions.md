# Conversões de oportunidades do Odoo

O Odoo avisa o site sobre uma mudança em `crm.lead`. A Function autentica a chamada, aceita apenas o ID e consulta a oportunidade de novo pela API do Odoo. A resposta 202 indica recebimento. A leitura e o envio rodam em `waitUntil`, como no NPS. O CRM pode mudar entre a notificação e a leitura. Vale a etapa observada na leitura.

| Estado atual da oportunidade ativa | GA4 | Meta | Identificador |
|---|---|---|---|
| `won_status=pending` e `stage_id` igual a `ODOO_QUALIFIED_STAGE_ID` | `lead_qualificado`, valor zero | `QualifiedLead` personalizado | `qualified_<id>` |
| `won_status=won` com valor confirmado positivo em BRL | `purchase` | `Purchase` | `purchase_<id>` |

Apenas oportunidades de responsabilidade do Odoo são elegíveis. O registro deve ter `x_conversion_owner=odoo` **e** `x_cal_booking_uid=false`. Uma reserva paga no Cal.com continua sob responsabilidade do Cal.com, mesmo se o webhook atrasar ou falhar. Nunca preencher o responsável com Odoo por padrão. Registrar uma venda posterior de pacote em oportunidade separada, apenas pelo valor dessa venda. Não somar novamente a consultoria.

## Configuração da Anhangá em 13/12/2026

O estágio Qualificado tem ID 2 (`crm.stage_lead2`) em produção. Os campos da tabela abaixo existem no modelo. A regra 13 foi preparada e arquivada sem ação de envio. Usar essa regra ao configurar o webhook em produção, sem criar uma segunda. O filtro exige também o recibo e, para venda ganha, um valor positivo. Manter a regra arquivada até a publicação e validação. Conferir `META_TEST_EVENT_CODE` e remover a configuração de teste em produção antes de habilitar os eventos reais.

## Preparação no ambiente de teste

1. Verificar os [campos do CRM](https://github.com/odoo/odoo/blob/19.0/addons/crm/models/crm_lead.py) e o ID numérico da etapa comercial que significa qualificação. Usar no Studio os nomes técnicos da tabela. Conceder à integração leitura desses campos e escrita dos campos de atribuição na criação. Bloquear cópia dos identificadores e do recibo ao duplicar oportunidades.
2. Conferir na Cloudflare as credenciais da API do Odoo, Upstash, RATE_LIMIT_KEY_SECRET, GA4 e Meta descritas em `.env.example`. Usar propriedade e pixel de teste. Gerar um segredo exclusivo de 32 bytes aleatórios em hexadecimal para `ODOO_CONVERSION_HOOK_SECRET`. Configurar `ODOO_QUALIFIED_STAGE_ID`. Manter o segredo fora de prints, logs e tickets. Restringir acesso ao endereço na ação do CRM e filtrar a query nos logs de infraestrutura.
3. Desativar emissores antigos. Somente depois da criação dos campos, definir `ODOO_CONVERSION_FIELDS_ENABLED=true` e `ODOO_CONVERSION_HOOK_ENABLED=true`. A segunda flag bloqueia o receptor legado `/api/purchase-dispatch` e habilita a gravação do ID do recibo junto aos campos de atribuição. O seu uso exige revisão do aviso e do fluxo de medição pelo Encarregado. Manter `PURCHASE_DISPATCH_ENABLED` diferente de `false` e `0`.
4. Criar uma [regra de automação](https://www.odoo.com/documentation/master/applications/studio/automated_actions.html) em Oportunidade, ao salvar, observando `stage_id`, `x_confirmed_sale_brl` e `x_conversion_owner`. Aplicar a oportunidades ativas com responsável Odoo, reserva vazia e etapa qualificada ou ganha. Usar a ação **Send Webhook Notification** com URL HTTPS `https://<host-do-ambiente>/api/odoo-conversion-hook?secret=<segredo-exclusivo>`. O envelope já inclui `_model` e `_id`. Deixar vazia a lista de campos adicionais.
5. Criar uma oportunidade de teste pelo formulário com consentimento registrado. Qualificar, marcar como ganha, repetir a notificação e conferir os IDs e o valor nos dois destinos. Repetir com recibo revogado, responsável ausente e UID do Cal preenchido. Esses casos devem gerar zero eventos. Confirmar o mapeamento de `QualifiedLead` na Meta e a vinculação do GA4 ao Google Ads antes de usar os eventos em campanhas.

| Campo de crm.lead | Tipo e preenchimento |
|---|---|
| `x_conversion_owner` | Seleção sem padrão, chaves técnicas `odoo` ou `cal`. Preencher após confirmar a origem, antes de mudar a etapa. |
| `x_cal_booking_uid` | Texto. Preencher na entrada de uma reserva Cal.com antes de qualquer mudança comercial. |
| `x_confirmed_sale_brl` | Decimal em reais, duas casas. Valor final da venda, excluindo receitas já contabilizadas. A previsão do CRM não é usada. |
| `x_ads_receipt` | Texto. Referência opaca ao consentimento de medição registrada pelo site. |
| `x_ga_client_id`, `x_ga_session_id`, `x_gclid`, `x_fbclid`, `x_fbc`, `x_fbp` | Texto. Preenchidos pelo site quando disponíveis. |

## Reprocessamento

O envio depende de consentimento vigente no ledger para ambos os destinos. O GA4 exige client ID. A Meta exige fbp, fbc ou fbclid. A data da etapa em UTC deve ter no máximo 72 horas. Não há importação histórica. O Upstash registra sucesso por oportunidade, etapa comercial e destino por cinco anos. Durante 72 horas o Upstash conserva o valor e o instante da primeira tentativa para os dois provedores. Uma falha parcial gera uma nova tentativa imediata com nova leitura do CRM e do consentimento. Um envio interrompido entre o aceite do provedor e a gravação do sucesso depende da deduplicação do provedor.

Monitorar `ODOO_CONVERSION_HOOK` pelo request ID. Investigar `processing_failed`, `STORE_UNAVAILABLE` e `RETRY`. Após corrigir a causa, aguardar o fim da trava de 60 segundos e repetir a ação do registro na mesma etapa dentro da janela. `MISSING_VALUE` exige conferir o valor. `NOT_OWNED`, `NO_CONSENT` e `NO_ATTRIBUTION` são exclusões. Não forçar a classificação para recuperar métricas.

Para pausar só o Odoo, desabilitar a regra e remover o segredo do hook mantendo o legado bloqueado. Para pausar também o Cal.com, usar `PURCHASE_DISPATCH_ENABLED=false`.
