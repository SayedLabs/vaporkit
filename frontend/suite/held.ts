/** Tells whether a mouse button is down in `root` (for 3 s at most). A redraw between press and release would swap the
 *  button under the mouse, and its click would be lost: whoever redraws by itself waits until this says no. */
export function mouseHeld(root: HTMLElement): { held: () => boolean; stop: () => void } {
	const view = root.ownerDocument.defaultView;
	const ends = ['mouseup', 'dragend', 'blur'];
	let since = 0;
	const down = () => void (since = Date.now());
	const up = (e: Event) => {
		if (e.type !== 'blur' || e.target === view) since = 0;
	};
	root.addEventListener('mousedown', down, true);
	ends.forEach((n) => view?.addEventListener(n, up, true));
	return {
		held: () => Date.now() - since < 3000,
		stop: () => {
			root.removeEventListener('mousedown', down, true);
			ends.forEach((n) => view?.removeEventListener(n, up, true));
		},
	};
}

const pressed = new WeakMap<Document, { at: number; on: Node | null }>();
/** Remembers where the mouse button goes down in this window (for whenFree). */
export function watchMouse(doc: Document) {
	const view = doc.defaultView;
	if (!view || pressed.has(doc)) return;
	const p = { at: 0, on: null as Node | null };
	pressed.set(doc, p);
	doc.addEventListener('mousedown', (e) => ((p.at = Date.now()), (p.on = e.target as Node)), true);
	for (const n of ['mouseup', 'dragend', 'blur']) view.addEventListener(n, (e) => (n !== 'blur' || e.target === view) && (p.on = null), true);
}
const later = new WeakMap<Element, () => void>();
/** Runs `redraw` now, or as soon as the mouse button that is down in `el` is up again and its click is done (after 3 s
 *  at the latest). Only the newest redraw of an element is kept. */
export function whenFree(el: Element, redraw: () => void) {
	const p = pressed.get(el.ownerDocument);
	const held = () => !!p?.on && Date.now() - p.at < 3000 && el.contains(p.on);
	if (!later.has(el) && !held()) return redraw();
	const first = !later.has(el);
	later.set(el, redraw);
	if (!first) return;
	const look = () => {
		if (held()) return void setTimeout(look, 60);
		const fn = later.get(el);
		later.delete(el);
		if (el.isConnected) fn?.();
	};
	setTimeout(look, 60);
}
