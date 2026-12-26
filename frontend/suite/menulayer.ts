// Steam draws its drop-down lists and menus inside the main window at z-index 1600, with a click-catcher right
// before them: under Vaporkit's own windows. While one of those is open, each menu that appears is lifted above it
// and gets Vaporkit's language. Done to the menu itself, not with a style rule: a rule that looks at neighbours
// (":has(+ ...)") makes Chromium re-check Steam's whole Library on every scroll, until Steam restarts.
import { adopt } from './i18n';

const MENU = '.DialogMenuPosition';
const Z = '9010';

const lifted = new Set<HTMLElement>();
const up = (el: HTMLElement) => {
	for (const old of lifted) if (!old.isConnected) lifted.delete(old);
	lifted.add(el);
	el.style.setProperty('z-index', Z, 'important');
};

function lift(menu: HTMLElement) {
	up(menu);
	const catcher = menu.previousElementSibling as HTMLElement | null;
	if (catcher?.tagName === 'DIV' && !catcher.matches('.FullModalOverlay')) up(catcher);
	adopt(menu);
}

/** Watch for menus while a Vaporkit window is open. Returns the stop function. */
export function liftMenus(doc: Document): () => void {
	const View = doc.defaultView as any;
	const mo: MutationObserver = new (View?.MutationObserver ?? MutationObserver)((list: MutationRecord[]) => {
		for (const m of list)
			m.addedNodes.forEach((n) => {
				if (n.nodeType !== 1) return;
				const el = n as HTMLElement;
				if (el.matches(MENU)) lift(el);
				else if (el.firstElementChild) el.querySelectorAll<HTMLElement>(MENU).forEach(lift);
			});
	});
	mo.observe(doc.body, { childList: true, subtree: true });
	return () => {
		mo.disconnect();
		// (a layer Steam keeps for its next menu goes back to its own place)
		lifted.forEach((el) => el.style.removeProperty('z-index'));
		lifted.clear();
	};
}
