/**
 * Classificação do landing usada como evidência de tráfego orgânico real
 * (utils/whatsapp.ts grava, lib/odoo-lead-mapping.ts lê). Só a classe trafega,
 * nunca a URL de referência.
 */
export const LANDING_CHANNEL_KEY = 'landing_channel';
export const ORGANIC_SEARCH_CHANNEL = 'organic_search';
export const UNKNOWN_CHANNEL = 'unknown';

export type LandingChannel = typeof ORGANIC_SEARCH_CHANNEL | typeof UNKNOWN_CHANNEL;

// Hosts de busca, não subdomínios quaisquer: mail.google.com, docs.google.com
// ou google.evil.com não são busca orgânica.
const SEARCH_ENGINE_HOSTS: RegExp[] = [
    /^(www\.)?google\.(com|[a-z]{2}|com\.[a-z]{2}|co\.[a-z]{2})$/,
    /^(www\.)?bing\.com$/,
    /^(www\.|html\.)?duckduckgo\.com$/,
    /^([a-z]{2}\.)?search\.yahoo\.com$/,
    /^(www\.)?ecosia\.org$/,
    /^search\.brave\.com$/,
    /^(www\.)?yandex\.(com|ru)$/,
    /^(www\.)?baidu\.com$/,
];

export function isSearchEngineHost(host: string): boolean {
    const normalized = host.toLowerCase();
    return SEARCH_ENGINE_HOSTS.some((pattern) => pattern.test(normalized));
}
