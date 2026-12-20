export function createCustomPhrases(doc: Document, save: (phrases: string[]) => void) {
    const editor = doc.createElement('div');
    editor.className = 'aif-custom';
    const label = doc.createElement('label');
    label.textContent = 'Disclosure phrases to block';
    const input = doc.createElement('textarea');
    input.placeholder = 'One phrase per line';
    input.setAttribute('aria-label', 'Disclosure phrases to block');
    label.append(input);
    const apply = doc.createElement('button');
    apply.type = 'button';
    apply.textContent = 'Apply phrases';
    apply.addEventListener('click', () =>
        save(
            input.value
                .split('\n')
                .map((phrase) => phrase.trim())
                .filter(Boolean),
        ),
    );
    editor.append(label, apply);
    return editor;
}

export function renderCustomPhrases(host: HTMLElement, active: boolean, phrases: string[] = []) {
    const editor = host.querySelector<HTMLElement>('.aif-custom')!;
    editor.hidden = !active;
    const input = editor.querySelector('textarea')!;
    const value = phrases.join('\n');
    if (input.dataset.savedPhrases !== value && input !== host.ownerDocument.activeElement) {
        input.dataset.savedPhrases = value;
        input.value = value;
    }
}
