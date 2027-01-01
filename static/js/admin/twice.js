// Two presses for what cannot be taken back. A double click is one. The button waits for the second one as long as it takes,
// until he presses something else.
const SOON = 700;

// `onChange`: the buttons must be drawn again, since one of them has begun to wait or no longer does.
export function openTwice(onChange) {
    let asking = null;

    function ask(button) {
        asking?.removeAttribute('data-asking');
        asking = button;
        asking?.setAttribute('data-asking', '');
        onChange();
    }
    document.addEventListener('click', ({ target }) => { if (asking && !asking.contains(target)) ask(null); });
    document.addEventListener('keydown', ({ key }) => { if (asking && key === 'Escape') ask(null); });

    return {
        isAsking: button => asking === button,
        stop: () => ask(null),
        twice(button, words, act) {
            let asked = 0;
            button.addEventListener('click', () => {
                if (asking === button) {
                    if (Date.now() - asked < SOON) return;
                    ask(null);
                    act();
                    return;
                }
                asked = Date.now();
                ask(button);
                button.textContent = words;
            });
        },
    };
}
