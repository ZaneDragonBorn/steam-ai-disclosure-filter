// Bundled disclosure vocabulary; no downloads or external dictionary service.
const words = `ai animation animations art artwork assets assistance audio backgrounds characters
    code coding concept content conversations dialogue drawings effects generated generation generative
    illustrations images localization machine learning models music narration neural networks
    portraits procedural programming scripts sound sounds speech synthetic textures tools training
    translation translations video videos visual voice voices voiceover writing`.split(/\s+/);

function oneEditApart(a: string, b: string) {
    if (Math.abs(a.length - b.length) > 1) return false;
    for (let i = 0, j = 0, edits = 0; i < a.length || j < b.length; ) {
        if (a[i] === b[j]) {
            i++;
            j++;
            continue;
        }
        if (++edits > 1) return false;
        if (a.length >= b.length) i++;
        if (b.length >= a.length) j++;
    }
    return true;
}

export function phraseSuggestions(input: string, saved: string[], limit = 6): string[] {
    const exact = input.trim().slice(0, 120);
    if (!exact) return [];
    const query = exact.toLocaleLowerCase();
    const match = /^(.*\s)?([^\s]+)$/.exec(query)!;
    const prefix = match[1] ?? '';
    const last = match[2];
    const candidates = [...saved, ...words.map((word) => prefix + word)];
    const completions = candidates.filter((value) => value.toLocaleLowerCase().startsWith(query));
    const similar =
        last.length >= 3
            ? candidates.filter((value) => {
                  const lower = value.toLocaleLowerCase();
                  return lower.startsWith(prefix) && oneEditApart(last, lower.slice(prefix.length));
              })
            : [];
    const seen = new Set<string>();
    return [exact, ...completions, ...similar]
        .filter((value) => {
            const key = value.toLocaleLowerCase();
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        })
        .slice(0, limit);
}
