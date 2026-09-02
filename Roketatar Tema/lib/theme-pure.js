// Roketatar Tema — saf yardımcılar.
// Kaynak bağımlılığı yoktur; include eden IIFE tarafından window.__rkPure üzerinden okunur.
(function (root) {
    'use strict';

    function sanitizeMenuHtml(html) {
        if (!html) return '';
        try {
            const doc = new DOMParser().parseFromString(html, 'text/html');
            doc.querySelectorAll('script, iframe, object, embed, link, meta, base, form, svg').forEach((n) => n.remove());
            const UNSAFE_URL = /^\s*(?:javascript|data|vbscript):/i;
            const URL_ATTRS = new Set(['href', 'src', 'action', 'formaction', 'xlink:href', 'srcset', 'poster', 'background']);
            doc.querySelectorAll('*').forEach((el) => {
                for (const attr of Array.from(el.attributes)) {
                    const name = attr.name.toLowerCase();
                    const val = attr.value || '';
                    if (name.startsWith('on') || name === 'srcdoc') {
                        el.removeAttribute(attr.name);
                    } else if (URL_ATTRS.has(name) && UNSAFE_URL.test(val)) {
                        el.removeAttribute(attr.name);
                    } else if (name === 'style' && /expression\s*\(|javascript:|url\s*\(\s*['"]?\s*(?:javascript|data|vbscript):/i.test(val)) {
                        el.removeAttribute(attr.name);
                    }
                }
            });
            return doc.body.innerHTML;
        } catch (_) {
            return '';
        }
    }

    root.__rkPure = Object.assign(root.__rkPure || {}, { sanitizeMenuHtml });
})(typeof window !== 'undefined' ? window : globalThis);
