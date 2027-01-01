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

// A check mark that draws itself.
export function checkMark() {
    const drawing = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    drawing.setAttribute('viewBox', '0 0 24 24');
    drawing.setAttribute('class', 'desk-check');
    drawing.setAttribute('aria-hidden', 'true');
    line.setAttribute('d', 'm4 12.5 5.5 5.5L20 6.5');
    line.setAttribute('pathLength', '1');
    drawing.append(line);
    return drawing;
}

// The images in what he pastes or drops.
export const pictures = data => Array.from(data?.files ?? []).filter(file => file.type.startsWith('image/'));

// Browsers keep a page for ten minutes, so a corrected one would look the same.
export const fresh = url => `${url}?v=${Date.now().toString(36)}`;
