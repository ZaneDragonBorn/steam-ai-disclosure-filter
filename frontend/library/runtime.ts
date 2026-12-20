import { ffi, subscribePluginConfig, findModuleExport, findModule } from 'millennium';
import { reconcilePolicy } from '../../webview/config';
import { DisclosureCache } from '../../webview/cache/disclosures';
import { SteamDisclosureProvider } from '../../webview/steam/storeBrowse';
import { LibraryModel, type SelectedOption } from './model';
import type { ReactNode } from 'react';
import type { AICategory } from '../../shared/classification';
import { applyCategoryShortcut, type LibrarySearchStore } from './navigation';
import type { NativeFilter } from './model';

export let nativeSelectedChips:
    | ((
          filter: { GetAllSelectedOptions(): SelectedOption[] },
          group: number,
          onRemove: (filter: unknown, group: number, option: number | string) => void,
      ) => ReactNode)
    | undefined;
export let nativeChipClasses: { SearchFilterInput: string } | undefined;

interface LibraryCollection {
    internalAppFilter?: NativeFilter;
    UpdateAllApps(): void;
    ClearAppCounts(): void;
}
// Steam exposes these stores in both the legacy and chunked Library.
declare global {
    interface Window {
        collectionStore?: {
            m_mapCollectionsFromStorage?: { values(): IterableIterator<LibraryCollection> };
        };
    }
}
export function libraryAppName(id: number) {
    return window.appStore?.GetAppOverviewByAppID(id)?.display_name || `Steam App ${id}`;
}
// Store HTML rejects requests from steamloopback.host. Use the public Steam API here;
// unresolved apps stay visible instead of retrying a cross-origin HTML fallback.
const provider = new SteamDisclosureProvider(null);
// The Library model owns the result cache. This wrapper only coalesces requests.
const cache = new DisclosureCache(provider, () => true, Date.now, 25, 0);
export const libraryModel = new LibraryModel(cache, Date.now, (id) =>
    window.appStore?.GetAppOverviewByAppID(id),
);
const readPolicy = ffi<[], Record<string, unknown>>('filterState');
const libraryPolicyKeys = [
    'libraryMode',
    'libraryPageDisplay',
    'libraryFlyoutTags',
    'showAITags',
    'allowedApps',
    'phrases',
    'customFilters',
    'filterOrder',
] as const;
const removePhrase = ffi<[string], string[]>('removeLibraryPhrase');
let phraseEdits = Promise.resolve();
function isLibrarySearchStore(value: unknown): value is LibrarySearchStore {
    const store = value as Partial<LibrarySearchStore> | undefined;
    return (
        typeof store?.BIsSearchActive === 'function' &&
        typeof store.StartSearchByType === 'function' &&
        typeof store.SetSearchByTypePaneOpen === 'function'
    );
}

export function filterByAICategory(category: AICategory): boolean {
    try {
        const globalStore = (window as Window & { uiStore?: unknown }).uiStore;
        const store = isLibrarySearchStore(globalStore)
            ? globalStore
            : findModuleExport(isLibrarySearchStore);
        const AppFilter = store?.currentAppFilter?.constructor as
            | { FromStorageFormat(stored: Record<string, unknown>): NativeFilter }
            | undefined;
        if (!store || typeof AppFilter?.FromStorageFormat !== 'function') return false;
        return applyCategoryShortcut(
            libraryModel,
            store,
            (stored) => AppFilter.FromStorageFormat(stored),
            category,
        );
    } catch (error) {
        console.warn('[AI Library] Category navigation unavailable', error);
        return false;
    }
}
export function removeLibraryPhrase(phrase: unknown) {
    if (typeof phrase !== 'string') return;
    // Serialize sidebar removals; each backend edit reads the current shared phrase list.
    phraseEdits = phraseEdits
        .then(async () => {
            const phrases = await removePhrase(phrase);
            libraryModel.configure({ ...libraryModel.settings, phrases });
        })
        .catch((error) => console.warn('[AI Library] Could not remove phrase', error));
}

export function startLibrary() {
    nativeChipClasses = findModule(
        (value) =>
            typeof value?.SearchFilterInput === 'string' && typeof value?.FilterTag === 'string',
    );
    // Same exported renderer used for selected Friends, Tags and the sidebar filter chips.
    nativeSelectedChips = findModuleExport(
        (value) =>
            typeof value === 'function' &&
            String(value).includes('GetAllSelectedOptions()') &&
            String(value).includes('.eGroup==') &&
            String(value).includes('.map('),
    );
    // Existing shelves can predate the AppFilter hook. Find the same MobX module used by AppFilter.
    const mobx = findModule(
        (value) =>
            typeof value?.Gn === 'function' &&
            typeof value?.XI === 'function' &&
            typeof value?.sH?.box === 'function',
    );
    libraryModel.sortSignal ??= mobx?.sH.box(0);
    let stopped = false;
    let revision = 0;
    let raw: Record<string, unknown> = {};
    const apply = () => libraryModel.configure(raw);
    const unsubscribe = subscribePluginConfig((key, value) => {
        if (!libraryPolicyKeys.some((setting) => setting === key)) return;
        revision++;
        raw[key] = value;
        apply();
    });
    let pending = false;
    const refresh = async () => {
        if (stopped || pending || document.hidden) return;
        pending = true;
        const before = revision;
        try {
            const snapshot = await readPolicy();
            if (stopped || before !== revision) return;
            const next = reconcilePolicy(raw, snapshot, libraryPolicyKeys);
            if (next) {
                raw = next;
                apply();
            }
        } catch {
            /* Retain the last confirmed policy if Millennium is reloading. */
        } finally {
            pending = false;
        }
    };
    // Settings panels can live in another Steam window, and local setters can miss a broadcast.
    // Reconcile only policy (never history) through the existing local backend snapshot.
    const timer = setInterval(() => void refresh(), 1500);
    const onFocus = () => {
        void refresh();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    void refresh();
    const aiCollections = new WeakSet<LibraryCollection>();
    libraryModel.onRefresh = (completed) => {
        // userCollections is a computed getter that throws before Steam's cloud map is ready.
        // Read the observed map only after initialization; never force that getter during startup.
        const collections = window.collectionStore?.m_mapCollectionsFromStorage;
        if (!collections || typeof collections.values !== 'function') return;
        for (const collection of collections.values()) {
            const filter = collection.internalAppFilter;
            if (!filter?.m_filterSpec) continue;
            try {
                if (!stopped && libraryModel.usesAI(filter)) {
                    if (completed && !libraryModel.hasLookupChanges(filter, completed)) continue;
                    aiCollections.add(collection);
                } else if (!aiCollections.delete(collection)) continue;
                collection.ClearAppCounts?.();
                collection.UpdateAllApps?.();
            } catch (error) {
                console.warn(
                    '[AI Library] Collection refresh unavailable; leaving native state intact',
                    error,
                );
            }
        }
    };
    return () => {
        stopped = true;
        clearInterval(timer);
        window.removeEventListener('focus', onFocus);
        document.removeEventListener('visibilitychange', onFocus);
        unsubscribe();
        libraryModel.stop();
        cache.stop();
        provider.cancel();
    };
}
