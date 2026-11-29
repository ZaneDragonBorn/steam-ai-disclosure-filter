import type { StoreCard } from '../steam/surfaces';

// Steam's item browser renders this results column and its Show More control.
const CATEGORY_RESULTS = '.AtwSCnEe4FE-';
const CATEGORY_MORE = '._1sCZkpPvEB8-';
const MAX_PAGES = 6;
const LOAD_DELAY = 600;
const SCROLL_PAUSE = 300;
const NO_PROGRESS_RETRY = 5000;
const HIDDEN_CARD = 'data-ai-disclosure-filter-hidden';

interface Progress {
    pages: number;
    last?: HTMLElement;
    count: number;
    gesture: number;
    requestedAt: number;
}

/** Ask Steam to append its own results after the previous batch has been checked. */
export class ViewportFill {
    private timer?: ReturnType<typeof setTimeout>;
    private progress = new WeakMap<HTMLElement, Progress>();
    private cards: readonly StoreCard[] = [];
    private ready = false;
    private query = '';
    private gesture = 0;
    private lastScrollAt = -Infinity;
    private lastScrollTop: number;

    constructor(
        private readonly doc: Document,
        private readonly delay = LOAD_DELAY,
        private readonly now = Date.now,
    ) {
        this.lastScrollTop = doc.scrollingElement?.scrollTop ?? 0;
        doc.addEventListener('scroll', this.onScroll, { passive: true, capture: true });
        doc.addEventListener('wheel', this.onWheel, { passive: true });
        doc.addEventListener('visibilitychange', this.schedule);
        doc.defaultView?.addEventListener('resize', this.schedule);
    }

    update(cards: readonly StoreCard[], ready: boolean) {
        this.cards = cards;
        this.ready = ready;
        if (ready) this.schedule();
        else {
            clearTimeout(this.timer);
            this.timer = undefined;
        }
    }

    reset() {
        this.progress = new WeakMap();
    }

    private onScroll = (event: Event) => {
        if (!event.isTrusted || event.target !== this.doc) return;
        const top = this.doc.scrollingElement?.scrollTop ?? 0;
        const previous = this.lastScrollTop;
        this.lastScrollTop = top;
        if (top > previous) this.resumeAfterScroll();
        else this.schedule();
    };

    private onWheel = (event: WheelEvent) => {
        // Also handle downward input at the end of a list that cannot scroll any farther.
        const target = event.target as Element | null;
        if (
            !event.isTrusted ||
            event.deltaY <= 0 ||
            target?.closest?.(
                '[data-aif-panel], #additional_search_options, .-hv44tztogk-, ._1tOSyFfIWM42bIEwzvMp8v',
            )
        )
            return;
        this.resumeAfterScroll();
    };

    private resumeAfterScroll() {
        const now = this.now();
        if (now - this.lastScrollAt >= SCROLL_PAUSE) this.gesture++;
        this.lastScrollAt = now;
        this.schedule();
    }

    private schedule = () => {
        this.scheduleAfter(this.delay);
    };

    private scheduleAfter(delay: number) {
        if (!this.ready || this.timer || this.doc.hidden) return;
        this.timer = setTimeout(() => {
            this.timer = undefined;
            this.fill();
        }, delay);
    }

    private fill() {
        const win = this.doc.defaultView;
        if (!this.ready || !win || this.doc.hidden) return;
        const url = new URL(this.doc.location.href);
        // Category Show More updates offset. It is progress within the same query.
        for (const key of ['offset', 'start', 'page', 'force_infinite'])
            url.searchParams.delete(key);
        url.searchParams.sort();
        const query = url.pathname + url.search;
        if (query !== this.query) {
            this.query = query;
            this.reset();
        }
        const results = new Map<HTMLElement, HTMLElement[]>();
        const search = /^\/search\/?$/.test(url.pathname)
            ? this.doc.getElementById('search_resultsRows')
            : null;
        if (search) results.set(search, []);
        for (const card of this.cards) {
            if (card.discovery || card.wishlist || card.hover) continue;
            const root = search ?? card.element.closest<HTMLElement>(CATEGORY_RESULTS);
            if (!root?.contains(card.element)) continue;
            const rows = results.get(root) ?? [];
            rows.push(card.element);
            results.set(root, rows);
        }

        for (const [root, cards] of results) {
            if (!cards.some((card) => card.hasAttribute(HIDDEN_CARD))) continue;
            const bounds = root.getBoundingClientRect();
            if (!bounds.width || bounds.top >= win.innerHeight || bounds.bottom < 0) continue;
            const rows =
                root === search
                    ? [...root.querySelectorAll<HTMLElement>('a.search_result_row')]
                    : cards;
            // Ignore wrapper height. Steam can stretch the results column to the sidebar.
            const full = rows.some((row) => {
                if (row.hasAttribute(HIDDEN_CARD)) return false;
                const rect = row.getBoundingClientRect();
                return rect.height > 0 && rect.bottom >= win.innerHeight - 1;
            });
            if (full) {
                this.progress.delete(root);
                continue;
            }
            const state = this.progress.get(root);
            const last = rows[rows.length - 1];
            const now = this.now();
            const newGesture = state?.gesture !== this.gesture;
            const pages = state && !newGesture ? state.pages : 0;
            if (state && state.last === last && state.count === rows.length) {
                if (!newGesture) continue;
                const wait = NO_PROGRESS_RETRY - (now - state.requestedAt);
                if (wait > 0) {
                    this.scheduleAfter(wait);
                    continue;
                }
            }
            if (pages >= MAX_PAGES) continue;
            if (!this.request(root, root === search)) continue;
            this.progress.set(root, {
                pages: pages + 1,
                count: rows.length,
                last,
                gesture: this.gesture,
                requestedAt: now,
            });
            // One native load per pass. The next set of rows wakes the observer.
            break;
        }
    }

    private request(root: HTMLElement, search: boolean): boolean {
        const win = this.doc.defaultView!;
        if (search) {
            const infinite = this.doc.querySelector<HTMLInputElement>('#force_infinite');
            const loading = this.doc.getElementById('search_results_loading');
            if (
                infinite?.value !== '1' ||
                !loading ||
                win.getComputedStyle(loading).display !== 'none'
            )
                return false;
            // The native controller listens on document and handles its own page and request state.
            const event = this.doc.createEvent('Event');
            event.initEvent('scroll', false, false);
            this.doc.dispatchEvent(event);
            return true;
        }
        const more = root.querySelector<HTMLElement>(CATEGORY_MORE);
        if (
            !more ||
            more.matches(':disabled,[aria-disabled=true]') ||
            !more.getClientRects().length
        )
            return false;
        more.click();
        return true;
    }

    stop() {
        this.update([], false);
        this.doc.removeEventListener('scroll', this.onScroll, true);
        this.doc.removeEventListener('wheel', this.onWheel);
        this.doc.removeEventListener('visibilitychange', this.schedule);
        this.doc.defaultView?.removeEventListener('resize', this.schedule);
    }
}
