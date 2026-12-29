/** windows that hold Tab, the newest last: only that one acts */
const held: HTMLElement[] = [];
/** Something opened over the window (another window of ours, a Steam menu or question) keeps Tab for itself. */
const OVER = '[role=dialog],[role=menu],[role=listbox],.contextMenu,.ModalPosition,.DialogMenuPosition,#sls-win';

const QUIET = ['blur', 'focusout', 'change'];
/** Call before `root` is removed: takes the text cursor out of its fields. When a field is removed with the cursor in it,
 *  Steam's browser keeps working out where that cursor is, in every frame, and the page needs twice the processor time.
 *  Leaving the field is not enough: the (empty) selection that stays in it has to go too.
 *  Also works when Steam removed `root` first: what is left of the cursor is then on the page itself.
 *  No event is sent (removing a field sends none either), so a half-typed value is not saved by closing. */
export function letGo(root: HTMLElement | undefined | null) {
	const doc = root?.ownerDocument;
	const view = doc?.defaultView;
	if (!doc || !view) return;
	const at = doc.activeElement as HTMLElement | null;
	const inside = !!at && at !== doc.body && root!.contains(at);
	// something else has the cursor now: hands off
	if (!inside && at && at.matches('input, textarea, [contenteditable]')) return;
	const sel = doc.getSelection();
	// text marked somewhere else on the page stays marked
	// (after Steam removed `root`, the browser says there is no range, and still needs to be told to let go)
	const ours = !!sel && (!sel.rangeCount || sel.isCollapsed || root!.contains(sel.anchorNode));
	const quiet = (e: Event) => e.stopImmediatePropagation();
	QUIET.forEach((t) => view.addEventListener(t, quiet, true));
	try {
		if (inside) at!.blur();
		if (inside || ours) sel?.removeAllRanges();
	} finally {
		QUIET.forEach((t) => view.removeEventListener(t, quiet, true));
	}
}

/** Tab goes round inside `root` (a full-size window over Steam): what is behind it can't be used while it is open. Returns the function that stops it: call it before the window is removed. */
export function trapTab(root: HTMLElement): () => void {
	const doc = root.ownerDocument;
	held.push(root);
	const onKey = (e: KeyboardEvent) => {
		if (e.key !== 'Tab' || !root.isConnected || held.filter((x) => x.isConnected).pop() !== root) return;
		const over = (doc.activeElement as HTMLElement | null)?.closest?.(OVER);
		if (over && !root.contains(over) && !over.contains(root)) return;
		const all = [...root.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select,textarea,a[href],[tabindex="0"]')].filter((x) => x.offsetParent !== null && x.tabIndex >= 0);
		if (!all.length) return;
		const at = doc.activeElement;
		const i = all.indexOf(at as HTMLElement);
		if (root.contains(at) && (e.shiftKey ? i !== 0 : i !== all.length - 1)) return;
		e.preventDefault();
		e.stopPropagation();
		all[e.shiftKey ? all.length - 1 : 0].focus();
	};
	doc.addEventListener('keydown', onKey, true);
	return () => {
		doc.removeEventListener('keydown', onKey, true);
		const i = held.indexOf(root);
		if (i >= 0) held.splice(i, 1);
		letGo(root);
	};
}
