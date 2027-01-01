// The first panel of this site kept the texts of this browser under `escribir:`. Gives them the names that the panel has now.
(() => {
    const KINDS = { 'nuevo-articulo': 'articulo', 'nuevo-trabajo': 'trabajo', 'nueva-investigacion': 'investigacion', 'nueva-publicacion': 'publicacion' };
    const carry = key => {
        const now = key.replace('escribir:', 'admin:');
        const { text, ...rest } = JSON.parse(localStorage.getItem(key));
        const { link_url: url, ...fields } = text.fields;
        const carried = { ...text, kind: KINDS[text.kind], fields: { ...fields, ...(url !== undefined && { url }) } };
        if (!localStorage.getItem(now)) localStorage.setItem(now, JSON.stringify({ ...rest, text: carried }));
        localStorage.removeItem(key);
    };
    let keys = [];
    try { keys = Object.keys(localStorage).filter(name => name.startsWith('escribir:')); } catch { /* This browser keeps nothing. */ }
    for (const key of keys) {
        try { carry(key); } catch { /* The old text stays where it was. */ }
    }
})();
