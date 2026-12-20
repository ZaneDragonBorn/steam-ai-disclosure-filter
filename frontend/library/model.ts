import {
    normalizeSettings,
    availablePresets,
    shouldHide,
    type FilterMode,
    type Settings,
} from '../../shared/settings';
import type { AIContentProvider } from '../../webview/steam/provider';
import { validAppId } from '../../webview/steam/provider';
import { AI_SORT, disclosureRank, SORT_SECTIONS } from './sorting';
import {
    AI_CATEGORIES,
    classifyDisclosure,
    matchesAICategories,
    normalizeAICategories,
    type AICategory,
} from '../../shared/classification';
export type LibraryMode = FilterMode | 'only';

/** Observed Steam Library AppFilter, November 2026. Only our namespaced fields are added. */
export interface NativeFilter {
    m_filterSpec: Record<string, unknown>;
    MatchesImpl?(app: LibraryApp): boolean;
    MatchesScoredImpl?(app: LibraryApp): number;
}
interface LibraryApp {
    appid: number;
    BIsModOrShortcut?: () => boolean;
}
export interface LibraryDisclosure {
    disclosed: boolean | null;
    notes: string;
    expires: number;
    classification?: ReturnType<typeof classifyDisclosure>;
}
const MAX_RESULTS = 20_000;
const MAX_PENDING = 160;
const LOOKUP_REFRESH_MS = 450;
const MODE = '_aiDisclosureMode';
const REVISION = '_aiDisclosureRevision';
const CATEGORIES = '_aiOnlyCategories';
export const AI_CATEGORY_GROUP = 4278600;
// UI-only group: never added to Steam's stored filterGroups or store tag queries.
export const AI_FILTER_GROUP = 0x414946;
export interface SelectedOption {
    eGroup: number;
    option: number | string;
    name: string;
}

export function restoreFilterSpec(input: Record<string, unknown> | undefined) {
    // Keep saved custom-mode IDs even if a filter was temporarily deleted. Unknown modes allow games.
    return {
        [MODE]: typeof input?.[MODE] === 'string' ? input[MODE] : undefined,
        [CATEGORIES]: normalizeAICategories(input?.[CATEGORIES]),
        [REVISION]: 0,
    };
}
export function storedFilterSpec(input: Record<string, unknown>) {
    const result = { ...input };
    delete result[REVISION];
    if (CATEGORIES in result) result[CATEGORIES] = normalizeAICategories(result[CATEGORIES]);
    if (typeof result[MODE] !== 'string') delete result[MODE];
    return result;
}

