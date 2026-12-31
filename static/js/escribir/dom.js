// The page, and the ways to reach into it.
export const page = /** @type {HTMLElement} */ (document.querySelector('.desk'));
export const find = selector => page.querySelector(selector);
export const all = selector => Array.from(page.querySelectorAll(selector));

export function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
}

// The images in what he pastes or drops.
export const pictures = data => Array.from(data?.files ?? []).filter(file => file.type.startsWith('image/'));

// Browsers keep a page for ten minutes, so a corrected one would look the same.
export const fresh = url => `${url}?v=${Date.now().toString(36)}`;
