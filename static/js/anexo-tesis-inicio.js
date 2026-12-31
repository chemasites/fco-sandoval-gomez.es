// Hides the plain list of pages while the book loads, and brings it back if the book never starts.
document.documentElement.classList.add('annex-js');
addEventListener('load', function() {
    if (document.getElementById('annex-viewer').hidden) document.documentElement.classList.remove('annex-js');
});
