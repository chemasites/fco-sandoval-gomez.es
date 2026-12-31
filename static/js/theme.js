// Runs before the page is drawn, so a dark page does not flash white.
(function() {
    var theme;
    try { theme = localStorage.getItem('theme'); } catch (error) { /* Use the system preference. */ }
    if (theme === 'dark' || (!theme && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
        document.documentElement.classList.add('theme-dark');
    }
})();
