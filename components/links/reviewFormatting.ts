// Mora fora de TrustSeals.tsx para manter aquele arquivo exportando só o componente — exports
// não-componente quebram o Fast Refresh (react-doctor/only-export-components), mesmo motivo
// documentado em linkIcons.ts.
//
// Sem contagem quando `totalReviews` é 0/ausente: "Nota 5.0 · 0 avaliações" soa pior que omitir
// o número, e o dado já nasce assim quando o fetch não encontrou avaliações públicas.
export function formatReviewCountLabel(totalReviews: number): string | null {
    if (totalReviews <= 0) return null;
    return `${totalReviews} avaliaç${totalReviews === 1 ? 'ão' : 'ões'}`;
}

// `null` sem dados do Google (build do espelho ou leitura do R2 que falhou): a página não pode
// afirmar uma nota que não leu.
export function formatGoogleRatingLabel(averageRating: number, totalReviews: number): string | null {
    const reviewCountLabel = formatReviewCountLabel(totalReviews);
    if (!averageRating || !reviewCountLabel) return null;
    return `Nota ${averageRating.toFixed(1)} · ${reviewCountLabel} no Google`;
}
