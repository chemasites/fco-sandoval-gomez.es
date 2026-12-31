// The author's photos: made smaller here, kept in the private repository, copied to the site when the text is published.
import { fromRoot } from './texts.js';

// As wide as the site keeps them: MAX_WIDTH in .github/scripts/content-images.js.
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

export function openPhotos({ drafts, onChange }) {
    const { folder } = drafts;
    const uploads = new Set();
    // Address in the text -> { state, url, blob, loading }. State: ready, sending, failed, missing or unloaded.
    const known = new Map();

    function start(address) {
        const uploading = upload(address);
        uploads.add(uploading);
        uploading.finally(() => uploads.delete(uploading));
    }

    async function upload(address) {
        const photo = known.get(address);
        photo.state = 'sending';
        onChange();
        try {
            const bytes = new Uint8Array(await photo.blob.arrayBuffer());
            await drafts.inOrder(() => drafts.write(address.slice(folder.length), bytes, 'Foto nueva'));
            photo.state = 'ready';
        } catch {
            photo.state = 'failed';
        }
        onChange();
    }

    function load(address) {
        const photo = { state: 'ready' };
        known.set(address, photo);
        // A photo never changes: the browser may keep it, and only asks whether it is still there.
        photo.loading = drafts.file(address.slice(folder.length), 'no-cache').then(async answer => {
            photo.url = URL.createObjectURL(await answer.blob());
        }).catch(error => { photo.state = error.status === 404 ? 'missing' : 'unloaded'; });
        return photo;
    }

    return {
        async add(file) {
            const blob = await shrink(file);
            const address = `${folder}fotos/${newId()}.jpg`;
            known.set(address, { url: URL.createObjectURL(blob), blob });
            start(address);
            return address;
        },
        state: address => known.get(address)?.state ?? 'ready',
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
            return addresses().every(address => !['failed', 'missing'].includes(known.get(address)?.state));
        },
    };
}
