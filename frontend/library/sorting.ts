import { AI_CATEGORIES, classifyDisclosure, type AICategory } from '../../shared/classification';
import type { LibraryDisclosure } from './model';

export const AI_SORT = 4278599;
const order: AICategory[] = ['unclassified', 'light', 'audio', 'visual', 'interactive', 'heavy'];
export function disclosureRank(entry: LibraryDisclosure | undefined, now = Date.now()) {
    if (!entry || entry.expires <= now || entry.disclosed === null) return order.length + 1;
    if (!entry.disclosed) return 0;
    return order.indexOf((entry.classification ?? classifyDisclosure(entry.notes)).key) + 1;
}
export const SORT_SECTIONS = [
    'No AI disclosure',
    ...order.map((key) => AI_CATEGORIES.find((category) => category.key === key)!.label),
    'Disclosure unavailable',
];
