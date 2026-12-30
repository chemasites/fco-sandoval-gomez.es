// Page-turning viewer for the thesis annex. Pages at rest are plain images, so
// their text stays sharp. WebGL draws only the sheet that is turning.
(() => {
const viewer = document.getElementById('annex-viewer');
if (!viewer) return;

const stage = viewer.querySelector('.annex-stage');
const book = viewer.querySelector('.annex-book');
const canvas = viewer.querySelector('.annex-canvas');
const status = viewer.querySelector('.annex-status');
const dialog = viewer.querySelector('.annex-dialog');
const index = document.querySelector('.annex-index');
const sides = { left: viewer.querySelector('.annex-side--left'), right: viewer.querySelector('.annex-side--right') };
const stacks = { left: viewer.querySelector('.annex-stack--left'), right: viewer.querySelector('.annex-stack--right') };
const button = action => viewer.querySelector(`[data-action="${action}"]`);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

const RATIO = viewer.dataset.height / viewer.dataset.width;
const TURN_MS = 950;
const SLIDE_MS = 420;
const MAX_ZOOM = 5;
// Share of the page width that turns the page when tapped.
const EDGE = 0.25;

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const mix = (a, b, amount) => a + (b - a) * amount;
const smooth = value => { const v = clamp(value, 0, 1); return v * v * (3 - 2 * v); };

const pages = [...document.querySelectorAll('.annex-pages img')].map(img => ({
    number: Number(img.dataset.page),
    // Same origin whatever the host, or WebGL refuses the image.
    path: new URL(img.src).pathname,
    label: img.dataset.label,
    id: img.id.startsWith('p-') ? '' : img.id,
    alt: img.alt,
    blank: 'blank' in img.dataset,
}));

// ---------------------------------------------------------------- Page shape
// The sheet is a curve measured from the spine. Each point has a tangent angle
// that goes from 0 (flat on its first side) to PI (flat on the other side). The
// outer edge moves first and `lead` lets one corner go ahead. The vertex shader
// repeats this formula: change both together.
const CURVE_STEPS = 32;
const bendAt = p => mix(1.15, 0.55, p);

function reach(s, t, p, lead) {
    const bend = bendAt(p);
    const tilt = Math.abs(lead);
    const behind = lead > 0 ? 1 - t : t;
    let x = 0;
    for (let i = 0; i < CURVE_STEPS; i++) {
        const at = (i + 0.5) / CURVE_STEPS * s;
        x += Math.cos(Math.PI * smooth(p * (1 + bend + tilt) - bend * (1 - at) - tilt * behind));
    }
    return x * s / CURVE_STEPS;
}

// ------------------------------------------------------------------ Renderer
const SURFACE = `
precision highp float;
attribute vec2 a;
uniform vec2 uPage, uOrigin, uCanvas;
uniform float uP, uBend, uLead, uDir;
const float PI = 3.14159265;
float angle(float s, float t) {
    float behind = uLead > 0. ? 1. - t : t;
    return PI * smoothstep(0., 1., uP * (1. + uBend + abs(uLead)) - uBend * (1. - s) - abs(uLead) * behind);
}
vec3 surface(vec2 at) {
    vec2 sum = vec2(0.);
    for (int i = 0; i < ${CURVE_STEPS}; i++) {
        float theta = angle((float(i) + .5) / ${CURVE_STEPS}. * at.x, at.y);
        sum += vec2(cos(theta), sin(theta));
    }
    sum *= at.x / ${CURVE_STEPS}. * uPage.x;
    return vec3(uDir * sum.x, at.y * uPage.y, sum.y);
}
vec2 toClip(vec2 point) { return vec2(point.x / uCanvas.x * 2. - 1., 1. - point.y / uCanvas.y * 2.); }
`;
const SHEET_VERTEX = `${SURFACE}
uniform vec3 uEye;
varying vec2 vAt;
varying vec3 vNormal;
varying float vTurn;
void main() {
    vec3 p = surface(a);
    float theta = angle(a.x, a.y);
    float near = a.y > .5 ? -.01 : .01;
    vec3 along = vec3(uDir * cos(theta), 0., sin(theta));
    vec3 across = (surface(a + vec2(0., near)) - p) / near;
    vNormal = normalize(cross(along, across)) * uDir;
    vAt = a;
    vTurn = sin(theta);
    vec2 flat2 = uOrigin + p.xy;
    float w = (uEye.z - p.z) / uEye.z;
    vec2 seen = uEye.xy + (flat2 - uEye.xy) / w;
    gl_Position = vec4(toClip(seen) * w, -p.z / uEye.z * w, w);
}`;
const SHEET_FRAGMENT = `
precision highp float;
varying vec2 vAt;
varying vec3 vNormal;
varying float vTurn;
uniform sampler2D uFaceA, uFaceB;
uniform float uDir, uBlankA, uBlankB, uDim;
const vec3 LIGHT = vec3(-.16, -.34, 1.);
const vec3 PAPER = vec3(.985, .98, .965);
// Same stops as the .annex-side gradient, so the page does not change when it lands.
float gutter(float s) {
    if (s < .025) return mix(.30, .13, s / .025);
    if (s < .07) return mix(.13, .045, (s - .025) / .045);
    if (s < .16) return mix(.045, 0., (s - .07) / .09);
    return 0.;
}
void main() {
    bool first = gl_FrontFacing == (uDir > 0.);
    vec2 same = vec2(vAt.x, vAt.y);
    vec2 mirrored = vec2(1. - vAt.x, vAt.y);
    vec3 a = texture2D(uFaceA, uDir > 0. ? same : mirrored).rgb;
    vec3 b = texture2D(uFaceB, uDir > 0. ? mirrored : same).rgb;
    float blank = first ? uBlankA : uBlankB;
    vec3 other = first ? b : a;
    vec3 color = mix(first ? a : b, PAPER * mix(vec3(1.), other, .1), blank);
    color *= mix(vec3(1.), other, .1 * vTurn * (1. - blank));
    vec3 normal = normalize(vNormal) * (first ? 1. : -1.);
    float light = clamp(dot(normal, LIGHT), 0., 1.);
    float shade = mix(.4, 1., light);
    // Paper lit from behind glows a little and warms up.
    vec3 tint = mix(vec3(1., .965, .91), vec3(1.), light);
    color *= shade * tint * uDim * (1. - gutter(vAt.x));
    gl_FragColor = vec4(color, 1.);
}`;
const SHADOW_VERTEX = `${SURFACE}
uniform vec3 uSlope;
varying float vHeight;
void main() {
    vec3 p = surface(a);
    vHeight = p.z / uPage.x;
    gl_Position = vec4(toClip(uOrigin + p.xy + uSlope.xy * p.z), uSlope.z, 1.);
}`;
const SHADOW_FRAGMENT = `
precision highp float;
varying float vHeight;
uniform float uWeight;
void main() { gl_FragColor = vec4(uWeight * smoothstep(0., .05, vHeight)); }`;
const GROUND_VERTEX = `
attribute vec2 a;
varying vec2 vAt;
void main() { vAt = a; gl_Position = vec4(a * 2. - 1., 0., 1.); }`;
const GROUND_FRAGMENT = `
precision highp float;
varying vec2 vAt;
uniform sampler2D uShadow;
uniform vec2 uTexel;
uniform float uStrength;
void main() {
    float sum = 0.;
    for (int x = -2; x <= 2; x++) for (int y = -2; y <= 2; y++)
        sum += texture2D(uShadow, vAt + vec2(float(x), float(y)) * uTexel * 1.5).r;
    float edges = smoothstep(0., .06, vAt.y) * smoothstep(0., .06, 1. - vAt.y);
    float alpha = uStrength * smoothstep(0., 1., sum / 25.) * edges;
    gl_FragColor = vec4(vec3(.07, .075, .085) * alpha, alpha);
}`;

function createRenderer() {
    const gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true });
    if (!gl) return null;

    function program(vertex, fragment) {
        const built = gl.createProgram();
        for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
            const shader = gl.createShader(type);
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            gl.attachShader(built, shader);
        }
        gl.bindAttribLocation(built, 0, 'a');
        gl.linkProgram(built);
        if (!gl.getProgramParameter(built, gl.LINK_STATUS)) throw new Error('WebGL program: ' + gl.getProgramInfoLog(built));
        const uniforms = {};
        for (let i = gl.getProgramParameter(built, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
            const { name } = gl.getActiveUniform(built, i);
            uniforms[name] = gl.getUniformLocation(built, name);
        }
        return { built, uniforms };
    }
    const sheet = program(SHEET_VERTEX, SHEET_FRAGMENT);
    const shadow = program(SHADOW_VERTEX, SHADOW_FRAGMENT);
    const ground = program(GROUND_VERTEX, GROUND_FRAGMENT);

    const COLUMNS = 48, ROWS = 20;
    const points = [], triangles = [];
    for (let row = 0; row <= ROWS; row++) for (let column = 0; column <= COLUMNS; column++) points.push(column / COLUMNS, row / ROWS);
    for (let row = 0; row < ROWS; row++) for (let column = 0; column < COLUMNS; column++) {
        const at = row * (COLUMNS + 1) + column, below = at + COLUMNS + 1;
        triangles.push(at, below, at + 1, at + 1, below, below + 1);
    }
    const mesh = gl.createBuffer(), order = gl.createBuffer(), quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, order);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(triangles), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);

    const shadowMap = gl.createTexture(), shadowDepth = gl.createRenderbuffer(), shadowTarget = gl.createFramebuffer();
    const size = { width: 0, height: 0, density: 1, shadowWidth: 1, shadowHeight: 1 };

    // A lamp above and slightly up-left of the reader, wide enough for soft edges.
    const LAMP = Array.from({ length: 28 }, (_, i) => {
        const radius = Math.sqrt((i + 0.5) / 28) * 0.5, turn = i * 2.39996;
        return [0.12 + radius * Math.cos(turn), 0.2 + radius * Math.sin(turn)];
    });

    function texture(width, height, source) {
        const made = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, made);
        if (source) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
        return made;
    }
    const nothing = texture(1, 1);

    function shape({ uniforms }, turn, view) {
        gl.uniform2f(uniforms.uPage, view.width, view.height);
        gl.uniform2f(uniforms.uOrigin, view.spine, view.top);
        gl.uniform2f(uniforms.uCanvas, size.width, size.height);
        gl.uniform1f(uniforms.uP, turn.p);
        gl.uniform1f(uniforms.uBend, bendAt(turn.p));
        gl.uniform1f(uniforms.uLead, turn.lead);
        gl.uniform1f(uniforms.uDir, turn.dir);
        gl.bindBuffer(gl.ARRAY_BUFFER, mesh);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    }

    return {
        size,
        lost: () => gl.isContextLost(),
        resize(width, height) {
            size.width = width;
            size.height = height;
            size.density = Math.min(devicePixelRatio || 1, 3, Math.sqrt(5e6 / (width * height)));
            canvas.width = Math.round(width * size.density);
            canvas.height = Math.round(height * size.density);
            size.shadowWidth = Math.max(1, Math.round(width / 3));
            size.shadowHeight = Math.max(1, Math.round(height / 3));
            gl.bindTexture(gl.TEXTURE_2D, shadowMap);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size.shadowWidth, size.shadowHeight, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
            for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
            gl.bindRenderbuffer(gl.RENDERBUFFER, shadowDepth);
            gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, size.shadowWidth, size.shadowHeight);
            gl.bindFramebuffer(gl.FRAMEBUFFER, shadowTarget);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, shadowMap, 0);
            gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, shadowDepth);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        },
        upload: source => texture(0, 0, source),
        free: item => gl.deleteTexture(item),
        clear() {
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        },
        draw(turn, view) {
            const count = triangles.length;
            gl.enable(gl.DEPTH_TEST);
            gl.depthFunc(gl.LESS);
            gl.enable(gl.BLEND);

            // One flattened copy of the sheet per lamp point. Each copy has its own
            // depth, so where the sheet overlaps itself it still counts once.
            gl.bindFramebuffer(gl.FRAMEBUFFER, shadowTarget);
            gl.viewport(0, 0, size.shadowWidth, size.shadowHeight);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            gl.blendFunc(gl.ONE, gl.ONE);
            gl.useProgram(shadow.built);
            shape(shadow, turn, view);
            gl.uniform1f(shadow.uniforms.uWeight, 1 / LAMP.length);
            LAMP.forEach(([x, y], i) => {
                gl.uniform3f(shadow.uniforms.uSlope, x, y, 0.9 - 1.8 * i / LAMP.length);
                gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
            });

            this.clear();
            gl.viewport(0, 0, canvas.width, canvas.height);
            gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            gl.disable(gl.DEPTH_TEST);
            gl.useProgram(ground.built);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, shadowMap);
            gl.uniform1i(ground.uniforms.uShadow, 0);
            gl.uniform2f(ground.uniforms.uTexel, 1 / size.shadowWidth, 1 / size.shadowHeight);
            gl.uniform1f(ground.uniforms.uStrength, 0.8);
            gl.bindBuffer(gl.ARRAY_BUFFER, quad);
            gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

            gl.enable(gl.DEPTH_TEST);
            gl.useProgram(sheet.built);
            shape(sheet, turn, view);
            const { uniforms } = sheet;
            gl.uniform3f(uniforms.uEye, view.eye, view.top + view.height * 0.62, view.height * 2.7);
            gl.uniform1f(uniforms.uDim, view.dim);
            gl.uniform1f(uniforms.uBlankA, turn.a ? 0 : 1);
            gl.uniform1f(uniforms.uBlankB, turn.b ? 0 : 1);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, turn.a ? textureOf(turn.a) : nothing);
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, turn.b ? textureOf(turn.b) : nothing);
            gl.uniform1i(uniforms.uFaceA, 0);
            gl.uniform1i(uniforms.uFaceB, 1);
            gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
        },
    };
}

