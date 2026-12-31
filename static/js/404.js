// GitHub Pages serves the root 404 for every language.
(function() {
    var locale = location.pathname.split('/')[1];
    if (locale === 'en' || locale === 'it') location.replace('/' + locale + '/404/');
})();
