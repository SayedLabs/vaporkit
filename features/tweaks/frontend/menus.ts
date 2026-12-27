// Your links in a game's right-click menu, and "Restart Steam" in the Steam menu.
import { closeMenu, isSubmenu, makeItem, menuApp, menuItems, placeItem, severalSelected } from '../../../frontend/suite/gamemenu';
import { SHORTCUT_MIN } from '../../../frontend/suite/gamestat';
import { tr } from '../../../frontend/suite/i18n';
import { tooOften } from '../../../frontend/suite/often';
import { mainWindowDoc } from '../../../frontend/suite/pulse';
import { current, fillUrl, goodUrl } from '../shared/settings';
import { askRestart } from './askRestart';

const W = window as any;
const MARK = 'sltMenu';
const RESTART_ID = 'slt-restart';

export function openLink(template: string, appid: number, name: string) {
	const url = fillUrl(template, appid, name);
	if (!goodUrl(url)) return;
	if (/^steam:/i.test(url)) W.SteamClient?.URL?.ExecuteSteamURL?.(url);
	else if (current().linkWhere === 'browser') W.SteamClient?.System?.OpenInSystemBrowser?.(url);
	else W.MainWindowBrowserManager?.ShowURL?.(url, 'store');
}

// ---------------------------------------------------------------- game menus

function addTo(menu: HTMLElement) {
	menu.dataset[MARK] = '1';
	if (!menuItems(menu).length || isSubmenu(menu)) return;
	const app = menuApp(menu);
	if (!app || severalSelected(app, menu)) return;
	for (const l of current().links) {
		// a non-Steam game has no app id any site would know
		if (!l.on || (app >= SHORTCUT_MIN && l.url.includes('<APPID>'))) continue;
		placeItem(
			menu,
			makeItem(menu, l.name, () => {
				// read again now: the menu may have been reused for another game
				const id = menuApp(menu);
				closeMenu(menu);
				if (id) openLink(l.url, id, String(W.appStore?.GetAppOverviewByAppID?.(id)?.display_name ?? ''));
			}, true),
		);
	}
}

let layer: HTMLElement | undefined;
let observer: MutationObserver | undefined;

/** Watches Steam's menu layer in the main window (looked up again in case Steam makes a new one). */
export function tickMenus() {
	hookPopups();
	const root = mainWindowDoc()?.getElementById('popup_target') ?? undefined;
	if (!root || root === layer) return;
	observer?.disconnect();
	layer = root;
	const scan = (el: Element) =>
		el.querySelectorAll('.contextMenuItem').forEach((i) => {
			const m = i.parentElement as HTMLElement | null;
			if (m && !m.dataset[MARK] && !tooOften(root, 20, 2000)) addTo(m);
		});
	observer = new MutationObserver((list) => {
		if (list.some((m) => Array.from(m.addedNodes).some((n) => n.nodeType === 1 && ((n as Element).matches('.contextMenuItem') || !!(n as Element).querySelector('.contextMenuItem'))))) scan(root);
	});
	observer.observe(root, { childList: true, subtree: true });
}

// ---------------------------------------------------------------- the Steam menu (its own small window)

/** The pieces of text in a menu entry: its name, and with some themes a description and a shortcut too. */
function textsOf(el: Element): Text[] {
	const out: Text[] = [];
	const walker = el.ownerDocument.createTreeWalker(el, 4 /* text */);
	for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.nodeValue?.trim()) out.push(n as Text);
	return out;
}

function addRestart(popup: any): void {
	const doc = popup?.m_popup?.document as Document | undefined;
	if (!running || !current().restartItem || !doc) return;
	watchRoot(popup, doc);
	const items = Array.from(doc.querySelectorAll<HTMLElement>('#popup_target [role=menuitem]'));
	const last = items[items.length - 1];
	const ours = doc.getElementById(RESTART_ID);
	// another plugin or theme (Steam Librarian, Steam Enhanced) may already show it: one is enough
	const names = ['Restart Steam', tr('Restart Steam')];
	if (items.some((i) => i !== ours && textsOf(i).some((t) => names.includes(t.nodeValue!.trim())))) {
		ours?.remove();
		return;
	}
	if (!last || ours || tooOften(doc, 10, 2000)) return;
	const it = last.cloneNode(true) as HTMLElement;
	it.id = RESTART_ID;
	// only the words change, so Steam's own spacing stays (a description of "Exit" does not belong to ours)
	const [label, ...rest] = textsOf(it);
	if (!label) return;
	label.nodeValue = tr('Restart Steam');
	for (const t of rest) t.nodeValue = '';
	it.addEventListener('click', (e) => {
		e.preventDefault();
		e.stopPropagation();
		try {
			closeMenu(it.parentElement ?? it);
		} catch {}
		askRestart();
	});
	last.before(it);
}

function onPopup(popup: any) {
	if (!running || popup?.m_strTitle !== 'Steam Root Menu') return;
	// Steam fills the menu a moment after making its window
	for (const ms of [0, 50, 150, 400, 900]) setTimeout(() => addRestart(popup), ms);
}

let rootWatch: MutationObserver | undefined;
let watched: Document | undefined;
/** The same small window can be used again for the next opening: Steam then draws the menu anew. */
function watchRoot(popup: any, doc: Document) {
	const root = doc.getElementById('popup_target');
	if (!root || (rootWatch && watched === doc)) return;
	rootWatch?.disconnect();
	watched = doc;
	rootWatch = new MutationObserver(() => addRestart(popup));
	rootWatch.observe(root, { childList: true, subtree: true });
}

let running = false;
let hook: any;

function hookPopups() {
	const pm = W.g_PopupManager;
	if (hook || typeof pm?.AddPopupCreatedCallback !== 'function') return;
	try {
		hook = pm.AddPopupCreatedCallback(onPopup) ?? true;
	} catch {}
}

/** Menu windows Steam already made follow the switch too. */
export function syncRestart() {
	const want = running && current().restartItem;
	try {
		W.g_PopupManager?.m_mapPopups?.forEach?.((p: any) => (want ? onPopup(p) : p?.m_popup?.document?.getElementById?.(RESTART_ID)?.remove()));
	} catch {}
}

export function startMenus() {
	running = true;
	hookPopups();
	syncRestart();
}

export function stopMenus() {
	running = false;
	syncRestart();
	observer?.disconnect();
	observer = undefined;
	layer = undefined;
	rootWatch?.disconnect();
	rootWatch = undefined;
	watched = undefined;
	// without a way to take the callback back it stays, and does nothing while running is false
	const off = hook?.Unregister ?? hook?.unregister;
	if (typeof off === 'function') {
		off.call(hook);
		hook = undefined;
	}
}