/** Shared by native search and dynamic collections. No ownership, hidden-game or collection writes. */
export class LibraryModel {
    settings: Settings = normalizeSettings({});
    private stopped = false;
    private results = new Map<number, LibraryDisclosure>();
    private pending = new Map<number, Promise<void>>();
    private filters = new Set<NativeFilter>();
    private scopedApps = new WeakMap<NativeFilter, Map<number, boolean>>();
    private listeners = new Set<() => void>();
    private expandedExceptions = new WeakSet<NativeFilter>();
    private menuWidths = new WeakMap<NativeFilter, number>();
    sortSignal?: { get(): number; set(value: number): void };
    private version = 0;
    private timer?: ReturnType<typeof setTimeout>;
    private lookupTimer?: ReturnType<typeof setTimeout>;
    private completed = new Set<number>();
    private policyChanged = false;
    private action: (callback: () => void) => void = (callback) => callback();
    onRefresh: (completed?: ReadonlySet<number>) => void = () => {};
    constructor(
        private provider: AIContentProvider,
        private now = Date.now,
        private appOverview?: (id: number) => LibraryApp | null | undefined,
    ) {}
    snapshot = () => this.version;
    exceptionsOpen(filter: NativeFilter) {
        return this.expandedExceptions.has(filter);
    }
    menuWidth(filter: NativeFilter) {
        return this.menuWidths.get(filter) ?? 560;
    }
    toggleExceptions(filter: NativeFilter, width?: number) {
        if (this.expandedExceptions.has(filter)) this.expandedExceptions.delete(filter);
        else {
            if (width && Number.isFinite(width) && width >= 320) this.menuWidths.set(filter, width);
            this.expandedExceptions.add(filter);
        }
        this.publish();
    }
    subscribe = (listener: () => void) => {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    };
    configure(raw: Record<string, unknown>) {
        const previous = this.settings;
        const next = normalizeSettings(raw);
        this.settings = next;
        const filterKeys = ['libraryMode', 'allowedApps', 'phrases', 'customFilters'] as const;
        if (filterKeys.some((key) => JSON.stringify(previous[key]) !== JSON.stringify(next[key]))) {
            this.invalidate();
        } else if (
            previous.libraryPageDisplay !== next.libraryPageDisplay ||
            previous.libraryFlyoutTags !== next.libraryFlyoutTags ||
            previous.showAITags !== next.showAITags ||
            JSON.stringify(previous.filterOrder) !== JSON.stringify(next.filterOrder)
        ) {
            this.version++;
            for (const listener of this.listeners) listener();
        }
    }
    restore(
        input: Record<string, unknown> | undefined,
        action?: (callback: () => void) => void,
        createSortSignal?: () => LibraryModel['sortSignal'],
    ) {
        if (action) this.action = action;
        this.sortSignal ??= createSortSignal?.();
        return restoreFilterSpec(input);
    }
    track(filter: NativeFilter) {
        if (!filter?.m_filterSpec) return;
        this.filters.add(filter);
        if (this.filters.size > 256) this.filters.delete(this.filters.values().next().value!);
    }
    mode(filter: NativeFilter): LibraryMode {
        const mode = filter.m_filterSpec[MODE];
        return typeof mode === 'string'
            ? (mode as LibraryMode)
            : (this.settings.libraryMode ?? 'off');
    }
    categories(filter: NativeFilter) {
        return normalizeAICategories(filter.m_filterSpec[CATEGORIES]);
    }
    selectCategories(filter: NativeFilter, categories: AICategory[]) {
        this.track(filter);
        this.action(() => {
            filter.m_filterSpec[MODE] = 'only';
            filter.m_filterSpec[CATEGORIES] = normalizeAICategories(categories);
        });
        this.publish();
    }
    toggleCategory(filter: NativeFilter, category: string) {
        if (!AI_CATEGORIES.some((value) => value.key === category)) return;
        const selected = this.categories(filter);
        this.selectCategories(
            filter,
            selected.includes(category as AICategory)
                ? selected.filter((value) => value !== category)
                : [...selected, category as AICategory],
        );
    }
    selectedOptions(filter: NativeFilter, native: SelectedOption[]): SelectedOption[] {
        this.track(filter);
        void filter.m_filterSpec[REVISION];
        const mode = this.mode(filter);
        if (this.stopped || !this.usesAI(filter)) return native;
        if (mode === 'only')
            return [
                ...native,
                ...this.categories(filter).map((key) => ({
                    eGroup: AI_CATEGORY_GROUP,
                    option: key,
                    name: `Only ${AI_CATEGORIES.find((category) => category.key === key)!.label}`,
                })),
            ];
        const preset = availablePresets(this.settings).find((p) => p.mode === mode);
        return !preset
            ? native
            : [
                  ...native,
                  ...(mode !== 'custom'
                      ? [
                            {
                                eGroup: AI_FILTER_GROUP,
                                option: 0,
                                name: `Generative AI: ${preset.label}`,
                            },
                        ]
                      : []),
                  ...(mode === 'custom'
                      ? (this.settings.phrases ?? []).map((phrase) => ({
                            eGroup: AI_FILTER_GROUP,
                            option: phrase,
                            name: `AI phrase: ${phrase}`,
                        }))
                      : []),
              ];
    }
    tooltip(filter: NativeFilter, native: string[]) {
        return [...native, ...this.selectedOptions(filter, []).map((option) => option.name)];
    }
    sortOptions<T extends { data: number; label: unknown }>(native: T[]) {
        return [...native, { data: AI_SORT, label: 'AI Usage' }];
    }
    private observeSort() {
        if (this.sortSignal) void this.sortSignal.get();
        else for (const filter of this.filters) void filter.m_filterSpec[REVISION];
    }
    sortComparator<T extends { appid: number }>(mode: number, fallback: (a: T, b: T) => number) {
        if (mode !== AI_SORT) return fallback;
        this.observeSort();
        return (a: T, b: T) => {
            this.observeSort();
            if (this.stopped) return fallback(a, b);
            void this.request(a.appid);
            void this.request(b.appid);
            return (
                disclosureRank(this.get(a.appid), this.now()) -
                    disclosureRank(this.get(b.appid), this.now()) || fallback(a, b)
            );
        };
    }
    sortSection(app: { appid: number }) {
        this.observeSort();
        void this.request(app.appid);
        return SORT_SECTIONS[disclosureRank(this.get(app.appid), this.now())];
    }
    storedSpec(input: Record<string, unknown>) {
        const result = storedFilterSpec(input);
        if (result[MODE] === undefined && this.settings.libraryMode !== 'off')
            result[MODE] = this.settings.libraryMode;
        return result;
    }
    select(filter: NativeFilter, mode: LibraryMode) {
        this.track(filter);
        this.action(() => {
            filter.m_filterSpec[MODE] = mode;
        });
        this.publish();
    }
    reset(filter: NativeFilter) {
        if (filter?.m_filterSpec)
            this.action(() => {
                filter.m_filterSpec[MODE] = 'off';
                filter.m_filterSpec[CATEGORIES] = [];
            });
        this.publish();
    }
    isEmpty(filter: NativeFilter) {
        if (!filter?.m_filterSpec) return true;
        this.track(filter);
        void filter.m_filterSpec[REVISION];
        return this.stopped || !this.usesAI(filter);
    }
    usesAI(filter: NativeFilter) {
        const mode = this.mode(filter);
        if (mode === 'off') return false;
        if (mode === 'custom') return !!this.settings.phrases?.length;
        if (mode === 'only') return !!this.categories(filter).length;
        return (
            mode === 'light' ||
            mode === 'hide' ||
            !!this.settings.customFilters?.some((filter) => mode === `custom:${filter.id}`)
        );
    }
    isEmptyDraft(filter: NativeFilter) {
        const mode = this.mode(filter);
        return (mode === 'custom' || mode === 'only') && !this.usesAI(filter);
    }
    hasLookupChanges(filter: NativeFilter, completed: ReadonlySet<number>) {
        const apps = this.scopedApps.get(filter);
        if (apps) for (const id of completed) if (apps.has(id)) return true;
        return false;
    }
    get(appId: number): LibraryDisclosure | undefined {
        return this.results.get(appId);
    }
    blockedAppIds(filter: NativeFilter, limit = 50) {
        const mode = this.mode(filter);
        const apps = this.scopedApps.get(filter);
        if (!apps || mode === 'only' || this.isEmpty(filter)) return [];
        const policy = { ...this.settings, mode };
        const now = this.now();
        const blocked: number[] = [];
        for (const [id, scored] of apps) {
            const entry = this.results.get(id);
            if (
                !entry ||
                entry.expires <= now ||
                !shouldHide(policy, id, entry.disclosed, entry.notes, entry.classification)
            )
                continue;
            const app = this.appOverview?.(id);
            if (scored && filter.MatchesScoredImpl && (!app || !filter.MatchesScoredImpl(app)))
                continue;
            if (!scored && filter.MatchesImpl && (!app || !filter.MatchesImpl(app))) continue;
            blocked.push(id);
            if (blocked.length >= limit) break;
        }
        return blocked;
    }
    request(appId: number): Promise<void> {
        if (this.stopped || !validAppId(appId)) return Promise.resolve();
        const known = this.results.get(appId);
        if (known && known.expires > this.now()) return Promise.resolve();
        const existing = this.pending.get(appId);
        if (existing) return existing;
        if (this.pending.size >= MAX_PENDING) return Promise.resolve();
        const task = Promise.resolve()
            .then(() => this.provider.hasAIDisclosure(appId))
            .catch(() => null)
            .then((value) => {
                if (this.stopped) return;
                const notes = value === true ? (this.provider.getNotes?.(appId) ?? '') : '';
                this.results.delete(appId);
                this.results.set(appId, {
                    disclosed: value,
                    notes,
                    classification: value === true ? classifyDisclosure(notes) : undefined,
                    expires:
                        this.now() + (value === null ? 30_000 : value ? 86_400_000 : 21_600_000),
                });
                // Library evaluation touches many owned apps at once; use a larger bounded session cache.
                if (this.results.size > MAX_RESULTS)
                    this.results.delete(this.results.keys().next().value!);
                this.invalidate(appId);
            })
            .finally(() => {
                this.pending.delete(appId);
            });
        this.pending.set(appId, task);
        return task;
    }
    matches(filter: NativeFilter, app: LibraryApp, scored = false): boolean {
        if (this.stopped) return true;
        const spec = filter?.m_filterSpec;
        if (!spec) return true;
        void spec[REVISION];
        const mode = this.mode(filter);
        if (mode === 'off') return true;
        const categories = mode === 'only' ? (spec[CATEGORIES] as AICategory[]) : undefined;
        if (mode === 'only' ? !categories?.length : !this.usesAI(filter)) return true;
        if (!validAppId(app?.appid) || app.BIsModOrShortcut?.()) return mode !== 'only';
        let apps = this.scopedApps.get(filter);
        if (!apps) {
            this.track(filter);
            this.scopedApps.set(filter, (apps = new Map()));
        }
        apps.set(app.appid, scored);
        if (apps.size > MAX_RESULTS) apps.delete(apps.keys().next().value!);
        const entry = this.results.get(app.appid);
        if (!entry || entry.expires <= this.now()) {
            if (!this.pending.has(app.appid) && this.pending.size < MAX_PENDING)
                void this.request(app.appid);
            return mode !== 'only';
        }
        if (mode === 'only') {
            return (
                entry.disclosed === true && matchesAICategories(categories!, entry.classification)
            );
        }
        return !shouldHide(
            { ...this.settings, mode },
            app.appid,
            entry.disclosed,
            entry.notes,
            entry.classification,
        );
    }
    private invalidate(appId?: number) {
        if (this.stopped) return;
        if (appId === undefined) {
            this.policyChanged = true;
            this.timer ??= setTimeout(this.flush, 100);
        } else {
            this.completed.add(appId);
            // Let network batches settle together before Steam rebuilds search and collections.
            this.lookupTimer ??= setTimeout(this.flush, LOOKUP_REFRESH_MS);
        }
    }
    private flush = () => {
        clearTimeout(this.timer);
        clearTimeout(this.lookupTimer);
        this.timer = this.lookupTimer = undefined;
        if (this.stopped) return;
        const completed = this.policyChanged ? undefined : this.completed;
        this.completed = new Set();
        this.policyChanged = false;
        this.action(() => {
            if (this.sortSignal) this.sortSignal.set(this.sortSignal.get() + 1);
            for (const filter of this.filters)
                if (!completed || this.hasLookupChanges(filter, completed))
                    filter.m_filterSpec[REVISION] = Number(filter.m_filterSpec[REVISION] ?? 0) + 1;
            this.refreshCollections(completed);
        });
        this.publish();
    };
    private publish() {
        this.version++;
        for (const listener of this.listeners) listener();
    }
    private refreshCollections(completed?: ReadonlySet<number>) {
        try {
            this.onRefresh(completed);
        } catch (error) {
            console.warn('[AI Library] Native collections not ready', error);
        }
    }
    stop() {
        this.stopped = true;
        clearTimeout(this.timer);
        clearTimeout(this.lookupTimer);
        this.action(() => {
            if (this.sortSignal) this.sortSignal.set(this.sortSignal.get() + 1);
            for (const filter of this.filters)
                filter.m_filterSpec[REVISION] = Number(filter.m_filterSpec[REVISION] ?? 0) + 1;
            this.refreshCollections();
        });
        this.filters.clear();
        this.results.clear();
        this.completed.clear();
        this.scopedApps = new WeakMap();
        this.listeners.clear();
    }
}