let renderer = null;
function startRenderer() {
    textures.clear();
    try { renderer = createRenderer(); } catch (error) { console.warn(error); renderer = null; }
}

// ---------------------------------------------------- Images and their textures
const images = new Map();
const textures = new Map();
const scratch = document.createElement('canvas');

function imageOf(page) {
    let entry = images.get(page);
    if (!entry) {
        const img = new Image();
        img.decoding = 'sync';
        img.draggable = false;
        img.alt = page.alt;
        img.src = page.path;
        entry = { img, ready: false };
        // Safari may refuse to decode an image that loads and shows without trouble.
        entry.loaded = img.decode().catch(() => new Promise((resolve, reject) => {
            const settle = () => img.naturalWidth ? resolve() : reject(new Error('Page image failed: ' + page.path));
            if (img.complete) return settle();
            img.onload = img.onerror = settle;
        })).then(() => { entry.ready = true; }, error => {
            if (images.get(page) === entry) images.delete(page);
            throw error;
        });
        entry.loaded.catch(() => {});
        images.set(page, entry);
    }
    return entry;
}

function textureOf(page) {
    let made = textures.get(page);
    if (made) textures.delete(page);
    else {
        // Scaled once with the browser's own filter, so the moving sheet matches the page at rest.
        scratch.width = Math.min(Math.round(view.width * renderer.size.density), imageOf(page).img.naturalWidth);
        scratch.height = Math.round(scratch.width * RATIO);
        const context = scratch.getContext('2d');
        context.imageSmoothingQuality = 'high';
        context.drawImage(imageOf(page).img, 0, 0, scratch.width, scratch.height);
        made = renderer.upload(scratch);
    }
    textures.set(page, made);
    if (textures.size > 8) {
        const [oldest, item] = textures.entries().next().value;
        renderer.free(item);
        textures.delete(oldest);
    }
    return made;
}

