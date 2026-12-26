/**
 * Textos vigentes dos avisos de consentimento. O ledger grava a versão e a
 * origem; o texto é reconstituído por esta tabela (Art. 8º — finalidade
 * determinada). Trocar a frase sem subir a versão quebra a prova.
 */
export const ADS_NOTICE_VERSION = '2026-12-26-v2';

export const ADS_NOTICE_BY_VERSION = {
    '2026-10-13': 'Usamos cookies de marketing para te mostrar ofertas de viagem mais relevantes. Analytics continua ativo por interesse legítimo.',
    '2026-12-14': 'Com sua permissão, personalizamos anúncios de viagens e medimos os resultados das campanhas. Mesmo se você recusar, continuamos analisando o uso do site por legítimo interesse.',
    '2026-12-14-v2': 'Usamos cookies para personalizar anúncios e mostrar ofertas de viagens que combinam com você.\n\nMesmo ao recusar, continuamos analisando o uso do site.',
    '2026-12-26': 'Usamos cookies para personalizar anúncios e mostrar ofertas de viagens que combinam com você.\n\nTambém medimos o uso do site. Se você recusar, desligamos essa medição e os anúncios personalizados.',
    '2026-12-26-v2': 'Usamos cookies para personalizar anúncios e mostrar ofertas de viagens que combinam com você.\n\nTambém medimos o uso do site. Se você recusar, desligamos essa medição e os anúncios personalizados. Estatísticas da Cloudflare, uma delas com cookie, continuam ativas.',
} as const;

export const ADS_NOTICE_TEXT = ADS_NOTICE_BY_VERSION[ADS_NOTICE_VERSION];

export const EMAIL_NOTICE_VERSION = '2026-10-13';

/** Frase mostrada no controle que gerou o opt-in ou a revogação. */
export const EMAIL_NOTICE_BY_ORIGIN: Record<string, string> = {
    lead: 'Aceito receber comunicações e autorizo o tratamento dos meus dados conforme a Política de Privacidade.',
    contact: 'Quero receber novidades por e-mail.',
    quiz: 'Quero receber novidades, ofertas e dicas de viagem da Anhangá Viagens.',
    waitlist: 'Também quero receber novidades, ofertas e dicas de viagem da Anhangá por e-mail.',
    privacy_page: 'Revogação do consentimento de comunicações de e-mail marketing, pedida na Política de Privacidade.',
};

export function emailNoticeText(origin: string): string {
    return EMAIL_NOTICE_BY_ORIGIN[origin] ?? EMAIL_NOTICE_BY_ORIGIN.lead;
}
