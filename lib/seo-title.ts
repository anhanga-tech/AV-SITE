export const SITE_NAME = 'Anhangá Viagens';

const normalizeStr = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// Anexa " | Anhangá Viagens", exceto quando o título já traz a marca: inteira ou, no fim,
// a forma curta "| Anhangá".
export function buildSeoTitle(title: string): string {
  const normalizedTitle = normalizeStr(title);
  const alreadyBranded =
    normalizedTitle.includes(normalizeStr(SITE_NAME)) || /\|\s*anhanga\s*$/.test(normalizedTitle);
  return alreadyBranded ? title : `${title} | ${SITE_NAME}`;
}
