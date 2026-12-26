import { EmailMarketingRevoke } from "./EmailMarketingRevoke";

export function PrivacySection9Cookies() {
    return (
        <section id="cookies" className="space-y-2">
            <h2 className="text-xl md:text-2xl font-merriweather font-semibold">9. Cookies e Tecnologias de Rastreamento</h2>
            <div className="space-y-2 font-inter text-muted-foreground">
                <h3 className="font-merriweather font-semibold">9.1 Definição e Propósito</h3>
                <p>Utilizamos cookies e tecnologias similares para:</p>
                <ul className="list-disc pl-6 space-y-1">
                    <li>Facilitar a navegação no website</li>
                    <li>Personalizar a experiência do usuário</li>
                    <li>Coletar estatísticas de uso</li>
                    <li>Exibir publicidade direcionada</li>
                </ul>
                <h3 className="font-merriweather font-semibold">9.2 Categorias de Cookies e Bases Legais</h3>
                <ul className="list-disc pl-6 space-y-1">
                    <li><strong>Essenciais:</strong> Necessários para o funcionamento básico do website. Não dependem de consentimento. Inclui o cookie <code>anhanga_analytics_optout</code>, criado apenas quando o titular desliga a medição de audiência (ver Seção 9.4). Inclui também os cookies <code>nps_invite_*</code> e <code>nps_invite_info_*</code>, criados apenas quando o cliente abre o link de avaliação pós-viagem: guardam o convite e o primeiro nome usado na saudação, sob um identificador aleatório de cada aba, para que esses dados não fiquem no endereço da página, e são apagados ao enviar a avaliação ou em até 2 (duas) horas. Inclui ainda o cookie <code>quiz_prefill</code>, criado apenas quando o visitante abre o Quiz de Destinos por um link nosso de e-mail que já traz nome e e-mail: guarda esses dados para pré-preencher o formulário sem deixá-los no endereço da página, e é apagado assim que a página o lê ou em até 30 (trinta) minutos</li>
                    <li><strong>Funcionais:</strong> Melhoram a funcionalidade e personalização</li>
                    <li><strong>Analíticos:</strong> Coletam eventos de uso do website com remoção de IP no servidor intermediário (ver Seção 4.2) e identificadores pseudonimizados. Quando não existe um cookie legado do Google, podemos criar o cookie próprio <code>anhanga_ga_cid</code>, com duração de até 2 (dois) anos; se o titular enviar um formulário, esse identificador pode ser registrado junto ao cadastro no CRM para atribuição e correlação operacional. A estatística de uso do Cloudflare Zaraz grava o cookie <code>cfz_zaraz-analytics</code>, com duração de até 365 (trezentos e sessenta e cinco) dias, inclusive quando o titular recusa a medição (ver Seções 4.2 e 9.4). Tratados com base no <strong>legítimo interesse</strong> da controladora (Art. 7º, IX, LGPD), com direito de oposição garantido (ver Seção 9.4)</li>
                    <li><strong>Atribuição de campanhas:</strong> O cookie próprio <code>tracking_data</code> só guarda parâmetros de campanha (UTM, <code>gclid</code>, <code>fbclid</code> e equivalentes) depois que o consentimento de medição publicitária é registrado no nosso ledger. A recusa ou a revogação apaga esses parâmetros do cookie e do armazenamento da sessão. O identificador analítico <code>anhanga_ga_cid</code> pode continuar no mesmo cookie quando o titular recusa só os anúncios, porque a mensuração de audiência segue em legítimo interesse até que ele desligue a medição (ver Seção 9.4)</li>
                    <li><strong>Publicitários e de marketing:</strong> Utilizados para publicidade direcionada, remarketing e automação de marketing. Carregados <strong>somente após o consentimento</strong> do titular, manifestado no aviso de cookies (Art. 7º, I, LGPD)</li>
                </ul>
                <h3 className="font-merriweather font-semibold">9.3 Gestão e Revogação do Consentimento</h3>
                <p>O titular pode alterar sua escolha a qualquer momento, de forma gratuita e facilitada:</p>
                <ul className="list-disc pl-6 space-y-1">
                    <li>Pelo link <strong>"Gerenciar cookies"</strong>, disponível no rodapé de todas as páginas do website, que abre as preferências por categoria. Ao recusar os anúncios personalizados, os cookies de marketing deixam de ser carregados imediatamente</li>
                    <li>Pelas configurações do navegador, que permitem bloquear ou excluir cookies</li>
                    <li>Pelo formulário abaixo, para revogar o recebimento de comunicações de marketing no e-mail informado. O pedido é registrado mesmo que não confirmemos se esse endereço está na base</li>
                </ul>
                <EmailMarketingRevoke />
                <h3 className="font-merriweather font-semibold">9.4 Direito de Oposição ao Tratamento Analítico</h3>
                <p>Nos termos do Art. 18, § 2º, da LGPD, o titular pode opor-se ao tratamento de dados analíticos realizado com base em legítimo interesse. Para exercer esse direito, escolha <strong>"Recusar"</strong> no aviso de cookies, que desliga a medição e os anúncios personalizados, ou use o link <strong>"Gerenciar cookies"</strong> no rodapé e desmarque <strong>"Medição de audiência"</strong>. A partir daí, neste navegador, deixamos de enviar eventos de navegação ao Google Analytics e de coletar as métricas próprias sem cookies descritas na Seção 4.2, e apagamos os identificadores do Google Analytics e o <code>anhanga_ga_cid</code> guardados nele.</p>
                <p>A escolha fica no cookie próprio <code>anhanga_analytics_optout</code>, que contém apenas a indicação da recusa, dura até 400 (quatrocentos) dias e é renovado a cada visita. Como não identificamos o titular nesse tratamento, a recusa vale por navegador: é preciso repeti-la em outro aparelho ou depois de limpar os cookies.</p>
                <p><strong>O que esse controle não desliga:</strong> duas estatísticas da Cloudflare descritas na Seção 4.2. As métricas de desempenho não usam cookie nem identificador que persista entre visitas. A estatística de uso do Zaraz usa o cookie <code>cfz_zaraz-analytics</code>, que identifica o navegador por até 365 (trezentos e sessenta e cinco) dias e é gravado também para quem recusou. Para impedir esse cookie, bloqueie os cookies deste website nas configurações do navegador; se apenas o excluir, ele volta a ser criado na visita seguinte.</p>
                <p>Para se opor também a essas estatísticas ou pedir a exclusão de registros analíticos já coletados, escreva ao nosso Encarregado pelo e-mail{" "}
                    <a href="mailto:privacidade@anhanga.tur.br" className="text-primary underline">privacidade@anhanga.tur.br</a>. O Encarregado trata o pedido e informa o resultado.</p>
            </div>
        </section>
    );
}