function dropTextures() {
    if (renderer) for (const item of textures.values()) renderer.free(item);
    textures.clear();
}

// ------------------------------------------------------------------ Book state
let single = false;
// Every place the reader can stop at. A wide screen stops at each open spread. A
// tall one stops at each page, and the view moves across the same open book.
let stops = [];
let at = 0;
let turn = null;
let queued = null;
let zoom = { scale: 1, x: 0, y: 0 };
// Page size, spine and top edge at rest, in stage pixels.
const view = { width: 0, height: 0, spine: 0, top: 0, bleed: 0 };

const spreads = [{ left: null, right: pages[0] }];
for (let i = 1; i < pages.length; i += 2) spreads.push({ left: pages[i], right: pages[i + 1] || null });

const both = stop => [stop.left, stop.right].filter(Boolean);
const seen = stop => stop.side ? [stop[stop.side]] : both(stop);
const mainPage = stop => seen(stop).find(page => page.id) || seen(stop).find(page => !page.blank);
const stopOf = page => {
    const wanted = page.blank ? pages[page.number] : page;
    return Math.max(0, stops.findIndex(stop => seen(stop).includes(wanted)));
};
function offsetOf(stop) {
    if (stop.side) return stop.side === 'left' ? view.width : 0;
    // A closed book sits in the middle: only one of its halves is there.
    return stop.left ? (stop.right ? 0 : view.width / 2) : -view.width / 2;
}

function buildStops() {
    const list = spreads.map((spread, order) => ({ ...spread, order, side: null }));
    if (!single) return list;
    return list.flatMap(spread => ['left', 'right'].filter(side => spread[side] && !spread[side].blank).map(side => ({ ...spread, side })));
}

function layout() {
    const width = stage.clientWidth, height = stage.clientHeight;
    if (!width || !height || (view.stageWidth === width && view.stageHeight === height)) return;
    stopTurn();
    const page = stops.length ? mainPage(stops[at]) : pages[0];
    view.stageWidth = width;
    view.stageHeight = height;
    single = !(width > height && width >= 540);
    const margin = single ? 14 : 30;
    view.width = Math.floor(Math.min((width - 2 * margin) / (single ? 1 : 2), (height - (single || height < 480 ? 16 : 36)) / RATIO));
    view.height = Math.round(view.width * RATIO);
    view.spine = Math.round(single ? (width - view.width) / 2 : width / 2);
    view.top = Math.round((height - view.height) / 2);
    view.bleed = Math.round(Math.min(view.height * 0.13, 110));
    stops = buildStops();
    at = stopOf(page);
    viewer.classList.toggle('is-single', single);
    book.style.cssText = `left:${view.spine}px;top:${view.top}px;height:${view.height}px;--page:${view.width}px`;
    canvas.style.cssText = `top:${-view.bleed}px;height:${height + 2 * view.bleed}px`;
    dropTextures();
    renderer?.resize(width, height + 2 * view.bleed);
    resetZoom();
    showStop();
}

