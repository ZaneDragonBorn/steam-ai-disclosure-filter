import { classifyDisclosure, normalizeAICategories, type AICategory } from './classification';
export { classifyDisclosure as disclosureTier } from './classification';
export function parseExceptionAppId(value: string): number | null {
    if (!/^\d+$/.test(value.trim())) return null;
    const id = Number(value.trim());
    return Number.isSafeInteger(id) && id > 0 && id <= 0xffffffff ? id : null;
}
export type FilterMode = 'off' | 'light' | 'custom' | 'hide' | `custom:${string}`;
export type WebFilterMode = FilterMode | 'only';
export interface CustomFilter {
    id: string;
    name: string;
    phrases: string[];
    categories: AICategory[];
    match: 'any' | 'all';
}
export interface Settings {
    mode: WebFilterMode;
    discoveryMode?: FilterMode;
    wishlistMode?: WebFilterMode;
    storeCategories?: AICategory[];
    wishlistCategories?: AICategory[];
    libraryMode?: FilterMode;
    libraryPageDisplay?: 'tag' | 'banner' | 'details' | 'off';
    libraryFlyoutTags?: boolean;
    preserveWishlist?: boolean;
    preserveOwned?: boolean;
    autoFillSearch?: boolean;
    showAITags?: boolean;
    showStoreDisclosure?: boolean;
    debug: boolean;
    phrases?: string[];
    allowedApps?: number[];
    customFilters?: CustomFilter[];
    filterOrder?: FilterMode[];
}
// Empty lists can round-trip through the Lua config bridge as an object.
export function normalizePhrases(value: unknown): string[] {
    return Array.isArray(value)
        ? [
              ...new Set(
                  value
                      .filter((p): p is string => typeof p === 'string')
                      .map((p) => p.trim().slice(0, 120))
                      .filter(Boolean),
              ),
          ].slice(0, 30)
        : [];
}
export function normalizeSettings(raw: Record<string, unknown>): Settings {
    const customFilters: CustomFilter[] = [];
    if (Array.isArray(raw.customFilters))
        for (const item of raw.customFilters.slice(0, 30)) {
            if (
                !item ||
                typeof item !== 'object' ||
                typeof item.id !== 'string' ||
                !/^[a-zA-Z0-9_-]{1,64}$/.test(item.id) ||
                customFilters.some((f) => f.id === item.id)
            )
                continue;
            customFilters.push({
                id: item.id,
                name:
                    typeof item.name === 'string'
                        ? item.name.trim().slice(0, 60) || 'Custom filter'
                        : 'Custom filter',
                phrases: normalizePhrases(item.phrases),
                categories: normalizeAICategories(item.categories),
                match: item.match === 'all' ? 'all' : 'any',
            });
        }
    const mode =
        raw.mode === 'only' ||
        raw.mode === 'hide' ||
        raw.mode === 'custom' ||
        raw.mode === 'light' ||
        customFilters.some((f) => raw.mode === `custom:${f.id}`)
            ? (raw.mode as WebFilterMode)
            : 'off';
    const discoveryMode =
        raw.discoveryMode === 'hide' ||
        raw.discoveryMode === 'custom' ||
        raw.discoveryMode === 'light' ||
        customFilters.some((f) => raw.discoveryMode === `custom:${f.id}`)
            ? (raw.discoveryMode as FilterMode)
            : 'off';
    return {
        mode,
        discoveryMode,
        wishlistMode:
            raw.wishlistMode === 'only' ||
            raw.wishlistMode === 'hide' ||
            raw.wishlistMode === 'custom' ||
            raw.wishlistMode === 'light' ||
            customFilters.some((f) => raw.wishlistMode === `custom:${f.id}`)
                ? (raw.wishlistMode as WebFilterMode)
                : 'off',
        storeCategories: normalizeAICategories(raw.storeCategories),
        wishlistCategories: normalizeAICategories(raw.wishlistCategories),
        preserveWishlist: raw.preserveWishlist !== false,
        libraryMode:
            raw.libraryMode === 'hide' ||
            raw.libraryMode === 'light' ||
            raw.libraryMode === 'custom' ||
            customFilters.some((f) => raw.libraryMode === `custom:${f.id}`)
                ? (raw.libraryMode as FilterMode)
                : 'off',
        libraryPageDisplay:
            raw.libraryPageDisplay === 'tag' ||
            raw.libraryPageDisplay === 'details' ||
            raw.libraryPageDisplay === 'off'
                ? raw.libraryPageDisplay
                : 'banner',
        libraryFlyoutTags: raw.libraryFlyoutTags !== false,
        preserveOwned: raw.preserveOwned === true,
        autoFillSearch: raw.autoFillSearch !== false,
        showAITags: raw.showAITags !== false,
        showStoreDisclosure: raw.showStoreDisclosure !== false,
        debug: raw.debug === true,
        phrases: normalizePhrases(raw.phrases),
        customFilters,
        filterOrder: Array.isArray(raw.filterOrder)
            ? [
                  ...new Set(
                      raw.filterOrder.filter(
                          (m): m is FilterMode =>
                              m === 'light' ||
                              m === 'custom' ||
                              m === 'hide' ||
                              customFilters.some((f) => m === `custom:${f.id}`),
                      ),
                  ),
              ]
            : [],
        allowedApps: Array.isArray(raw.allowedApps)
            ? [
                  ...new Set(
                      raw.allowedApps.filter(
                          (id): id is number =>
                              typeof id === 'number' &&
                              Number.isSafeInteger(id) &&
                              id > 0 &&
                              id <= 0xffffffff,
                      ),
                  ),
              ].slice(0, 500)
            : [],
    };
}
export function shouldHide(
    settings: Settings,
    appId: number,
    disclosed: boolean | null,
    notes = '',
    classification?: ReturnType<typeof classifyDisclosure>,
): boolean {
    if (disclosed !== true || settings.allowedApps?.includes(appId)) return false;
    if (settings.mode === 'hide') return true;
    if (settings.mode === 'light')
        return (classification ?? classifyDisclosure(notes)).key !== 'light';
    const matchesPhrase = (phrases: string[]) => {
        if (!phrases.length) return false;
        const lower = notes.toLocaleLowerCase();
        return phrases.some((phrase) => lower.includes(phrase.toLocaleLowerCase()));
    };
    if (settings.mode === 'custom') return matchesPhrase(settings.phrases ?? []);
    const filter = settings.customFilters?.find((f) => settings.mode === `custom:${f.id}`);
    if (!filter) return false;
    const terms = matchesPhrase(filter.phrases);
    const categories =
        filter.categories.length > 0 &&
        filter.categories.some((c) =>
            (classification ??= classifyDisclosure(notes)).categories.includes(c),
        );
    return filter.match === 'all'
        ? (filter.phrases.length > 0 || filter.categories.length > 0) &&
              (!filter.phrases.length || terms) &&
              (!filter.categories.length || categories)
        : terms || categories;
}
const PRESETS: { mode: FilterMode; label: string }[] = [
    { mode: 'off', label: 'Show All' },
    { mode: 'light', label: 'Light Usage' },
    { mode: 'custom', label: 'Custom' },
    { mode: 'hide', label: 'Hide Disclosed' },
];
export function availablePresets(settings: Settings) {
    const all = [
        ...PRESETS,
        ...(settings.customFilters ?? []).map((f) => ({
            mode: `custom:${f.id}` as FilterMode,
            label: f.name,
        })),
    ];
    const order = [...new Set(['off', ...(settings.filterOrder ?? []), ...all.map((p) => p.mode)])];
    return order.flatMap((mode) => all.filter((p) => p.mode === mode));
}
export function webPresets(settings: Settings): { mode: WebFilterMode; label: string }[] {
    return [...availablePresets(settings), { mode: 'only', label: 'Show AI types' }];
}
/** Reordering never moves Show All and ignores stale/deleted IDs. */
export function reorderPresets(
    settings: Settings,
    source: FilterMode,
    target: FilterMode,
    side?: 'before' | 'after',
): FilterMode[] {
    const order = availablePresets(settings).map((p) => p.mode);
    const from = order.indexOf(source),
        to = order.indexOf(target);
    if (from > 0 && to > 0 && from !== to) {
        order.splice(from, 1);
        const insertion = side ? order.indexOf(target) + (side === 'after' ? 1 : 0) : to;
        order.splice(insertion, 0, source);
    }
    return order.filter((m) => m !== 'off');
}
export const LIGHT_DESCRIPTION =
    'Allow limited AI assistance, such as translation, localization, concept work, and narrowly scoped development assistance. Block other disclosed AI uses.';
export function presetDescription(mode: WebFilterMode): string {
    return (
        (
            {
                off: 'Show all games, including those with disclosed generative AI use.',
                light: LIGHT_DESCRIPTION,
                custom: 'Block games whose AI disclosure contains any of your saved phrases.',
                hide: 'Block all games with a generative AI disclosure.',
                only: 'Show games that match any selected AI type.',
            } as Record<string, string>
        )[mode] ?? 'Block titles that match this filters rules. Configure in plugin settings.'
    );
}
export function isLightDisclosure(notes: string): boolean {
    return classifyDisclosure(notes).key === 'light';
}
