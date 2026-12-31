// Counts the visits for Monitor.io (Cronitor until 2026). Its program is served from this site in a fixed version, so nobody
// else can change what runs here. After changing the version, read what changed and run `npm run vendor`.
import '../node_modules/@cronitorio/cronitor-rum/dist/rumscript.js';

window.cronitor('config', { clientKey: document.currentScript.dataset.key });
