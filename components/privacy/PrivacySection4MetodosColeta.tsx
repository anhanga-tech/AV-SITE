export function PrivacySection4MetodosColeta() {
    return (
        <section id="metodos-coleta" className="space-y-2">
            <h2 className="text-xl md:text-2xl font-merriweather font-semibold">4. Métodos de Coleta de Dados</h2>
            <div className="space-y-2 font-inter text-muted-foreground">
                <h3 className="font-merriweather font-semibold">4.1 Coleta Direta</h3>
                <p>Dados fornecidos voluntariamente pelo titular através de:</p>
                <ul className="list-disc pl-6 space-y-1">
                    <li>Preenchimento de formulários eletrônicos em nosso website</li>
                    <li>Conversas com nosso assistente virtual de viagens (chatbot com inteligência artificial)</li>
                    <li>Interações diretas via canais de comunicação oficiais</li>
                    <li>Solicitações de informações ou serviços</li>
                </ul>
                <h3 className="font-merriweather font-semibold">4.2 Coleta Automática</h3>
                <p>Dados coletados automaticamente através de:</p>
                <ul className="list-disc pl-6 space-y-1">
                    <li><strong>Cookies e tecnologias de rastreamento</strong>, incluindo:
                        <ul className="list-disc pl-6 mt-1">
                            <li>Google Analytics para análise de tráfego</li>
                            <li>Google Ads para publicidade direcionada</li>
                        </ul>
                    </li>
                    <li><strong>Rastreamento server-side via Cloudflare Zaraz:</strong> eventos de navegação e conversão são processados por um servidor intermediário (Cloudflare, já responsável pela hospedagem do site), onde o endereço IP é suprimido antes do envio ao Google Analytics. Publicidade direcionada e remarketing no Meta (Facebook/Instagram) e no TikTok são medidos <strong>exclusivamente nesse servidor intermediário</strong> — nenhum pixel de rastreamento do Meta ou do TikTok é carregado no navegador do titular, e essas medições só ocorrem após consentimento de marketing.</li>
                    <li><strong>Métricas próprias de audiência, sem cookies:</strong> caminho da página visitada, página de origem, parâmetros de campanha (UTM), eventos de conversão e um identificador de sessão aleatório que dura 30 (trinta) minutos e fica somente na aba do navegador. Esses dados são processados em infraestrutura da Cloudflare contratada pela controladora, com base no legítimo interesse descrito na Seção 5.3.</li>
                    <li><strong>Métricas de desempenho do website (Cloudflare Web Analytics):</strong> página visitada, página de origem, dados técnicos do navegador e indicadores de velocidade de carregamento, sem cookie e sem identificador que persista entre visitas. Servem para medir e corrigir problemas de desempenho, com base no legítimo interesse descrito na Seção 5.3.</li>
                    <li><strong>Estatística de uso do Cloudflare Zaraz, com cookie:</strong> o próprio servidor intermediário mantém uma estatística de uso do website, separada do Google Analytics. Para isso, grava o cookie <code>cfz_zaraz-analytics</code>, com um identificador aleatório de visitante, que dura até 365 (trezentos e sessenta e cinco) dias e é renovado a cada visita, e um identificador de sessão de 30 (trinta) minutos. O cookie não contém nome, e-mail nem telefone. O tratamento tem base no legítimo interesse descrito na Seção 5.3 e <strong>continua mesmo quando o titular recusa a medição</strong> (ver Seção 9.4).</li>
                    <li><strong>Ferramentas de terceiros integradas:</strong>
                        <ul className="list-disc pl-6 mt-1">
                            <li>Instagram para engajamento em redes sociais</li>
                            <li>WhatsApp Business para atendimento</li>
                            <li>Facebook Messenger para comunicação</li>
                            <li>ONER Travel para serviços especializados</li>
                        </ul>
                    </li>
                </ul>
            </div>
        </section>
    );
}