function placeSide(name, page) {
    const side = sides[name];
    side.hidden = !page;
    if (!page) return side.replaceChildren();
    const { img } = imageOf(page);
    if (side.firstChild !== img || side.childNodes.length > 1) side.replaceChildren(img);
}

function moveBook(offset) {
    const { scale, x, y } = zoom;
    const middleX = view.stageWidth / 2, middleY = view.stageHeight / 2;
    const left = view.spine + offset;
    const shiftX = middleX + (left - middleX) * scale + x - view.spine;
    const shiftY = middleY + (view.top - middleY) * scale + y - view.top;
    book.style.transform = `translate(${shiftX}px, ${shiftY}px) scale(${scale})`;
}

function showStop() {
    const stop = stops[at];
    placeSide('left', stop.left);
    placeSide('right', stop.right);
    for (const name of ['left', 'right']) sides[name].inert = Boolean(stop.side) && stop.side !== name;
    moveBook(offsetOf(stop));
    const read = stop.order / (spreads.length - 1);
    stacks.left.style.setProperty('--sheets', read);
    stacks.right.style.setProperty('--sheets', 1 - read);
    const main = mainPage(stop);
    const numbers = seen(stop).filter(page => !page.blank).map(page => page.number);
    const count = document.createElement('span');
    count.textContent = viewer.dataset.pageOf.replace('{current}', numbers.join('-')).replace('{total}', pages.length);
    status.replaceChildren();
    if (main.label) {
        const label = document.createElement('strong');
        label.lang = 'es';
        label.textContent = main.label;
        status.append(label, ' ');
    }
    status.append(count);
    // Not `disabled`: that would drop the keyboard focus at both ends of the book.
    button('previous').setAttribute('aria-disabled', at === 0);
    button('next').setAttribute('aria-disabled', at === stops.length - 1);
    viewer.classList.toggle('is-closed', at === 0);
    keepNear();
}

// Load the neighbours, prepare their textures while idle, and forget the far ones.
let warming = 0;
function keepNear() {
    const { order } = stops[at];
    const around = [0, 1, -1, 2].map(by => spreads[order + by]).filter(Boolean).flatMap(both);
    around.forEach(imageOf);
    for (const page of images.keys()) if (!around.includes(page)) images.delete(page);
    const ticket = ++warming;
    const next = [spreads[order], spreads[order + 1], spreads[order - 1]].filter(Boolean).flatMap(both);
    const idle = window.requestIdleCallback || (run => setTimeout(run, 80));
    const step = () => {
        if (ticket !== warming || turn || !renderer || reducedMotion.matches) return;
        const page = next.shift();
        if (!page) return;
        imageOf(page).loaded.then(() => { if (ticket === warming && !turn && renderer) textureOf(page); }, () => {}).then(() => idle(step));
    };
    idle(step);
}

function remember() {
    const main = mainPage(stops[at]);
    const hash = at === 0 ? location.pathname : '#' + (main.id || `p-${main.number}`);
    // Safari allows 100 changes in 30 seconds. Past that, the link stays one page behind.
    try { history.replaceState(history.state, '', hash); } catch { /* The book still turns. */ }
}

// ---------------------------------------------------------------- Turning pages
// Between two spreads one sheet turns. Between the two pages of a spread, on a
// tall screen, no paper moves: the view slides across the spine.
const isSlide = to => stops[to].order === stops[at].order;
const isReady = to => [...both(stops[at]), ...both(stops[to])].every(page => imageOf(page).ready);
const canAnimate = to => !reducedMotion.matches && (isSlide(to) || (renderer && !renderer.lost()));

function beginTurn(to, lead) {
    const now = stops[at], next = stops[to], dir = Math.sign(to - at), slide = isSlide(to);
    turn = { from: at, to, dir, slide, lead, p: 0, speed: 0, mode: 'peek', goal: 0, offsets: [offsetOf(now), offsetOf(next)] };
    if (!slide) {
        turn.a = dir > 0 ? now.right : now.left;
        turn.b = dir > 0 ? next.left : next.right;
        canvas.style.visibility = 'visible';
    }
    drawTurn();
    if (!slide) dir > 0 ? placeSide('right', next.right) : placeSide('left', next.left);
    run();
    return turn;
}

// The view follows the outer edge of the sheet.
const travel = p => turn.slide ? p : (1 - reach(1, 0, p, 0)) / 2;
const offsetAt = p => mix(turn.offsets[0], turn.offsets[1], travel(p));

function drawTurn() {
    const offset = offsetAt(turn.p);
    if (!turn.slide) renderer.draw(turn, {
        width: view.width,
        height: view.height,
        spine: view.spine + offset,
        top: view.top + view.bleed,
        eye: view.stageWidth / 2,
        dim: document.documentElement.classList.contains('theme-dark') ? 0.92 : 1,
    });
    moveBook(offset);
}

function release(commit) {
    if (!turn) return;
    turn.goal = commit ? 1 : 0;
    turn.mode = 'settle';
    turn.start = turn.p;
    const left = Math.abs(turn.goal - turn.p);
    turn.duration = Math.max(180, (turn.slide ? SLIDE_MS : TURN_MS) * Math.sqrt(left));
    // Keep the speed of the finger, but never enough to overshoot.
    turn.launch = clamp(turn.speed * turn.duration, commit ? 0 : -3 * left, commit ? 3 * left : 0);
    turn.clock = 0;
    if (commit && !turn.slide) rustle();
    run();
}

let frame = 0, before = 0;
function run() {
    if (frame) return;
    before = performance.now();
    frame = requestAnimationFrame(tick);
}

