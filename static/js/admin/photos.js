// The author's photos: made smaller here, kept in the private repository, copied to the site when the text is published.
import { fromRoot } from './texts.js';

// As large as the site keeps them: MAX_WIDTH and MAX_HEIGHT in .github/scripts/content-images.js.
const WIDEST = 1600;
const TALLEST = 2000;

// The browser turns the photo upright, and writing it again leaves out where it was taken.
async function shrink(file) {
    const image = new Image();
    image.src = URL.createObjectURL(file);
    try {
        await image.decode();
        const scale = Math.min(1, WIDEST / image.naturalWidth, TALLEST / image.naturalHeight);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(image.naturalWidth * scale);
        canvas.height = Math.round(image.naturalHeight * scale);
        const context = canvas.getContext('2d');
        context.fillStyle = '#fff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        return await new Promise((done, fail) => canvas.toBlob(blob => (blob ? done(blob) : fail(new Error('No photo'))), 'image/jpeg', 0.88));
    } finally {
        URL.revokeObjectURL(image.src);
    }
}

// crypto.randomUUID only exists on secure pages, and the local demo is not one.
function newId() {
    const hex = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
    return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

// What he reads about a photo that is not there yet, or will not be.
const WORDS = {
    sending: 'Subiendo…',
    failed: 'La foto no se ha subido.',
    unread: 'No se puede leer esta foto. Quítala, guárdala como JPG y añádela otra vez.',
    missing: 'Esta foto no se llegó a subir. Quítala y añádela otra vez.',
    unloaded: 'No se ha podido cargar la foto.',
};

export function openPhotos({ drafts, onChange }) {
    const { folder } = drafts;
    const uploads = new Set();
    // Address in the text -> { state, url, blob, loading }. State: ready, or one of WORDS.
    const known = new Map();
    // One after another: several large photos at once fill the memory of a phone.
    let shrinking = Promise.resolve();

    function start(address) {
        const uploading = upload(address);
        uploads.add(uploading);
        uploading.finally(() => uploads.delete(uploading));
    }

    async function upload(address) {
        const photo = known.get(address);
        photo.state = 'sending';
        onChange();
        await photo.loading;
        try {
            const bytes = new Uint8Array(await photo.blob.arrayBuffer());
            await drafts.inOrder(() => drafts.write(address.slice(folder.length), bytes, 'Foto nueva'));
            photo.state = 'ready';
        } catch {
            photo.state = photo.blob ? 'failed' : 'unread';
        }
        onChange();
    }

    function load(address) {
        /** @type {Record<string, any>} */
        const photo = { state: 'ready' };
        known.set(address, photo);
        // A photo never changes: the browser may keep it, and only asks whether it is still there.
        photo.loading = drafts.file(address.slice(folder.length), 'no-cache').then(async answer => {
            photo.url = URL.createObjectURL(await answer.blob());
        }).catch(error => { photo.state = error.status === 404 ? 'missing' : 'unloaded'; }).finally(onChange);
        return photo;
    }

    return {
        // The address is good at once: the photo is read, made smaller and sent while he goes on writing.
        add(file) {
            const address = `${folder}fotos/${newId()}.jpg`;
            const photo = {};
            known.set(address, photo);
            shrinking = shrinking.then(() => shrink(file)).then(blob => { Object.assign(photo, { blob, url: URL.createObjectURL(blob) }); }, () => {});
            photo.loading = shrinking;
            start(address);
            return address;
        },
        state: address => known.get(address)?.state ?? 'ready',
        words: address => WORDS[known.get(address)?.state] ?? '',
        retry: address => (known.get(address).blob ? start(address) : load(address)),
        busy: () => uploads.size > 0,
        // Where the browser can load a photo that a text names. Empty when it cannot: its state says why.
        async url(address) {
            if (!address.startsWith(folder)) return fromRoot(address);
            const photo = known.get(address) ?? load(address);
            await photo.loading;
            return photo.url ?? '';
        },
        // False when a photo of the text did not arrive. He may add another while these go up: `addresses` gives them at the end.
        async settled(addresses) {
            while (uploads.size) await Promise.all(uploads);
            return addresses().every(address => !['failed', 'unread', 'missing'].includes(known.get(address)?.state));
        },
    };
}
