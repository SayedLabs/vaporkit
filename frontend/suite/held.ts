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
