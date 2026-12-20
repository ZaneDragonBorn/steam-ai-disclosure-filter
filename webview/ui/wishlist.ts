import {
    webPresets,
    normalizeSettings,
    presetDescription,
    Settings,
    WebFilterMode,
} from '../../shared/settings';
import { wishlistOptions, wishlistActiveFilters, WISHLIST_FILTER_CHIP } from '../steam/wishlist';
import { createCustomPhrases, renderCustomPhrases } from './customPhrases';
import {
    categoryChips,
    createCategoryOptions,
    renderCategoryOptions,
    renderFilterChips,
} from './categoryOptions';

/** Additive native-form controls; Steam retains its filters, tags and handlers. */
export class WishlistUI {
    private sections = new Map<HTMLFormElement, HTMLElement>();
    private settings: Settings = normalizeSettings({});
    private observer: MutationObserver;
    private chipHost?: HTMLElement;
    private style: HTMLStyleElement;
    private serial = 0;
    private stopped = false;
    private timer?: ReturnType<typeof setTimeout>;
    constructor(
        private readonly doc: Document,
        private readonly save: (patch: Partial<Settings>) => Promise<void>,
    ) {
        this.style = doc.createElement('style');
        this.style.textContent = `
[data-aif-wishlist-options] .aif-category-options[hidden]{display:none}
[data-aif-wishlist-options] .aif-category-options{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,105px),1fr));gap:2px 6px;margin-top:5px}
[data-aif-wishlist-options] .aif-category-options label{display:flex;align-items:flex-start;gap:4px;line-height:1.35;cursor:pointer}
[data-aif-wishlist-options] .aif-category-options input{margin:2px 0 0;accent-color:#1a9fff}
[data-aif-wishlist-options] .aif-custom{margin-top:8px;font-size:12px}
[data-aif-wishlist-options] .aif-custom textarea{display:block;width:100%;box-sizing:border-box;margin:4px 0;padding:5px 7px;background:#2b3038;color:#eee;border:1px solid #666b74;border-radius:2px;font:inherit;resize:vertical}
[data-aif-wishlist-options] .aif-custom button{padding:4px 8px;background:#525862;color:#eee;border:0;border-radius:2px;font:inherit;cursor:pointer}
[data-aif-wishlist-options] .aif-custom button:hover{background:#666d78}
`;
        doc.head.append(this.style);
        this.observer = new MutationObserver((records) => {
            if (
                records.every((record) =>
                    (record.target as Element).closest?.(
                        '[data-aif-wishlist-options],[data-aif-wishlist-active]',
                    ),
                )
            )
                return;
            if (!this.timer)
                this.timer = setTimeout(() => {
                    this.timer = undefined;
                    this.mount();
                }, 100);
        });
        this.observer.observe(doc.documentElement, { childList: true, subtree: true });
    }
    update(settings: Settings): void {
        this.settings = settings;
        this.mount();
    }
    private choose(mode: WebFilterMode): void {
        if (mode === (this.settings.wishlistMode ?? 'off')) return;
        this.commit({ wishlistMode: mode });
    }
    private commit(patch: Partial<Settings>): void {
        void this.save(patch).catch(() => {
            if (this.stopped) return;
            this.mount();
            for (const section of this.sections.values())
                section.querySelector('.aif-wishlist-error')!.textContent =
                    'Could not save. Please retry.';
        });
    }
    private mount(): void {
        if (this.stopped) return;
        this.renderActiveFilter();
        const forms = wishlistOptions(this.doc);
        for (const [form, section] of this.sections)
            if (!forms.includes(form) || !form.contains(section)) {
                section.remove();
                this.sections.delete(form);
            }
        for (const form of forms) {
            let section = this.sections.get(form);
            if (!section) {
                section = this.doc.createElement('section');
                section.className = form.querySelector('section')?.className ?? 'Focusable';
                section.setAttribute('data-aif-wishlist-options', '');
                section.style.cssText = 'min-width:0;align-self:start';
                const heading = this.doc.createElement('h3');
                heading.textContent = 'Generative AI Filter';
                const row = this.doc.createElement('div');
                row.style.cssText = 'display:flex;align-items:center;gap:8px';
                const slider = this.doc.createElement('input');
                slider.type = 'range';
                slider.min = '0';
                slider.step = '1';
                slider.className =
                    form.querySelector('input[type=range]')?.className ?? 'Focusable';
                slider.setAttribute('aria-label', 'Generative AI filter');
                slider.style.cssText = 'display:block;width:100%;min-width:0;accent-color:#1a9fff';
                const ticks = this.doc.createElement('datalist');
                ticks.id = `aif-wishlist-stops-${++this.serial}`;
                slider.setAttribute('list', ticks.id);
                const select = () => {
                    const index = Number(slider.value),
                        preset = webPresets(this.settings)[index];
                    if (preset) {
                        this.renderSelection(section!, index);
                        this.choose(preset.mode);
                    }
                };
                slider.addEventListener('input', select);
                slider.addEventListener('change', select);
                row.append(slider, ticks);
                const current = this.doc.createElement('label');
                current.className =
                    form.querySelector('label[for^="priceFiltersRange"]')?.className ??
                    'qhUI2RnjHYw-';
                current.classList.add('aif-wishlist-current');
                current.style.overflowWrap = 'anywhere';
                slider.id = `${ticks.id}-slider`;
                current.htmlFor = slider.id;
                const error = this.doc.createElement('p');
                error.className = 'aif-wishlist-error';
                error.setAttribute('role', 'alert');
                error.style.cssText = 'font-size:12px;color:#ffbca9;margin:0';
                const nativeLabel = form.querySelector('input[name=viewmode]')?.parentElement;
                const color =
                    nativeLabel && this.doc.defaultView?.getComputedStyle(nativeLabel).color;
                if (color) {
                    row.style.color = color;
                    current.style.color = color;
                }
                const categories = createCategoryOptions(
                    this.doc,
                    'checkbox',
                    (wishlistCategories) => this.commit({ wishlistCategories }),
                );
                const custom = createCustomPhrases(this.doc, (phrases) => this.commit({ phrases }));
                section.append(heading, row, current, categories, custom, error);
                for (const name of ['click', 'input', 'change'])
                    section.addEventListener(name, (event) => event.stopPropagation());
                const platform = form.querySelector('input[name=platform]')?.closest('section');
                if (platform) form.insertBefore(section, platform);
                else form.append(section);
                this.sections.set(form, section);
            }
            const presets = webPresets(this.settings),
                signature = JSON.stringify(presets);
            const ticks = section.querySelector('datalist')!,
                slider = section.querySelector<HTMLInputElement>('input[type=range]')!;
            if (section.dataset.presets !== signature) {
                ticks.replaceChildren();
                section.dataset.presets = signature;
                slider.max = String(presets.length - 1);
                presets.forEach((preset, index) => {
                    const tick = this.doc.createElement('option');
                    tick.value = String(index);
                    tick.label = preset.label;
                    ticks.append(tick);
                });
            }
            const index = Math.max(
                0,
                presets.findIndex((p) => p.mode === (this.settings.wishlistMode ?? 'off')),
            );
            slider.value = String(index);
            this.renderSelection(section, index);
        }
    }
    private renderSelection(section: HTMLElement, index: number): void {
        const preset = webPresets(this.settings)[index];
        if (!preset) return;
        const slider = section.querySelector<HTMLInputElement>('input[type=range]')!;
        slider.setAttribute('aria-valuetext', preset.label);
        const current = section.querySelector('.aif-wishlist-current')!;
        if (current.textContent !== preset.label) current.textContent = preset.label;
        const description = presetDescription(preset.mode);
        slider.title = description;
        current.setAttribute('title', description);
        renderCategoryOptions(section, preset.mode === 'only', this.settings.wishlistCategories);
        renderCustomPhrases(section, preset.mode === 'custom', this.settings.phrases);
        section.querySelector('.aif-wishlist-error')!.textContent = '';
    }
    private renderActiveFilter(): void {
        const preset = webPresets(this.settings).find(
            (p) => p.mode === (this.settings.wishlistMode ?? 'off'),
        );
        const host = wishlistActiveFilters(this.doc);
        if (host !== this.chipHost) this.clearChips();
        this.chipHost = host ?? undefined;
        if (!host) return;
        const values =
            !preset || preset.mode === 'off'
                ? []
                : preset.mode === 'only'
                  ? categoryChips(this.settings.wishlistCategories)
                  : [{ key: 'preset', label: preset.label }];
        renderFilterChips(
            host,
            'data-aif-wishlist-active',
            WISHLIST_FILTER_CHIP,
            values.map(({ key, label }) => ({ key, label: `Gen AI: ${label}` })),
            (key) => {
                if (key === 'preset') this.choose('off');
                else
                    this.commit({
                        wishlistCategories: (this.settings.wishlistCategories ?? []).filter(
                            (value) => value !== key,
                        ),
                    });
            },
        );
    }
    private clearChips(): void {
        this.chipHost
            ?.querySelectorAll(':scope > [data-aif-wishlist-active]')
            .forEach((chip) => chip.remove());
    }
    stop(): void {
        this.stopped = true;
        clearTimeout(this.timer);
        this.observer.disconnect();
        this.clearChips();
        this.style.remove();
        for (const section of this.sections.values()) section.remove();
        this.sections.clear();
    }
}
