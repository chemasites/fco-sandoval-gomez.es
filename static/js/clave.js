// Opens the page sealed by .github/scripts/lock-page.js.
(() => {
    const REMEMBERED = 'author-key';
    const main = document.querySelector('main');
    const form = main.querySelector('form');
    const status = form.querySelector('[role="status"]');
    const [iterations, salt, iv, sealed] = form.dataset.sealed.split('.');
    const bytes = text => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));

    async function deriveKey(password) {
        const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
        const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(salt), iterations: Number(iterations) }, material, 256);
        return btoa(String.fromCharCode(...new Uint8Array(bits)));
    }

    async function open(key) {
        const aes = await crypto.subtle.importKey('raw', bytes(key), 'AES-GCM', false, ['decrypt']);
        const html = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(iv) }, aes, bytes(sealed));
        try { localStorage.setItem(REMEMBERED, key); } catch { /* Asks again next time. */ }
        document.open();
        document.write(new TextDecoder().decode(html));
        document.close();
    }

    function show() {
        main.hidden = false;
        form.elements.password.focus();
    }

    form.addEventListener('submit', async event => {
        event.preventDefault();
        status.textContent = 'Entrando…';
        try {
            await open(await deriveKey(form.elements.password.value.trim().normalize('NFC')));
        } catch (error) {
            status.textContent = error.name === 'OperationError' ? 'Contraseña incorrecta.' : 'No se ha podido abrir la página. Recárgala e inténtalo de nuevo.';
            form.elements.password.select();
        }
    });

    let key = null;
    try { key = localStorage.getItem(REMEMBERED); } catch { /* Asks every time. */ }
    if (key) open(key).catch(show);
    else show();
})();
