import { pluginConfig, subscribePluginConfig } from 'millennium';
import { normalizeSettings, type Settings } from '../shared/settings';
import { DisclosureCache } from './cache/disclosures';
import { FilterController } from './filtering/controller';
import { SteamDisclosureProvider } from './steam/storeBrowse';
import { isSupportedStore, filterHosts } from './steam/surfaces';
import { SidebarUI } from './ui/sidebar';
import { detectedApps } from '../shared/history';
import { reconcilePolicy } from './config';
import { appIdFromURL } from './steam/provider';
import { StorePageDisclosure } from './ui/storePage';
import { managePageLifecycle, monitorStoreBackend } from './lifecycle';
import { WishlistUI } from './ui/wishlist';

export default async function main() {
    if (location.origin !== 'https://store.steampowered.com') return;
    if (document.readyState === 'loading')
        await new Promise<void>((resolve) =>
            document.addEventListener('DOMContentLoaded', () => resolve(), { once: true }),
        );
    managePageLifecycle(window, () =>
        monitorStoreBackend(() => backend.filterState(), startStoreView),
    );
}

function startStoreView(snapshot: Record<string, unknown>) {
    let raw = { ...snapshot, mode: snapshot.defaultMode ?? 'off' } as Record<string, unknown>;
    let stopped = false;
    let revision = 0;
    let historyTimer: ReturnType<typeof setTimeout> | undefined;
    let historySignature = '';
    let historyPending: import('../shared/history').ReviewedApp[] = [];
    const provider = new SteamDisclosureProvider();
    const cache = new DisclosureCache(
        provider,
        () => !stopped && (isSupportedStore(location.href) || appIdFromURL(location.href) !== null),
    );
    const storePage = new StorePageDisclosure(document, cache);
    let writes: Promise<void> = Promise.resolve();
    const pendingSelections = new Map<keyof Settings, Partial<Settings>>();
    const saveSettings = (patch: Partial<Settings>) => {
        revision++; // A pending local save supersedes an older lease response.
        const selectionKey = (
            [
                'mode',
                'wishlistMode',
                'storeCategories',
                'wishlistCategories',
                'autoFillSearch',
            ] as const
        ).find((key) => key in patch);
        if (selectionKey) pendingSelections.set(selectionKey, patch);
        const task = writes
            .catch(() => {})
            .then(async () => {
                if (stopped) throw new Error('Plugin stopped');
                const validated = normalizeSettings({ ...raw, ...patch });
                for (const key of Object.keys(patch) as (keyof typeof validated)[]) {
                    await pluginConfig.set(key, validated[key] as never);
                    raw[key] = validated[key];
                }
                revision++;
                if (!selectionKey) update();
            });
        const settled = task.finally(() => {
            if (selectionKey && pendingSelections.get(selectionKey) === patch) {
                pendingSelections.delete(selectionKey);
                update();
            }
        });
        writes = settled;
        if (selectionKey) update();
        return settled;
    };
    const wishlist = new WishlistUI(document, saveSettings);
    const sidebar = new SidebarUI(document, saveSettings, filterHosts, () => {
        void refreshFilters();
    });
    const controller = new FilterController(
        document,
        cache,
        (apps, hidden, checked, checking, unresolved, history) => {
            sidebar.review(apps, hidden, checking, unresolved);
            if (raw.debug === true)
                console.debug('[AI Filter] Listing status', {
                    hidden,
                    checked,
                    checking,
                    unresolved,
                });
            if (history.length) {
                historyPending = history.slice(0, 300);
                if (!historyTimer)
                    historyTimer = setTimeout(() => {
                        historyTimer = undefined;
                        const pending = historyPending;
                        const next = JSON.stringify(pending);
                        if (next === historySignature) return;
                        historySignature = next;
                        // Lua's table annotation covers both keyed tables and arrays.
                        const payload = pending as unknown as Record<string, unknown>;
                        void backend.recordDetected(payload).catch((error) => {
                            if (historySignature === next) historySignature = '';
                            console.warn('[AI Filter] Could not save review history', error);
                        });
                    }, 750);
            }
        },
    );
    const update = () => {
        if (stopped) return;
        const settings = normalizeSettings(Object.assign({}, raw, ...pendingSelections.values()));
        sidebar.update(settings);
        wishlist.update(settings);
        controller.update(settings);
        storePage.update(settings);
    };
    const refreshFilters = async () => {
        const before = revision;
        try {
            const latest = await pluginConfig.getAll<Record<string, unknown>>();
            if (stopped) return;
            const history = raw.detectedApps;
            raw = before === revision ? latest : { ...latest, ...raw };
            raw.mode = raw.mode ?? raw.defaultMode ?? 'off';
            if (history !== raw.detectedApps) sidebar.history(detectedApps(raw.detectedApps));
            update();
        } catch (error) {
            console.warn('[AI Filter] Could not refresh filters', error);
        }
    };
    const unsubscribe = subscribePluginConfig((key, value) => {
        if (stopped) return;
        revision++;
        raw[key] = value;
        if (key === 'defaultMode') raw.mode = value;
        if (key === 'detectedApps') sidebar.history(detectedApps(value));
        else update();
    });
    const stop = () => {
        if (stopped) return;
        stopped = true;
        unsubscribe();
        cache.stop();
        provider.cancel();
        controller.stop();
        sidebar.stop();
        wishlist.stop();
        storePage.stop();
        clearTimeout(historyTimer);
        window.removeEventListener('popstate', update);
    };
    window.addEventListener('popstate', update);
    update();
    void pluginConfig
        .getAll<Record<string, unknown>>()
        .then((initial) => {
            if (stopped || 'detectedApps' in raw) return;
            raw.detectedApps = initial.detectedApps;
            sidebar.history(detectedApps(initial.detectedApps));
        })
        .catch(() => {});
    return {
        revision: () => revision,
        reconcile(latest: Record<string, unknown>) {
            const next = reconcilePolicy(raw, latest);
            if (!next) return;
            raw = next;
            revision++;
            update();
        },
        stop,
    };
}