function tick(now) {
    frame = 0;
    if (!turn) return;
    const elapsed = Math.min(now - before, 50);
    before = now;
    const previous = turn.p;
    if (turn.mode === 'settle') {
        turn.clock += elapsed * (queued ? 2.4 : 1);
        const u = clamp(turn.clock / turn.duration, 0, 1);
        turn.p = turn.start + turn.launch * u * (1 - u) * (1 - u) + (turn.goal - turn.start) * u * u * (3 - 2 * u);
        turn.p = clamp(turn.p, 0, 1);
        if (u === 1) return finishTurn();
    } else {
        turn.p += (turn.goal - turn.p) * (1 - Math.exp(-elapsed / (turn.mode === 'drag' ? 38 : 130)));
        if (turn.mode === 'peek' && turn.goal === 0 && turn.p < 0.002) return finishTurn();
        if (elapsed) turn.speed = mix(turn.speed, (turn.p - previous) / elapsed, 0.4);
    }
    drawTurn();
    frame = requestAnimationFrame(tick);
}

function finishTurn() {
    const done = turn;
    const committed = done.goal === 1;
    turn.p = done.goal;
    drawTurn();
    turn = null;
    at = committed ? done.to : done.from;
    showStop();
    if (committed) remember();
    // The pages under the canvas need a frame to paint before it goes.
    requestAnimationFrame(() => requestAnimationFrame(() => { if (!turn) hideCanvas(); }));
    if (queued) {
        const { to } = queued;
        queued = null;
        go(to);
    }
}

function hideCanvas() {
    canvas.style.visibility = 'hidden';
    renderer?.clear();
}

// Before the page size changes: a turn on its way counts as done.
function stopTurn() {
    if (!turn) return;
    if (turn.mode === 'settle' && turn.goal === 1) at = turn.to;
    letGo();
    turn = null;
    queued = null;
    hideCanvas();
}

// A lifted corner or a held sheet goes back at once, because something else was asked for.
function dropTurn() {
    if (!turn) return;
    letGo();
    turn = null;
    queued = null;
    showStop();
    hideCanvas();
}

function letGo() {
    if (gesture?.kind === 'turn') gesture = { kind: 'ignored' };
    viewer.classList.remove('is-held');
}

let request = 0;
async function go(to) {
    if (!stops[to]) return;
    if (turn?.mode === 'settle') {
        // The sheet in the air speeds up, and this is where the book goes next.
        queued = to === (turn.goal === 1 ? turn.to : turn.from) ? null : { to };
        return;
    }
    if (turn?.to === to) {
        letGo();
        turn.lead = turn.lead || 0.3;
        return release(true);
    }
    dropTurn();
    if (to === at) return;
    const ticket = ++request, goal = mainPage(stops[to]);
    resetZoom();
    viewer.classList.toggle('is-loading', !isReady(to));
    if (!isReady(to)) {
        await Promise.allSettled([...both(stops[at]), ...both(stops[to])].map(page => imageOf(page).loaded));
        if (ticket !== request) return;
        viewer.classList.remove('is-loading');
        // The phone may have been turned meanwhile, which changes the stops.
        to = stopOf(goal);
        if (turn?.mode === 'peek') dropTurn();
        if (turn || to === at) return;
    }
    if (canAnimate(to) && isReady(to)) {
        beginTurn(to, 0.32);
        release(true);
        return;
    }
    at = to;
    showStop();
    remember();
    if (!reducedMotion.matches) book.animate([{ opacity: 0.2 }, { opacity: 1 }], 180);
}
// Steps asked for during a turn add up, so three quick taps move three stops.
function step(by) {
    const from = turn?.mode === 'settle' ? queued?.to ?? (turn.goal === 1 ? turn.to : turn.from) : at;
    go(clamp(from + by, 0, stops.length - 1));
}

function pageFromHash(hash = location.hash) {
    let id;
    try { id = decodeURIComponent(hash.slice(1)); } catch { return undefined; }
    const number = /^p-(\d+)$/.exec(id)?.[1];
    return pages.find(page => number ? page.number === Number(number) : id && page.id === id);
}
function goToPage(page) {
    if (page) go(stopOf(page));
}

// ------------------------------------------------------------------------ Zoom
function applyZoom(scale, x, y) {
    scale = clamp(scale, 1, MAX_ZOOM);
    const stop = stops[at];
    const spine = view.spine + offsetOf(stop);
    const left = spine - (stop.left && stop.side !== 'right' ? view.width : 0);
    const right = spine + (stop.right && stop.side !== 'left' ? view.width : 0);
    const limit = (value, low, high, size) => {
        // Edges of the scaled book against the stage, for one axis.
        const start = size / 2 + (low - size / 2) * scale, end = size / 2 + (high - size / 2) * scale, gap = 12;
        if (end - start <= size - 2 * gap) return size / 2 - (start + end) / 2;
        return clamp(value, size - gap - end, gap - start);
    };
    zoom = scale === 1 ? { scale, x: 0, y: 0 } : { scale, x: limit(x, left, right, view.stageWidth), y: limit(y, view.top, view.top + view.height, view.stageHeight) };
    moveBook(offsetOf(stop));
    const zoomed = scale > 1;
    viewer.classList.toggle('is-zoomed', zoomed);
    button('zoom').setAttribute('aria-pressed', zoomed);
    clearTimeout(applyZoom.timer);
    if (scale > 1.25) applyZoom.timer = setTimeout(sharpen, 160);
}
function zoomAt(point, scale) {
    if (turn?.mode === 'peek') dropTurn();
    if (turn) return;
    scale = clamp(scale, 1, MAX_ZOOM);
    const factor = scale / zoom.scale;
    const x = point.x - view.stageWidth / 2, y = point.y - view.stageHeight / 2;
    applyZoom(scale, x - (x - zoom.x) * factor, y - (y - zoom.y) * factor);
}
function resetZoom() {
    if (view.stageWidth && stops.length) applyZoom(1, 0, 0);
}
function sharpen() {
    const stop = stops[at];
    for (const name of stop.side ? [stop.side] : ['left', 'right']) {
        const page = stop[name];
        if (!page || sides[name].childNodes.length > 1) continue;
        const large = new Image();
        large.alt = '';
        large.draggable = false;
        large.src = page.path.replace(/([^/]+)$/, 'zoom/$1');
        large.decode().then(() => {
            if (zoom.scale > 1.25 && stops[at] === stop && sides[name].childNodes.length === 1) sides[name].append(large);
        }, () => {});
    }
}

