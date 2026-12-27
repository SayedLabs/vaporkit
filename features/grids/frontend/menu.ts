// "SteamGrid Artwork…" in the right-click menu of a game in the Library (covers, the game list, the game
// page's Manage menu, and the game page's header picture). Steam draws these menus in one place in its main
// window (#popup_target): only that place is watched, and only for menus being added.
import { getKeyHint, getSettings } from './core';
import { heroAppAt } from './library';
import { Kind, kindInfo } from '../shared/settings';
import { tooOften } from '../../../frontend/suite/often';
import { onPulse } from '../../../frontend/suite/pulse';
import { closeMenu, isSubmenu, makeItem, menuApp, menuItems, placeItem, severalSelected } from '../../../frontend/suite/gamemenu';
import { notice } from '../../../frontend/suite/notice';

const W = window as any;
const MARK = 'sgaMenu';
const LABEL = 'SteamGrid Artwork…';
const AUTO_LABEL = 'SteamGrid: Auto artwork';

const toast = (doc: Document, text: string, bad = false, action?: { label: string; run: () => void }) => notice(doc, text, { id: 'sga-toast', bad, action });

function mainDocument(): Document | undefined {
	try {
		return W.g_PopupManager?.GetExistingPopup?.('SP Desktop_uid0')?.m_popup?.document;
	} catch {
		return undefined;
	}
}

/** the game of the header picture right-clicked a moment ago (its menu doesn't say which game it is for) */
let heroClick = { appid: 0, at: 0 };

function addTo(container: HTMLElement) {
	container.dataset[MARK] = '1';
	if (!getSettings().menu) return;
	if (!menuItems(container).length) return;
	// a submenu (Add to, Manage): never in there
	if (isSubmenu(container)) return;
	let kind: 0 | 1 = 0;
	let heroApp: number | undefined;
	const app = menuApp(container);
	// several games selected: that menu is for all of them, so no single-game item
	if (app && severalSelected(app, container)) return;
	if (!app) {
		// not a game menu: only the menu of the game page's header picture, right after a right-click on it (used once)
		if (!heroClick.appid || Date.now() - heroClick.at > 1500) return;
		heroApp = heroClick.appid;
		heroClick = { appid: 0, at: 0 };
		kind = 1;
	}
	const it = makeItem(container, LABEL, () => {
		// read again now: the menu may have been reused for another game
		const appid = kind === 0 ? menuApp(container) : heroApp;
		closeMenu(container);
		if (appid) import('./picker').then((m) => m.openPicker(appid, kind));
	});
	if (kind === 0) placeItem(container, it);
	else container.appendChild(it);
	// Auto artwork: SteamGridDB's best picture of every chosen kind, in one click (game menus only).
	// Pictures that are already custom are kept: replacing those takes a second, deliberate click on the note.
	if (kind !== 0 || !getSettings().menuAuto || !getKeyHint()) return;
	const UNDO = 'Undo it in SteamGrid Artwork → Whole collections, or in Recent changes.';
	const names = (ks: Kind[]) => ks.map((k) => kindInfo(k).name.toLowerCase()).join(', ');
	const run = (doc: Document, appid: number, only?: Kind[]) => {
		toast(doc, 'Finding the best artwork on SteamGridDB…');
		import('./bulk')
			.then((m) => m.autoArtwork(appid, only ? { only } : { keepCustom: true }))
			.then((r) => {
				const kept = r.kept ?? [];
				const replace = kept.length ? { label: kept.length === 1 ? 'Replace it too' : 'Replace them too', run: () => run(doc, appid, kept) } : undefined;
				const keptText = kept.length ? ` Kept your custom ${names(kept)}.` : '';
				if (r.error && !r.changed) toast(doc, r.error, true);
				else if (!r.changed && kept.length) toast(doc, `Nothing changed: this game already has a custom ${names(kept)}.`, false, replace);
				else if (!r.changed) toast(doc, 'SteamGridDB has nothing to use for this game.', true);
				else toast(doc, `Changed ${r.changed} picture${r.changed === 1 ? '' : 's'}.${keptText} ${UNDO}`, false, replace);
			})
			.catch(() => toast(doc, "Couldn't do it.", true));
	};
	const auto = makeItem(container, AUTO_LABEL, () => {
		const appid = menuApp(container);
		const doc = container.ownerDocument;
		closeMenu(container);
		if (!appid) return;
		run(doc, appid);
	});
	it.after(auto);
}

function scan(root: Element) {
	for (const item of Array.from(root.querySelectorAll('.contextMenuItem'))) {
		const c = item.parentElement as HTMLElement | null;
		if (c && !c.dataset[MARK] && !tooOften(root, 20, 2000)) addTo(c);
	}
}

const ST = '__sgaMenu';

/** Takes down the watcher (the whole feature is switched off, or a reloaded plugin replaces the old copy's). */
export function stopMenu() {
	const old = W[ST];
	if (!old) return;
	W[ST] = undefined;
	try {
		if (typeof old.timer === 'function') old.timer();
		else clearInterval(old.timer);
		old.observer?.disconnect();
		old.doc?.removeEventListener('contextmenu', old.onCtx, true);
		old.doc?.removeEventListener('pointerdown', old.onDown, true);
	} catch {}
	heroClick = { appid: 0, at: 0 };
}

/** Watches Steam's menu layer in the main window (checked again every few seconds in case Steam makes a new one). */
export function startMenu() {
	// a reloaded plugin first takes down what the old copy left running
	stopMenu();
	const st: any = (W[ST] = {});
	const onCtx = (e: MouseEvent) => {
		const t = e.target as Element | null;
		// only the picture itself: not the logo's buttons, the Play bar, notes, links or text fields drawn over it
		const own = t?.closest?.('button,a,input,textarea,[role=button],[role=menuitem],#sqn-pill,#sga-hero-btn');
		const appid = own ? undefined : heroAppAt(e.clientX, e.clientY);
		heroClick = { appid: appid ?? 0, at: Date.now() };
	};
	// a left click in between means any menu that opens now is not the picture's
	const onDown = (e: PointerEvent) => {
		if (e.button === 0) heroClick = { appid: 0, at: 0 };
	};
	const attach = () => {
		const doc = mainDocument();
		const root = doc?.getElementById('popup_target');
		if (!doc || !root || root === st.root) return;
		st.observer?.disconnect();
		st.doc?.removeEventListener('contextmenu', st.onCtx, true);
		st.doc?.removeEventListener('pointerdown', st.onDown, true);
		st.root = root;
		st.doc = doc;
		st.onCtx = onCtx;
		st.onDown = onDown;
		// menus already open are left as they are
		for (const item of Array.from(root.querySelectorAll('.contextMenuItem'))) if (item.parentElement) (item.parentElement as HTMLElement).dataset[MARK] = '1';
		st.observer = new MutationObserver((list) => {
			// only when something that holds a menu item was added
			if (list.some((m) => Array.from(m.addedNodes).some((n) => n.nodeType === 1 && ((n as Element).matches('.contextMenuItem') || !!(n as Element).querySelector('.contextMenuItem'))))) scan(root);
		});
		st.observer.observe(root, { childList: true, subtree: true });
		doc.addEventListener('contextmenu', onCtx, true);
		doc.addEventListener('pointerdown', onDown, true);
	};
	attach();
	// the suite's shared heartbeat (attach() returns at once while the menu layer is the same)
	st.timer = onPulse(attach);
}
