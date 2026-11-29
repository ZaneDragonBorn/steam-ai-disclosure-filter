import { AI_CATEGORIES, type AICategory } from '../../shared/classification';

export function createCategoryOptions(
    doc: Document,
    appearance: 'checkbox' | 'row' | 'search-checkbox',
    save: (selected: AICategory[]) => void,
): HTMLElement {
    const group = doc.createElement('div');
    group.className = 'aif-category-options';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Show only these AI types');
    const selected = () =>
        AI_CATEGORIES.filter(({ key }) => {
            const control = group.querySelector<HTMLInputElement>(`[data-ai-type="${key}"]`)!;
            return control.checked || control.getAttribute('aria-pressed') === 'true';
        }).map(({ key }) => key);
    for (const { key, label } of AI_CATEGORIES) {
        if (appearance === 'row') {
            const button = doc.createElement('button');
            button.type = 'button';
            button.className = 'aif-category-row';
            button.dataset.aiType = key;
            button.textContent = label;
            button.setAttribute('aria-pressed', 'false');
            button.addEventListener('click', () => {
                button.setAttribute(
                    'aria-pressed',
                    String(button.getAttribute('aria-pressed') !== 'true'),
                );
                save(selected());
            });
            group.append(button);
        } else {
            const row = doc.createElement('label');
            const input = doc.createElement('input');
            input.type = 'checkbox';
            input.dataset.aiType = key;
            input.addEventListener('change', () => save(selected()));
            row.append(input);
            if (appearance === 'search-checkbox') {
                const icon = doc.createElement('span');
                icon.className = 'tab_filter_control_checkbox';
                icon.setAttribute('aria-hidden', 'true');
                row.append(icon);
            }
            row.append(doc.createTextNode(label));
            group.append(row);
        }
    }
    return group;
}

export function renderCategoryOptions(
    container: HTMLElement,
    active: boolean,
    selected: readonly AICategory[] = [],
) {
    const group = container.querySelector<HTMLElement>('.aif-category-options')!;
    group.hidden = !active;
    for (const { key } of AI_CATEGORIES) {
        const control = group.querySelector<HTMLInputElement>(`[data-ai-type="${key}"]`)!;
        const checked = selected.includes(key);
        if (control.tagName === 'INPUT') control.checked = checked;
        else control.setAttribute('aria-pressed', String(checked));
    }
}

export function categoryChips(selected: readonly AICategory[] = []) {
    return AI_CATEGORIES.filter(({ key }) => selected.includes(key)).map(({ key, label }) => ({
        key,
        label: `Only ${label}`,
    }));
}

export function renderFilterChips(
    host: HTMLElement,
    attribute: string,
    className: string,
    values: { key: string; label: string }[],
    remove: (key: string) => void,
) {
    const existing = new Map(
        [...host.querySelectorAll<HTMLButtonElement>(`:scope > button[${attribute}]`)].map(
            (button) => [button.getAttribute(attribute), button] as const,
        ),
    );
    for (const { key, label } of values) {
        const button = existing.get(key) ?? host.ownerDocument.createElement('button');
        if (!existing.delete(key)) {
            button.type = 'button';
            button.className = className;
            button.setAttribute(attribute, key);
            button.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                remove(key);
            });
            host.append(button);
        }
        if (button.textContent !== label) button.textContent = label;
        button.setAttribute('aria-label', `Remove ${label} filter`);
    }
    for (const button of existing.values()) button.remove();
}