// --------------------------------------------------------------- Mouse and touch
const pointers = new Map();
let gesture = null;
let lastTap = { time: 0, x: 0, y: 0 };

const local = event => {
    const box = stage.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
};
// Where a stage point falls on the open book: side and distance from the spine (0 to 1).
function onPage(point) {
    const stop = stops[turn?.mode === 'settle' && turn.goal === 1 ? turn.to : at];
    const x = (point.x - view.spine - offsetOf(stop)) / view.width;
    const t = (point.y - view.top) / view.height;
    if (t < -0.03 || t > 1.03 || Math.abs(x) > 1.05) return null;
    if (!(x >= 0 ? stop.right : stop.left)) return null;
    return { x, t: clamp(t, 0, 1) };
}
const leadFrom = t => clamp((t - 0.5) * 1.1, -0.5, 0.5);

function startDrag(point) {
    const spot = onPage(gesture.origin);
    const dx = point.x - gesture.origin.x;
    if (!spot || turn?.mode === 'settle') return false;
    // On one page a swipe says where to go. On two, the side that is held does.
    const dir = single ? -Math.sign(dx) : spot.x >= 0 ? 1 : -1;
    const to = at + dir;
    if (!stops[to] || !canAnimate(to) || !isReady(to) || (!turn && dx * dir > 0)) return false;
    if (turn && turn.to !== to) dropTurn();
    if (!turn) beginTurn(to, leadFrom(spot.t));
    turn.mode = 'drag';
    turn.goal = turn.p;
    // On one page the view moves too, so the outer edge is what follows the finger.
    gesture.grip = single ? 1 : clamp(Math.abs(spot.x), 0.5, 1);
    gesture.t = spot.t;
    gesture.lead = turn.lead;
    gesture.from = heldAt(turn.p);
    gesture.kind = 'turn';
    gesture.origin = point;
    return true;
}
// Screen position of the held point for a given progress, relative to the spine at rest.
const heldAt = p => offsetAt(p) + (turn.slide ? 0 : turn.dir * view.width * reach(gesture.grip, gesture.t, p, turn.lead));

function drag(point) {
    if (!turn.slide) turn.lead = clamp(gesture.lead + (point.y - gesture.origin.y) / view.height * 0.7, -0.6, 0.6);
    const target = gesture.from + point.x - gesture.origin.x;
    let low = 0, high = 1;
    for (let i = 0; i < 18; i++) {
        const middle = (low + high) / 2;
        if ((heldAt(middle) - target) * turn.dir > 0) low = middle; else high = middle;
    }
    turn.goal = clamp(low, 0, 0.995);
}

stage.addEventListener('pointerdown', event => {
    if (event.button) return;
    const point = local(event);
    pointers.set(event.pointerId, point);
    if (pointers.size === 2) {
        if (gesture?.kind === 'turn') release(false);
        if (turn?.mode === 'peek') dropTurn();
        const [one, two] = [...pointers.values()];
        gesture = { kind: 'pinch', distance: Math.hypot(one.x - two.x, one.y - two.y), scale: zoom.scale };
        return;
    }
    gesture = { kind: 'press', origin: point, last: point, time: event.timeStamp };
    if (event.pointerType === 'mouse') event.preventDefault();
});

stage.addEventListener('pointermove', event => {
    const point = local(event);
    if (!pointers.has(event.pointerId)) {
        if (event.pointerType === 'mouse') peek(point);
        return;
    }
    pointers.set(event.pointerId, point);
    if (!gesture || gesture.kind === 'ignored') return;
    if (gesture.kind === 'pinch') {
        if (pointers.size < 2 || turn) return;
        const [one, two] = [...pointers.values()];
        const middle = { x: (one.x + two.x) / 2, y: (one.y + two.y) / 2 };
        if (gesture.middle) applyZoom(zoom.scale, zoom.x + middle.x - gesture.middle.x, zoom.y + middle.y - gesture.middle.y);
        gesture.middle = middle;
        zoomAt(middle, gesture.scale * Math.hypot(one.x - two.x, one.y - two.y) / gesture.distance);
        return;
    }
    const dx = point.x - gesture.origin.x, dy = point.y - gesture.origin.y;
    if (gesture.kind === 'press' && Math.hypot(dx, dy) > 7) {
        if (zoom.scale > 1) gesture.kind = 'pan';
        else if (Math.abs(dx) < Math.abs(dy) * 0.8) gesture.kind = 'ignored';
        else if (!startDrag(point)) gesture.kind = 'swipe';
        if (gesture.kind === 'pan' || gesture.kind === 'turn') {
            stage.setPointerCapture(event.pointerId);
            viewer.classList.add('is-held');
        }
    }
    // No sheet can follow the finger: one is still landing, the pages are loading,
    // or the reader asked for less motion. The swipe still has to work.
    if (gesture.kind === 'swipe' && Math.abs(dx) > 36) {
        gesture.kind = 'ignored';
        step(-Math.sign(dx));
    }
    if (gesture.kind === 'pan') applyZoom(zoom.scale, zoom.x + point.x - gesture.last.x, zoom.y + point.y - gesture.last.y);
    if (gesture.kind === 'turn' && turn?.mode === 'drag') drag(point);
    gesture.last = point;
});

function lift(event) {
    if (!pointers.delete(event.pointerId)) return;
    const ended = gesture;
    viewer.classList.remove('is-held');
    if (pointers.size) {
        // One finger left after a pinch keeps moving the page.
        const [rest] = pointers.values();
        gesture = zoom.scale > 1 ? { kind: 'pan', origin: rest, last: rest } : { kind: 'ignored' };
        return;
    }
    gesture = null;
    if (!ended) return;
    if (ended.kind === 'turn' && turn?.mode === 'drag') {
        const flick = turn.speed * 1000;
        release(event.type !== 'pointercancel' && (flick > 0.55 || (turn.p > 0.33 && flick > -0.4)));
    } else if (ended.kind === 'press' && event.type === 'pointerup' && event.timeStamp - ended.time < 450) tap(ended.origin, event.timeStamp);
}
// On the window, because a mouse can be released outside the stage.
window.addEventListener('pointerup', lift);
window.addEventListener('pointercancel', lift);
stage.addEventListener('pointerleave', event => { if (!pointers.has(event.pointerId)) endPeek(); });

