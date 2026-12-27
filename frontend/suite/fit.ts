// Steam themes can turn a page into a grid, or give its parts a new order. What Vaporkit adds between Steam's own
// parts then lands somewhere else than where it is in the page. These two keep it next to the part it belongs to.

/** `el` stands right after `spot` in the page: make it look that way too, whatever the theme does with their parent.
 *  `margin` is the one it keeps in a grid (a theme may give every part it doesn't know its own). */
export function followNeighbour(el: HTMLElement, spot: Element, margin = '') {
	const view = el.ownerDocument.defaultView;
	const parent = el.parentElement;
	if (!view || !parent) return;
	const display = view.getComputedStyle(parent).display;
	const grid = /grid/.test(display);
	const set = (k: string, v: string) => {
		if (el.style.getPropertyValue(k) === v) return;
		if (v) el.style.setProperty(k, v, 'important');
		else el.style.removeProperty(k);
	};
	set('order', grid || /flex/.test(display) ? view.getComputedStyle(spot).order || '0' : '');
	set('grid-column', grid ? '1 / -1' : '');
	set('grid-row', grid ? 'auto' : '');
	if (margin) set('margin', grid ? margin : '');
}

/** [red, green, blue, alpha] of a computed colour, or undefined. */
export function rgba(c: string): number[] | undefined {
	const m = /^rgba?\(([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:[,/ ]+([\d.]+))?\)$/.exec(c);
	return m ? [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])] : undefined;
}

const light = (c: number[]) => {
	const [r, g, b] = c.map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** WCAG contrast of two colours (1 to 21); undefined when one of them is see-through or not a plain colour. */
export function contrast(a: string, b: string): number | undefined {
	const [x, y] = [rgba(a), rgba(b)];
	if (!x || !y || x[3] < 0.5 || y[3] < 0.5) return undefined;
	const [p, q] = [light(x), light(y)];
	return (Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05);
}
