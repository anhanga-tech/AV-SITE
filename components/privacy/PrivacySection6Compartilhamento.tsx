export function PrivacySection6Compartilhamento() {
    return (
        <section id="compartilhamento" className="space-y-2">
            <h2 className="text-xl md:text-2xl font-merriweather font-semibold">6. Compartilhamento de Dados Pessoais</h2>
            <div className="space-y-2 font-inter text-muted-foreground">
                <h3 className="font-merriweather font-semibold">6.1 Parceiros e Prestadores de Serviços</h3>
                <p>A Anhangá Turismo pode compartilhar dados pessoais com terceiros autorizados, incluindo:</p>
                <ul className="list-disc pl-6 space-y-1">
                    <li><strong>Google LLC</strong> (analytics e publicidade — Google Ads e GA4; processamento das conversas do assistente virtual de viagens — Google Gemini; customer match previsto mas <strong>atualmente inativo</strong>, ver seção 5.5)</li>
                    <li><strong>Meta Platforms, Inc.</strong> (publicidade e remarketing — Facebook/Instagram Ads; customer match previsto mas <strong>atualmente inativo</strong>, ver seção 5.5)</li>
                    <li><strong>TikTok Pte. Ltd.</strong> (publicidade e remarketing — TikTok Ads)</li>
                    <li><strong>Cloudflare, Inc.</strong> (hospedagem do site; armazenamento dos depoimentos de clientes obtidos no Google, com nome do autor, nota, data, texto e foto de perfil; e gerenciamento de tags server-side via Cloudflare Zaraz — responsável pela supressão de IP antes do envio ao Google Analytics e pelo envio server-side das conversões ao Meta e ao TikTok, sem carregar pixel de rastreamento no navegador do titular)</li>
                    <li><strong>Odoo S.A.</strong> (CRM de vendas — registro e gestão de leads comerciais, incluindo as notas de envio e de abertura dos links de proposta, ver seção 5.10)</li>
                    <li><strong>Upstash, Inc.</strong> (prevenção de abuso — controle temporário de volume de requisições por endereço IP; armazenamento temporário das propostas comerciais e do registro de aberturas, ver seção 5.10; cadastro dos links de oferta do canal e o horário de cada clique, ver seção 5.11)</li>
                    <li><strong>Anysphere, Inc.</strong> (plataformas Cursor e Grok Bot, nos Estados Unidos: até dezembro de 2026, operaram o assistente que nossa equipe usava nas propostas comerciais. Não enviamos mais dados de propostas a esse assistente; registros anteriores podem permanecer na plataforma até a exclusão, ver seção 5.10)</li>
                    <li><strong>OpenAI</strong> (Estados Unidos: de outubro a dezembro de 2026, forneceu o modelo de inteligência artificial de assistentes internos que nossa equipe usava para consultar atendimentos no CRM e preparar respostas. Esses assistentes não acessam mais o CRM; registros anteriores podem permanecer na plataforma até a exclusão)</li>
                    <li><strong>Anthropic, PBC</strong> (Estados Unidos: fornece o Claude, assistente de inteligência artificial que nossa equipe usa internamente e que pode consultar no CRM os dados do seu atendimento, como nome, contato e informações da viagem)</li>
                    <li><strong>Oracle</strong> (hospedagem do servidor desses assistentes internos)</li>
                    <li><strong>Functional Software, Inc. (Sentry)</strong> (monitoramento de erros e estabilidade do website)</li>
                    <li><strong>Cal.com, Inc.</strong> (agendamento de consultorias, quando o titular marca um horário pelo website)</li>
                    <li><strong>Provedores de conteúdo incorporado</strong> (recebem o endereço IP e dados técnicos do navegador ao exibir o conteúdo: mapas da <strong>OpenStreetMap Foundation</strong> nas páginas de destinos; ícones do serviço <strong>Iconify</strong> na página inicial; player da <strong>Spotify AB</strong> na página do Lollapalooza; biblioteca do editor de conteúdo servida pelo <strong>unpkg</strong> na área administrativa <code>/admin/</code>, que é publicamente acessível; fotos de hotéis nas páginas de proposta, servidas pelos domínios de imagem da operadora de turismo <strong>media.infotravel.com.br</strong> e <strong>media.staticontent.com</strong>, sem o endereço da proposta)</li>
                    <li><strong>Infotravel</strong> (sistema de orçamentos da operadora de turismo: quando o link de proposta leva à página de orçamento da operadora, o navegador do titular se conecta a ela diretamente, ver seção 5.10)</li>
                    <li><strong>Outscraper</strong> (coleta dos depoimentos públicos publicados por clientes no nosso perfil do Google — nome do autor, nota, data, texto do depoimento e foto de perfil)</li>
                    <li><strong>GitHub, Inc.</strong> (hospedagem do código do website; o histórico de versões do repositório, que é público, conserva os depoimentos do Google coletados até dezembro de 2026 — nome do autor, nota, data e texto do depoimento; os coletados depois disso não são gravados no repositório)</li>
                    <li><strong>WhatsApp Ireland Ltd.</strong> / <strong>Meta Platforms, Inc.</strong> (ao abrir o WhatsApp, a Meta recebe a mensagem pré-preenchida, o endereço IP e dados técnicos do navegador. No assistente virtual, a mensagem identifica o canal e, após o envio do formulário, pode incluir um protocolo curto para localizar o atendimento.)</li>
                    <li><strong>ONER Travel</strong> (serviços especializados em turismo)</li>
                    <li><strong>Outros prestadores de serviços</strong> devidamente contratados</li>
                </ul>

                <h3 className="font-merriweather font-semibold">6.2 Garantias Contratuais</h3>
                <p>Os compartilhamentos com prestadores de serviços devem ser regidos por instrumentos contratuais que assegurem:</p>
                <ul className="list-disc pl-6 space-y-1">
                    <li>Conformidade com a LGPD e demais normas aplicáveis de proteção de dados</li>
                    <li>Implementação de medidas de segurança adequadas</li>
                    <li>Limitação do uso dos dados às finalidades autorizadas</li>
                    <li>Responsabilização pelos danos causados</li>
                </ul>

                <h3 className="font-merriweather font-semibold">6.3 Hipóteses Legais de Compartilhamento</h3>
                <p>Dados pessoais poderão ser compartilhados em cumprimento a:</p>
                <ul className="list-disc pl-6 space-y-1">
                    <li>Ordens judiciais ou administrativas</li>
                    <li>Requisições de autoridades competentes</li>
                    <li>Defesa de direitos da controladora em processos judiciais ou administrativos</li>
                </ul>
            </div>
        </section>
    );
}