function tap(point, time) {
    const again = time - lastTap.time < 320 && Math.hypot(point.x - lastTap.x, point.y - lastTap.y) < 30;
    lastTap = again ? { time: 0, x: 0, y: 0 } : { time, ...point };
    if (zoom.scale > 1) { if (again) resetZoom(); return; }
    const spot = onPage(point);
    const across = point.x / view.stageWidth;
    if (single ? across > 1 - EDGE : spot?.x > 1 - EDGE) return step(1);
    if (single ? across < EDGE : spot?.x < EDGE - 1) return step(-1);
    if (again && spot) zoomAt(point, 2.5);
}

// The corner lifts when the mouse comes close, to show that it can be dragged.
function peek(point) {
    if (zoom.scale > 1 || gesture || (turn && turn.mode !== 'peek') || single) return;
    const spot = onPage(point);
    const dir = spot && Math.abs(spot.x) > 0.86 ? Math.sign(spot.x) : 0;
    viewer.classList.toggle('is-edge', Boolean(dir));
    if (!dir || !stops[at + dir] || !canAnimate(at + dir) || !isReady(at + dir)) return endPeek();
    if (turn && turn.dir !== dir) return endPeek();
    if (!turn) beginTurn(at + dir, spot.t > 0.5 ? 0.5 : -0.5);
    turn.goal = 0.085;
}
function endPeek() {
    viewer.classList.remove('is-edge');
    if (turn?.mode === 'peek') turn.goal = 0;
}

let swiped = 0, swipeTimer = 0;
stage.addEventListener('wheel', event => {
    if (event.ctrlKey) {
        event.preventDefault();
        zoomAt(local(event), zoom.scale * Math.exp(-event.deltaY * 0.012));
    } else if (zoom.scale > 1) {
        event.preventDefault();
        applyZoom(zoom.scale, zoom.x - event.deltaX, zoom.y - event.deltaY);
    } else if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
        // Two-finger swipe on a trackpad: one turn for each gesture.
        event.preventDefault();
        clearTimeout(swipeTimer);
        swipeTimer = setTimeout(() => { swiped = 0; }, 160);
        if (swiped === null) return;
        swiped += event.deltaX;
        if (Math.abs(swiped) > 60) { step(Math.sign(swiped)); swiped = null; }
    }
}, { passive: false });

// ------------------------------------------------------------------------ Sound
let audio = null;
let soundOn = false;
try { soundOn = localStorage.getItem('annex-sound') === 'on'; } catch { /* The viewer works without storage. */ }
function rustle() {
    if (!soundOn) return;
    try {
        audio ||= new (window.AudioContext || window.webkitAudioContext)();
        audio.resume();
        const length = 0.62 + Math.random() * 0.12, now = audio.currentTime + 0.05;
        const noise = audio.createBuffer(1, audio.sampleRate * length, audio.sampleRate);
        const samples = noise.getChannelData(0);
        let grain = 1;
        for (let i = 0; i < samples.length; i++) {
            if (i % 220 === 0) grain = 0.35 + Math.random() * 0.65;
            samples[i] = (Math.random() * 2 - 1) * grain;
        }
        const source = audio.createBufferSource(), band = audio.createBiquadFilter(), volume = audio.createGain();
        source.buffer = noise;
        band.type = 'bandpass';
        band.Q.value = 0.7;
        band.frequency.setValueAtTime(1900, now);
        band.frequency.linearRampToValueAtTime(4600, now + length * 0.45);
        band.frequency.linearRampToValueAtTime(1300, now + length);
        volume.gain.setValueAtTime(0, now);
        volume.gain.linearRampToValueAtTime(0.16, now + length * 0.18);
        volume.gain.linearRampToValueAtTime(0.06, now + length * 0.6);
        volume.gain.linearRampToValueAtTime(0.2, now + length * 0.82);
        volume.gain.linearRampToValueAtTime(0, now + length);
        source.connect(band).connect(volume).connect(audio.destination);
        source.start(now);
    } catch { /* No audio: the page still turns. */ }
}
button('sound').setAttribute('aria-pressed', soundOn);

// ----------------------------------------------------------------------- Search
// Pages are images, so the browser cannot find text in them. The index has each
// sheet's street and name, and search.json has what the author ticked on it.
const query = dialog.querySelector('input');
const results = dialog.querySelector('.annex-results');
const report = dialog.querySelector('.annex-search__status');
const plain = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const words = text => plain(text).match(/[<>]?[a-z0-9]+(?:\.[0-9])?/g) || [];
const SKIPPED = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'en', 'con', 'y', 'o', 'calle', 'ficha', 'numero']);

const entries = [...index.querySelectorAll('a')].map(link => {
    const id = link.hash.slice(1);
    const town = link.closest('ol').previousElementSibling.firstChild.textContent.trim();
    const code = link.querySelector('b')?.textContent || '';
    return { id, code, link, town: code && town, main: words(link.querySelector('span').textContent), place: words(town), facts: [] };
});

let facts = null;
function loadFacts() {
    facts ||= fetch(new URL(viewer.dataset.search).pathname).then(answer => {
        if (!answer.ok) throw new Error(answer.status);
        return answer.json();
    }).then(all => {
        for (const entry of entries) entry.facts = (all[entry.id] || []).map(text => ({ text, words: words(text) }));
        if (query.value) search();
    }).catch(() => { facts = null; });
}

