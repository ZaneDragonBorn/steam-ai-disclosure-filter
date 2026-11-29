import type { AICategory } from '../../shared/classification';
import type { LibraryModel, NativeFilter } from './model';

export interface LibrarySearchStore {
    currentAppFilter: NativeFilter & { ToStorageFormat(): Record<string, unknown> };
    BIsSearchActive(): boolean;
    StartSearchByType(filter: NativeFilter): void;
    SetSearchByTypePaneOpen(open: boolean): void;
}

/** Start a native search instead of changing the user's saved collection filter. */
export function applyCategoryShortcut(
    model: LibraryModel,
    store: LibrarySearchStore,
    clone: (stored: Record<string, unknown>) => NativeFilter,
    category: AICategory,
) {
    const searching = store.BIsSearchActive();
    const current = store.currentAppFilter;
    if (!current?.m_filterSpec) return false;
    const filter = searching ? current : clone(current.ToStorageFormat());
    model.selectCategories(filter, [category]);
    if (!searching) store.StartSearchByType(filter);
    store.SetSearchByTypePaneOpen(true);
    return true;
}
