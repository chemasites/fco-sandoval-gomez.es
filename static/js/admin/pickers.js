// A list, a calendar and a clock with the look of the site: each browser draws its own in another way. To the rest of the page
// they are like an input: they have a `value` and send the event `input`.
import { element } from './dom.js';

const clickable = (className, text, act) => {
    const button = element('button', className, text);
    button.type = 'button';
    button.addEventListener('click', act);
    return button;
};

class Picker extends HTMLElement {
    static observedAttributes = ['aria-invalid'];

    label = '';
    empty = '';
    required = false;
    readOnly = false;
    #value = '';
    #byKey = false;
    #leave = ({ target }) => { if (!this.contains(target)) this.close(); };

    constructor() {
        super();
        this.addEventListener('pointerdown', () => { this.#byKey = false; });
        this.addEventListener('keydown', event => {
            this.#byKey = event.key === 'Enter' || event.key === ' ';
            if (event.key !== 'Escape' || !this.isOpen) return;
            event.preventDefault();
            this.close(true);
        });
        // A press says nothing of where the focus goes. The keyboard does.
        this.addEventListener('focusout', ({ relatedTarget }) => { if (relatedTarget && !this.contains(/** @type {Node} */ (relatedTarget))) this.close(); });
    }

    setup({ label, empty, required }) {
        this.close();
        Object.assign(this, { label, empty, required });
        this.button = clickable('pick-button', '', () => this.press());
        this.button.setAttribute('aria-expanded', 'false');
        this.panel = element('div', 'pick-panel');
        this.panel.hidden = true;
        // Over the page on a phone, so that a tap outside only closes.
        this.back = element('div', 'pick-back');
        this.back.hidden = true;
        this.back.addEventListener('click', () => this.close(true));
        this.replaceChildren(this.button, this.back, this.panel);
        this.#draw();
    }

    get value() { return this.#value; }
    set value(value) {
        this.#value = value;
        this.#draw();
    }

    get isOpen() { return Boolean(this.panel && !this.panel.hidden); }

    #draw() {
        if (!this.button) return;
        this.button.textContent = this.words(this.#value) || this.empty;
        this.button.classList.toggle('is-empty', !this.#value);
        this.name();
    }

    words(value) { return value; }
    name() {
        const shown = this.button.textContent;
        this.button.setAttribute('aria-label', shown.startsWith(`${this.label}: `) ? shown : `${this.label}: ${shown}`);
    }
    // Enter and the space bar press the button too. A screen reader also presses it, without a key: that one only closes.
    press() {
        const byKey = this.#byKey;
        this.#byKey = false;
        if (!this.isOpen) this.open();
        else if (byKey) this.accept();
        else this.close(true);
    }

    accept() { this.close(true); }

    open() {
        if (this.readOnly || this.isOpen) return;
        this.panel.replaceChildren(element('p', 'pick-name', this.label), ...this.fill());
        this.panel.hidden = false;
        this.back.hidden = false;
        this.button.setAttribute('aria-expanded', 'true');
        document.addEventListener('pointerdown', this.#leave);
        this.panel.classList.remove('is-end');
        this.panel.classList.toggle('is-end', this.panel.getBoundingClientRect().right > document.documentElement.clientWidth);
        this.panel.scrollIntoView({ block: 'nearest' });
        this.start();
    }

    fill() { return []; }
    start() {}

    close(andReturn = false) {
        if (!this.isOpen) return;
        this.panel.hidden = true;
        this.back.hidden = true;
        this.button.setAttribute('aria-expanded', 'false');
        document.removeEventListener('pointerdown', this.#leave);
        if (andReturn) this.button.focus();
    }

    choose(value, { stay = false } = {}) {
        if (!stay) this.close(true);
        if (value === this.#value) return;
        this.value = value;
        this.dispatchEvent(new Event('input', { bubbles: true }));
    }

    foot(...buttons) {
        const foot = element('div', 'pick-foot');
        foot.append(...buttons);
        if (!this.required && this.#value) foot.append(clickable('pick-clear', 'Quitar', () => this.choose('')));
        return foot;
    }

    focus() { this.button.focus(); }
    disconnectedCallback() { this.close(); }
    attributeChangedCallback(name, _, value) {
        if (value === null) this.button?.removeAttribute(name);
        else this.button?.setAttribute(name, value);
    }
}

let lists = 0;
// The focus stays on the button, which says to a screen reader where he is in the list.
class Choice extends Picker {
    options = [];
    #list;
    #at = 0;

    constructor() {
        super();
        this.addEventListener('keydown', event => this.#key(event));
    }

    setup(field) {
        super.setup(field);
        this.options = [...(field.required ? [] : ['']), ...field.options];
        lists += 1;
        this.#list = element('div', 'pick-list');
        this.#list.id = `pick-list-${lists}`;
        this.#list.setAttribute('role', 'listbox');
        this.#list.setAttribute('aria-label', field.label);
        this.button.setAttribute('role', 'combobox');
        this.button.setAttribute('aria-haspopup', 'listbox');
        this.button.setAttribute('aria-controls', this.#list.id);
        this.panel.addEventListener('mousedown', event => event.preventDefault());
    }

    // What is chosen is the value of a combobox, and not part of its name.
    name() { this.button.setAttribute('aria-label', this.label); }

    fill() {
        this.#list.replaceChildren(...this.options.map((option, index) => {
            const line = element('div', 'pick-option', option || `Sin ${this.label.toLowerCase()}`);
            line.id = `${this.#list.id}-${index}`;
            line.setAttribute('role', 'option');
            line.setAttribute('aria-selected', String(option === this.value));
            line.addEventListener('click', () => this.choose(option));
            return line;
        }));
        return [this.#list];
    }

    start() {
        this.button.focus();
        this.#go(this.options.indexOf(this.value));
    }

    #go(index) {
        this.#at = Math.min(Math.max(index, 0), this.options.length - 1);
        Array.from(this.#list.children).forEach((line, place) => line.classList.toggle('is-active', place === this.#at));
        const line = this.#list.children[this.#at];
        this.button.setAttribute('aria-activedescendant', line.id);
        line.scrollIntoView({ block: 'nearest' });
    }

    close(andReturn) {
        super.close(andReturn);
        this.button?.removeAttribute('aria-activedescendant');
    }

    accept() { this.choose(this.options[this.#at]); }

    #key(event) {
        const { key } = event;
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        const moves = { ArrowDown: this.#at + 1, ArrowUp: this.#at - 1, Home: 0, End: this.options.length - 1 };
        if (key in moves) {
            event.preventDefault();
            if (this.isOpen) this.#go(moves[key]);
            else this.open();
        } else if (/^[\p{L}\p{N}]$/u.test(key)) {
            this.open();
            if (!this.isOpen) return;
            const after = [...this.options.keys()].map(index => (this.#at + 1 + index) % this.options.length);
            const found = after.find(index => this.options[index].toLowerCase().startsWith(key.toLowerCase()));
            if (found !== undefined) this.#go(found);
        }
    }
}

const inSpanish = (day, options) => day.toLocaleDateString('es-ES', { ...options, timeZone: 'UTC' });
const LONG = { day: 'numeric', month: 'long', year: 'numeric' };
// A post written by hand may carry the hour too, or something that is not a day.
function dayOf(value) {
    const day = new Date(`${value.slice(0, 10)}T00:00:00Z`);
    return Number.isNaN(day.getTime()) ? null : day;
}
const valueOf = day => day.toISOString().slice(0, 10);
const later = (day, days) => new Date(day.getTime() + days * 24 * 60 * 60 * 1000);
// From Monday, as calendars are in Spain.
const weekday = day => (day.getUTCDay() + 6) % 7;
// The same day of another month, or its last one: a month after 31 January is 28 February.
function laterByMonths(day, months) {
    const first = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + months, 1));
    const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    return later(first, Math.min(day.getUTCDate(), last) - 1);
}
const today = () => new Date().toLocaleDateString('sv-SE');

class Calendar extends Picker {
    #day = new Date();
    #days;
    #month;
    #year;

    setup(field) {
        super.setup(field);
        this.button.setAttribute('aria-haspopup', 'dialog');
        this.panel.setAttribute('role', 'dialog');
        this.panel.setAttribute('aria-label', field.label);
    }

    words(value) {
        const day = dayOf(value);
        return day ? inSpanish(day, LONG) : value;
    }

    fill() {
        this.#day = dayOf(this.value) ?? dayOf(today());
        this.#month = element('span');
        this.#year = element('span');
        const step = (shown, months, name) => {
            const box = element('div', 'pick-step');
            shown.setAttribute('aria-live', 'polite');
            const move = (sign, title) => {
                const button = clickable(`pick-${sign < 0 ? 'before' : 'after'}`, '', () => this.#show(laterByMonths(this.#day, sign * months)));
                button.setAttribute('aria-label', title);
                return button;
            };
            box.append(move(-1, `${name} anterior`), shown, move(1, `${name} siguiente`));
            return box;
        };
        const head = element('div', 'pick-head');
        head.append(step(this.#month, 1, 'Mes'), step(this.#year, 12, 'Año'));
        const names = element('div', 'pick-weekdays');
        names.setAttribute('aria-hidden', 'true');
        names.append(...Array.from('LMXJVSD', letter => element('span', '', letter)));
        this.#days = element('div', 'pick-days');
        this.#days.setAttribute('role', 'grid');
        this.#days.setAttribute('aria-label', this.label);
        this.#days.addEventListener('keydown', event => this.#key(event));
        this.#show(this.#day);
        return [head, names, this.#days, this.foot(clickable('pick-today', 'Hoy', () => this.choose(today())))];
    }

    start() { this.#focusDay(); }
    #focusDay() { this.#days.querySelector('[tabindex="0"]').focus({ preventScroll: true }); }

    #show(day) {
        this.#day = day;
        this.#month.textContent = inSpanish(day, { month: 'long' });
        this.#year.textContent = String(day.getUTCFullYear());
        const first = later(day, 1 - day.getUTCDate());
        const from = later(first, -weekday(first));
        // Always six weeks, so that the buttons around do not move.
        this.#days.replaceChildren(...Array.from({ length: 6 }, (_, week) => {
            const row = element('div', 'pick-week');
            row.setAttribute('role', 'row');
            row.append(...Array.from({ length: 7 }, (_, place) => this.#cell(later(from, week * 7 + place))));
            return row;
        }));
    }

    #cell(day) {
        const value = valueOf(day);
        const cell = clickable('pick-day', String(day.getUTCDate()), () => this.choose(value));
        cell.dataset.day = value;
        cell.tabIndex = value === valueOf(this.#day) ? 0 : -1;
        cell.setAttribute('role', 'gridcell');
        cell.setAttribute('aria-label', inSpanish(day, { weekday: 'long', ...LONG }));
        cell.setAttribute('aria-selected', String(value === this.value.slice(0, 10)));
        if (value === today()) cell.setAttribute('aria-current', 'date');
        cell.classList.toggle('is-other', day.getUTCMonth() !== this.#day.getUTCMonth());
        return cell;
    }

    #key(event) {
        const day = this.#day;
        const months = event.shiftKey ? 12 : 1;
        const to = {
            ArrowLeft: () => later(day, -1),
            ArrowRight: () => later(day, 1),
            ArrowUp: () => later(day, -7),
            ArrowDown: () => later(day, 7),
            Home: () => later(day, -weekday(day)),
            End: () => later(day, 6 - weekday(day)),
            PageUp: () => laterByMonths(day, -months),
            PageDown: () => laterByMonths(day, months),
        }[event.key];
        if (!to) return;
        event.preventDefault();
        this.#show(to());
        this.#focusDay();
    }
}

const two = number => String(number).padStart(2, '0');
const HOURS = Array.from({ length: 24 }, (_, hour) => two(hour));
const MINUTES = Array.from({ length: 12 }, (_, step) => two(step * 5));
const COLUMNS = 6;

class Clock extends Picker {
    #hours;
    #minutes;

    setup(field) {
        super.setup(field);
        this.button.setAttribute('aria-haspopup', 'dialog');
        this.panel.setAttribute('role', 'dialog');
        this.panel.setAttribute('aria-label', field.label);
    }

    fill() {
        this.#hours = this.#group('Hora', HOURS, hour => {
            this.choose(`${hour}:${this.value.slice(3) || '00'}`, { stay: true });
            this.#mark();
            this.panel.lastElementChild.replaceWith(this.#end());
        });
        this.#minutes = this.#group('Minutos', MINUTES, minute => this.choose(`${this.value.slice(0, 2)}:${minute}`));
        this.#mark();
        return [this.#hours, element('p', 'pick-part', 'Minutos'), this.#minutes, this.#end()];
    }

    #end() { return this.foot(clickable('pick-done', 'Listo', () => this.close(true))); }

    start() { this.#hours.querySelector('[tabindex="0"]').focus({ preventScroll: true }); }

    #group(name, values, act) {
        const group = element('div', 'pick-numbers');
        group.setAttribute('role', 'group');
        group.setAttribute('aria-label', name);
        group.append(...values.map(value => {
            const button = clickable('pick-number', value, () => act(value));
            button.dataset.number = value;
            return button;
        }));
        group.addEventListener('keydown', event => {
            const buttons = Array.from(group.querySelectorAll('button'));
            const at = buttons.indexOf(/** @type {HTMLButtonElement} */ (event.target));
            const to = { ArrowLeft: at - 1, ArrowRight: at + 1, ArrowUp: at - COLUMNS, ArrowDown: at + COLUMNS, Home: 0, End: buttons.length - 1 }[event.key];
            if (to === undefined) return;
            event.preventDefault();
            if (!buttons[to]) return;
            buttons[at].tabIndex = -1;
            buttons[to].tabIndex = 0;
            buttons[to].focus();
        });
        return group;
    }

    #mark() {
        const [hour, minute] = this.value.split(':');
        for (const [group, chosen, first] of /** @type {const} */ ([[this.#hours, hour, '12'], [this.#minutes, minute, '00']])) {
            const known = group.querySelector(`[data-number="${chosen}"]`) ?? group.querySelector(`[data-number="${first}"]`);
            for (const button of group.querySelectorAll('button')) {
                button.setAttribute('aria-pressed', String(button.dataset.number === chosen));
                button.tabIndex = button === known ? 0 : -1;
                // Minutes of no hour say nothing.
                button.disabled = group === this.#minutes && !hour;
            }
        }
    }
}

customElements.define('desk-choice', Choice);
customElements.define('desk-date', Calendar);
customElements.define('desk-time', Clock);