// Words match from their start, so "mamp" finds "mampostería". Numbers match whole,
// Roman ones too: 1 is not 12, and XVII is not XVIII.
const isNumber = word => /^(\d+|[ivx]+)$/.test(word);
const matches = (list, term) => list.some(word => word === term || (word.startsWith(term) && !isNumber(word)));
function score(entry, term) {
    if (entry.code && /^\d+$/.test(term) && Number(term) === Number(entry.code)) return { points: 8 };
    if (matches(entry.main, term)) return { points: 5 };
    if (matches(entry.place, term)) return { points: 3 };
    const found = entry.facts.filter(fact => matches(fact.words, term));
    return found.length ? { points: 1, found } : null;
}

function search() {
    const terms = words(query.value).filter(term => !SKIPPED.has(term));
    index.hidden = terms.length > 0;
    results.hidden = !terms.length;
    results.replaceChildren();
    if (!terms.length) { report.textContent = report.dataset.help; return; }
    const hits = [];
    for (const entry of entries) {
        const scores = terms.map(term => score(entry, term));
        if (scores.every(Boolean)) hits.push({
            entry,
            points: scores.reduce((sum, { points }) => sum + points, 0),
            why: [...new Set(scores.flatMap(({ found = [] }) => found.slice(0, 2)).map(fact => fact.text))],
        });
    }
    hits.sort((a, b) => b.points - a.points);
    for (const { entry, why } of hits) {
        const item = document.createElement('li'), link = entry.link.cloneNode(true);
        const detail = document.createElement('small');
        detail.textContent = [entry.town, ...why].filter(Boolean).join(' · ');
        link.querySelector('span').append(detail);
        item.append(link);
        results.append(item);
    }
    const number = terms.length === 1 && /^\d+$/.test(terms[0]) && pages[terms[0] - 1];
    if (number) {
        const link = document.createElement('a');
        link.href = '#p-' + number.number;
        link.textContent = viewer.dataset.pageOf.replace('{current}', number.number).replace('{total}', pages.length);
        results.append(document.createElement('li'));
        results.lastChild.append(link);
    }
    const count = results.children.length;
    report.textContent = count ? report.dataset.results.replace('{n}', count) : report.dataset.none;
}
query.addEventListener('input', search);
query.addEventListener('focus', loadFacts);
query.addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); results.querySelector('a')?.click(); }
});

// --------------------------------------------------------------------- Controls
function setFull(full) {
    viewer.classList.toggle('is-full', full);
    button('fullscreen').setAttribute('aria-pressed', full);
    document.documentElement.classList.toggle('annex-full', full);
    for (const element of document.querySelectorAll('.site-header, .site-footer, .cta-section, .annex-header')) element.inert = full;
}
const actions = {
    previous: () => step(-1),
    next: () => step(1),
    index() {
        showDialog(dialog, button('index'));
        loadFacts();
        // On a phone the keyboard would hide the index, so it waits for a tap.
        if (matchMedia('(pointer: fine)').matches) query.select();
    },
    zoom: () => zoom.scale > 1 ? resetZoom() : zoomAt({ x: view.stageWidth / 2, y: view.top }, single ? 2.2 : 1.9),
    sound() {
        soundOn = !soundOn;
        button('sound').setAttribute('aria-pressed', soundOn);
        try { localStorage.setItem('annex-sound', soundOn ? 'on' : 'off'); } catch { /* The choice lasts for this visit. */ }
        rustle();
    },
    fullscreen() {
        const full = !viewer.classList.contains('is-full');
        setFull(full);
        // iPhone has no fullscreen for pages; there the viewer covers the window.
        if (full) viewer.requestFullscreen?.().catch(() => {});
        else if (document.fullscreenElement) document.exitFullscreen();
    },
};
viewer.addEventListener('click', event => {
    const pressed = event.target.closest('[data-action]');
    if (pressed) actions[pressed.dataset.action]();
});
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) setFull(false); });

dialog.append(index);
dialog.addEventListener('click', event => {
    if (event.target === dialog || event.target.closest('.annex-dialog__close')) return dialog.close();
    const link = event.target.closest('a[href^="#"]');
    if (!link) return;
    event.preventDefault();
    dialog.close();
    goToPage(pageFromHash(link.hash));
});

document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    if (document.querySelector('dialog[open]') || event.target.closest('input, textarea, select, [contenteditable]')) return;
    const inside = viewer.contains(document.activeElement) || viewer.classList.contains('is-full');
    const last = stops.length - 1;
    if (event.key === 'ArrowRight' || (inside && event.key === 'PageDown')) step(1);
    else if (event.key === 'ArrowLeft' || (inside && event.key === 'PageUp')) step(-1);
    else if (inside && event.key === 'Home') go(0);
    else if (inside && event.key === 'End') go(last);
    else if (event.key === 'Escape' && zoom.scale > 1) resetZoom();
    else if (event.key === 'Escape' && viewer.classList.contains('is-full')) actions.fullscreen();
    else return;
    event.preventDefault();
});
window.addEventListener('hashchange', () => {
    // Other links on the page, such as the skip link, also change the hash.
    const page = pageFromHash() || (location.hash ? null : pages[0]);
    if (page) goToPage(page);
});

canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    renderer = null;
    textures.clear();
    dropTurn();
    canvas.style.visibility = 'hidden';
});
canvas.addEventListener('webglcontextrestored', () => {
    startRenderer();
    renderer?.resize(view.stageWidth, view.stageHeight + 2 * view.bleed);
});

// ------------------------------------------------------------------------ Start
viewer.classList.toggle('has-fullscreen', Boolean(document.fullscreenEnabled));
const linked = pageFromHash();
viewer.hidden = false;
try {
    startRenderer();
    layout();
    if (linked) {
        at = stopOf(linked);
        showStop();
    }
} catch (error) {
    // Better the plain list of pages than an empty desk.
    viewer.hidden = true;
    viewer.after(index);
    document.documentElement.classList.remove('annex-js');
    throw error;
}
new ResizeObserver(layout).observe(stage);

// A closed book lifts its corner once, as an invitation.
if (!linked) setTimeout(() => {
    if (turn || at || zoom.scale > 1 || pointers.size || dialog.open || !canAnimate(1) || !isReady(1)) return;
    beginTurn(1, 0.5).goal = 0.16;
    setTimeout(endPeek, 750);
}, 1300);
})();
