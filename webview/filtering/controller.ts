import { Settings, shouldHide } from '../../shared/settings';
import { classifyDisclosure, matchesAICategories } from '../../shared/classification';
import { AIContentProvider } from '../steam/provider';
import { detectStoreCards, type StoreCard } from '../steam/surfaces';
import { DisclosureBadges } from '../ui/badges';
import { CarouselPresentation } from '../ui/carousels';
import { SlotPresentation } from '../ui/slots';
import { ReactCarouselPresentation } from '../ui/reactCarousels';
import { ViewportFill } from './viewportFill';
import type { ReviewedApp } from '../../shared/history';

const MARKER = 'data-ai-disclosure-filter-hidden';
const MAX_PENDING = 160;
const MAX_IDLE_RESULTS = 1000;
interface Result {
    value: boolean | null;
    expires: number;
    notes: string;
    classification?: ReturnType<typeof classifyDisclosure>;
}
export class FilterController {
    private observer: MutationObserver;
    private retryTimer?: ReturnType<typeof setTimeout>;
    private tracked = new Map<HTMLElement, number>();
    private cards: StoreCard[] = [];
    private needsDetection = true;
    private location = '';

    private results = new Map<number, Result>();
    private pending = new Set<number>();
    private style: HTMLStyleElement;
    private badges: DisclosureBadges;
    private carousels: CarouselPresentation;
    private slots: SlotPresentation;
    private reactCarousels: ReactCarouselPresentation;
    private viewportFill: ViewportFill;
    private listingPolicy = '';
    private timer?: ReturnType<typeof setTimeout>;
    private stopped = false;
    private settings: Settings = { mode: 'off', debug: false };
    constructor(
        private readonly doc: Document,
        private readonly provider: AIContentProvider,
        private readonly onReview: (
            apps: ReviewedApp[],
            hidden: number,
            checked: number,
            checking: boolean,
            unresolved: number,
            history: ReviewedApp[],
        ) => void = () => {},
    ) {
        this.style = doc.createElement('style');
        this.style.textContent = `[${MARKER}="true"] { display: none !important; }`;
        doc.head.append(this.style);
        this.badges = new DisclosureBadges(doc);
        this.carousels = new CarouselPresentation(doc);
        this.slots = new SlotPresentation(doc);
        this.reactCarousels = new ReactCarouselPresentation(doc);
        this.viewportFill = new ViewportFill(doc);
        this.observer = new MutationObserver(() => {
            this.needsDetection = true;
            this.schedule();
        });
        this.observer.observe(doc.documentElement, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['href', 'class'],
        });
    }
    update(settings: Settings): void {
        const policy = JSON.stringify([
            settings.mode,
            settings.autoFillSearch,
            settings.storeCategories,
            settings.allowedApps,
            settings.phrases,
            settings.customFilters,
        ]);
        if (policy !== this.listingPolicy) {
            this.listingPolicy = policy;
            this.viewportFill.reset();
        }
        this.settings = settings;
        this.apply();
    }
    private schedule(): void {
        if (this.stopped || this.timer) return;
        this.timer = setTimeout(() => {
            this.timer = undefined;
            this.apply();
        }, 100);
    }
    scan(): void {
        this.needsDetection = true;
        this.apply();
    }
    private apply(): void {
        if (this.stopped) return;
        if (this.location !== this.doc.location.href) {
            this.location = this.doc.location.href;
            this.needsDetection = true;
        }
        // Process pending Steam mutations even when a lookup finishes before the observer fires.
        if (this.observer.takeRecords().length) this.needsDetection = true;
        let presentationChanged = this.needsDetection;
        if (this.needsDetection) {
            this.cards = detectStoreCards(this.doc);
            this.needsDetection = false;
        }
        const cards = this.cards;
        const current = new Set(cards.map((card) => card.element));
        const mountedIds = new Set(cards.map((card) => card.appId));
        let idle = this.results.size;
        for (const id of mountedIds) if (this.results.has(id)) idle--;
        if (idle > MAX_IDLE_RESULTS) {
            for (const id of this.results.keys()) {
                if (mountedIds.has(id)) continue;
                this.results.delete(id);
                if (--idle <= MAX_IDLE_RESULTS) break;
            }
        }
        for (const [element] of this.tracked) {
            if (!current.has(element)) {
                if (element.hasAttribute(MARKER)) presentationChanged = true;
                element.removeAttribute(MARKER);
                this.badges.remove(element);

                this.tracked.delete(element);
            }
        }
        const now = Date.now();
        const wishlistPolicy = {
            ...this.settings,
            mode: this.settings.wishlistMode ?? 'off',
        } as const;
        const discoveryPolicy = {
            ...this.settings,
            mode: this.settings.discoveryMode ?? 'off',
        } as const;
        const reviewed = new Map<number, ReviewedApp>();
        const history = new Map<number, ReviewedApp>();
        let hidden = 0,
            checked = 0,
            unresolved = 0,
            checking = false;
        for (const {
            element,
            appId,
            discovery,
            compact,
            wishlisted,
            owned,
            hover,
            wishlist,
        } of cards) {
            if (this.tracked.get(element) !== appId && this.settings.debug)
                console.debug('[AI Filter] detected App ID', appId);
            this.tracked.set(element, appId);
            const cached = this.results.get(appId);
            const fresh = cached && cached.expires > now ? cached : undefined;
            const result = fresh?.value ?? null;
            const policy = wishlist ? wishlistPolicy : discovery ? discoveryPolicy : this.settings;
            const exemptDiscovery =
                discovery &&
                ((this.settings.preserveWishlist !== false && wishlisted) ||
                    (this.settings.preserveOwned === true && owned));
            const hide =
                !hover &&
                !exemptDiscovery &&
                (policy.mode === 'only'
                    ? !matchesAICategories(
                          (wishlist
                              ? this.settings.wishlistCategories
                              : this.settings.storeCategories) ?? [],
                          fresh?.classification,
                      )
                    : shouldHide(policy, appId, result, fresh?.notes, fresh?.classification));
            this.badges.update(
                element,
                appId,
                this.settings.showAITags === false ? false : result,
                fresh?.notes ?? '',
                compact,
                fresh?.classification,
            );
            if (hide !== element.hasAttribute(MARKER)) {
                if (hide) element.setAttribute(MARKER, 'true');
                else element.removeAttribute(MARKER);
                presentationChanged = true;
            }
            if (!fresh && this.pending.size < MAX_PENDING && !this.pending.has(appId)) {
                this.request(appId);
            }
            if (
                fresh?.value === true &&
                (!history.has(appId) || (!discovery && !reviewed.has(appId)))
            ) {
                const metadata = this.provider.getMetadata?.(appId);
                const app = {
                    appId,
                    notes: fresh.notes,
                    ...metadata,
                    hidden: hide,
                    title:
                        metadata?.title ||
                        this.cardTitle(element) ||
                        element.querySelector('img')?.alt ||
                        `App ${appId}`,
                    allowed: this.settings.allowedApps?.includes(appId) ?? false,
                };
                history.set(appId, app);
                if (!discovery) reviewed.set(appId, app);
            }
            if (discovery) continue; // Quick review and counts describe filterable lists only.
            if (hide) hidden++;
            if (!fresh) checking = true;
            else {
                checked++;
                if (result === null) unresolved++;
            }
        }
        if (presentationChanged) {
            this.slots.update();
            this.carousels.update();
            this.reactCarousels.update();
        }
        this.viewportFill.update(
            cards,
            this.settings.autoFillSearch !== false &&
                this.settings.mode !== 'off' &&
                hidden > 0 &&
                !checking &&
                checked > unresolved,
        );
        this.onReview([...reviewed.values()], hidden, checked, checking, unresolved, [
            ...history.values(),
        ]);
        // Retry unresolved/expired results automatically, without caching a queue
        // rejection for the lifetime of the page. Providers enforce HTTP cooldowns.
        if (!this.retryTimer && cards.length)
            this.retryTimer = setTimeout(() => {
                this.retryTimer = undefined;
                this.scan();
            }, 30_100);
    }
    private request(appId: number): void {
        this.pending.add(appId);
        void this.provider
            .hasAIDisclosure(appId)
            .catch(() => null)
            .then((value) => {
                if (this.stopped) return;
                const notes = value === true ? (this.provider.getNotes?.(appId) ?? '') : '';
                this.results.delete(appId);
                this.results.set(appId, {
                    value,
                    notes,
                    classification: value === true ? classifyDisclosure(notes) : undefined,
                    expires: Date.now() + (value === null ? 30_000 : value ? 86400_000 : 21600_000),
                });
                if (this.settings.debug) console.debug('[AI Filter] disclosure', appId, value);
            })
            .finally(() => {
                this.pending.delete(appId);
                this.schedule();
            });
    }
    private cardTitle(element: HTMLElement): string {
        const title = element.querySelector('.StoreSaleWidgetTitle, .title, .P-zVPa2bdmQ-');
        if (!title) return '';
        const text = this.doc.createTreeWalker(title, 4 /* SHOW_TEXT */);
        let name = '';
        while (text.nextNode()) {
            if (!text.currentNode.parentElement?.closest('[data-aif-badge]'))
                name += text.currentNode.nodeValue ?? '';
        }
        return name.trim();
    }
    stop(): void {
        this.stopped = true;
        clearTimeout(this.timer);
        this.observer.disconnect();
        clearTimeout(this.retryTimer);
        this.badges.stop();
        for (const element of this.tracked.keys()) element.removeAttribute(MARKER);
        this.slots.stop();
        this.carousels.stop();
        this.reactCarousels.stop();
        this.viewportFill.stop();
        this.tracked.clear();
        this.cards = [];
        this.results.clear();
        this.style.remove();
    }
}
