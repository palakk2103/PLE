const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * text: for descriptions, the term must start a word, so "hit" no longer matches "white".
 * label: for names, categories and brands. Longer terms may also match inside a word
 * ("phone" finds "Headphones"); very short ones must start a word.
 */
export const buildSearchRegexes = (query) => {
    const term = String(query || '').trim();
    const escaped = escapeRegex(term);
    const text = new RegExp(`(?<![A-Za-z0-9])${escaped}`, 'i');
    const label = term.length >= 4 ? new RegExp(escaped, 'i') : text;
    return { label, text };
};
