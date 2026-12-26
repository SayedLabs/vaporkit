// Steam's right-click menus in the main window (#popup_target): which game a menu is for, and closing it.
// Shared by SteamGrid Artwork and Library Tweaks.
import { tr } from './i18n';

const W = window as any;

function fiberOf(el: Element | null): any {
	if (!el) return undefined;
	const k = Object.keys(el).find((x) => x.startsWith('__reactFiber'));
	return k ? (el as any)[k] : undefined;
}

const idOf = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined);

/** The game a menu is for: Steam gives its game menus the game's "overview" (also for non-Steam shortcuts). */
export function menuApp(container: Element): number | undefined {
	let f = fiberOf(container);
	// Steam puts it 3 or 4 levels up; menus for several games at once are left alone
	for (let i = 0; f && i < 6; i++, f = f.return) {
		const p = f.memoizedProps;
		if (p && ['overviews', 'apps', 'selectedApps', 'rgApps'].some((k) => Array.isArray(p[k]))) return undefined;
		const id = idOf(p?.overview?.appid);
		if (id) return id;
	}
	return undefined;
}

/** Close Steam's menu: its own Hide when it can be found, else the Escape key. */
export function closeMenu(container: Element) {
	let f = fiberOf(container);
	for (let i = 0; f && i < 12; i++, f = f.return) {
		const inst = f.memoizedProps?.instance;
		// the window's instance also passes by here: only the menu's has ForceHide
		if (inst && typeof inst.ForceHide === 'function' && typeof inst.Hide === 'function') {
			try {
				inst.Hide();
				return;
			} catch {}
		}
	}
	const wrap = container.parentElement ?? container;
	wrap.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
}

/** Steam's menu for several selected games carries just one game's overview: ask Steam's selection instead. */
export function severalSelected(appid: number, container: Element): boolean {
	try {
		const store = W.multiSelectStore;
		if (store && typeof store.GetSelectedAppIds === 'function') {
			const ids = Array.from((store.GetSelectedAppIds() ?? []) as Iterable<unknown>).map(Number);
			return ids.length > 1 && ids.includes(appid);
		}
	} catch {}
	// no way to ask: a game's own menu always has a separator before Properties, the several-games menu has none
	return !Array.from(container.children).some((c) => c.getAttribute('role') === 'separator');
}

/** A submenu (Add to, Manage) opens next to its menu, in the same layer. */
export function isSubmenu(container: Element): boolean {
	for (let s = container.parentElement?.previousElementSibling; s; s = s.previousElementSibling) if (s.querySelector('.contextMenuItem')) return true;
	return false;
}

export const menuItems = (container: Element) => Array.from(container.children).filter((c) => c.getAttribute('role') === 'menuitem') as HTMLElement[];

/** own: the label is something the user typed (never translated). A menu item that looks like Steam's: only the classes every item has (no on/off or Play state). */
export function makeItem(container: Element, label: string, run: (e: Event) => void, own = false): HTMLElement {
	const items = menuItems(container);
	const common = items.length ? [...items[0].classList].filter((c) => items.every((x) => x.classList.contains(c))) : [];
	const it = container.ownerDocument.createElement('div');
	it.setAttribute('role', 'menuitem');
	it.className = (common.length ? common : ['contextMenuItem']).join(' ');
	it.textContent = own ? label : tr(label);
	it.tabIndex = -1;
	const go = (e: Event) => {
		e.preventDefault();
		e.stopPropagation();
		run(e);
	};
	it.addEventListener('click', go);
	it.addEventListener('keydown', (e) => {
		if (e.key === 'Enter' || e.key === ' ') go(e);
	});
	return it;
}

/** Just above the last group (Properties…) when there is one, else at the end. */
export function placeItem(container: Element, it: HTMLElement) {
	const seps = Array.from(container.children).filter((c) => c.getAttribute('role') === 'separator');
	const before = seps[seps.length - 1];
	if (before) container.insertBefore(it, before);
	else container.appendChild(it);
}
