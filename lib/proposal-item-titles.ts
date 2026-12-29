/**
 * Customer-facing titles for a proposal's transfers and extras (#2065). The
 * operator's catalog names ("P. 01 DIA ANTECIPADO - 2º Lote") follow no rule,
 * so the sales bot sends a clear title per item, keyed by the catalog name.
 * The catalog name stays stored, and the internal preview shows both.
 */
import { z } from 'zod';

import { itemTitle, type ProposalContent } from './proposal-content';
import { comparisonKey } from './proposal-format';

/** Same name whatever the case, accents or spacing the bot copied it with. */
export function nameKey(name: string): string {
    return comparisonKey(name).replace(/\s+/g, ' ').trim();
}

export const itemTitlesSchema = z.array(z.strictObject({
    item: z.string().trim().min(1).max(200),
    title: itemTitle,
})).max(30).refine(
    (titles) => new Set(titles.map(({ item }) => nameKey(item))).size === titles.length,
    { message: 'one title per item' },
);

export type ItemTitles = z.output<typeof itemTitlesSchema>;

/**
 * The content with each title on the item it names (every item, when the same
 * name repeats), or `null` when a title names no item: a typo must not go
 * out as the catalog name the bot meant to replace.
 */
export function applyItemTitles(content: ProposalContent, titles: ItemTitles): ProposalContent | null {
    const byName = new Map(titles.map(({ item, title }) => [nameKey(item), title]));
    const names = new Set([...content.transfers, ...content.extras].map((item) => nameKey(item.name)));
    if ([...byName.keys()].some((name) => !names.has(name))) return null;

    const withTitle = <T extends { name: string }>(item: T) => {
        const title = byName.get(nameKey(item.name));
        return title ? { ...item, title } : item;
    };
    return { ...content, transfers: content.transfers.map(withTitle), extras: content.extras.map(withTitle) };
}

export interface ProposalItem {
    kind: 'transfer' | 'extra';
    name: string;
    title?: string;
    date?: string;
}

/** What the bot needs to write the titles: the names as they come, no prices. */
export function listProposalItems(content: ProposalContent): ProposalItem[] {
    return [
        ...content.transfers.map(({ name, title }) => ({ kind: 'transfer' as const, name, title })),
        ...content.extras.map(({ name, title, date }) => ({ kind: 'extra' as const, name, title, date })),
    ];
}
