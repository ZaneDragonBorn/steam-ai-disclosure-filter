const POLICY_KEYS = [
    'defaultMode',
    'discoveryMode',
    'wishlistMode',
    'storeCategories',
    'wishlistCategories',
    'libraryMode',
    'libraryPageDisplay',
    'libraryFlyoutTags',
    'preserveWishlist',
    'preserveOwned',
    'autoFillSearch',
    'showAITags',
    'showStoreDisclosure',
    'allowedApps',
    'phrases',
    'customFilters',
    'filterOrder',
    'debug',
] as const;
/** Reconcile a missed config broadcast without resetting a view's current slider.
 * Only a changed default changes that selection. History is never transported. */
export function reconcilePolicy(
    current: Record<string, unknown>,
    snapshot: Record<string, unknown>,
    keys: readonly (typeof POLICY_KEYS)[number][] = POLICY_KEYS,
): Record<string, unknown> | null {
    if (!keys.some((key) => JSON.stringify(current[key]) !== JSON.stringify(snapshot[key])))
        return null;
    const next = { ...current };
    for (const key of keys) next[key] = snapshot[key];
    if (keys.includes('defaultMode') && current.defaultMode !== snapshot.defaultMode)
        next.mode = snapshot.defaultMode ?? 'off';
    return next;
}
