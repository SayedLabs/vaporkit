/** windows that hold Tab, the newest last: only that one acts */
const held: HTMLElement[] = [];
/** Something opened over the window (another window of ours, a Steam menu or question) keeps Tab for itself. */
const OVER = '[role=dialog],[role=menu],[role=listbox],.contextMenu,.ModalPosition,.DialogMenuPosition,#sls-win';

/** Tab goes round inside `root` (a full-size window over Steam): what is behind it can't be used while it is open. Returns the function that stops it. */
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
	};
}
