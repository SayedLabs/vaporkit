// Profile Presets on steamcommunity.com, only on your own profile:
//  - in the profile editor (/edit/...): a "Profile Presets" entry in its menu, opening the Presets page
//  - on your profile page: a "Presets" button next to "Edit Profile"
// Nothing runs on anyone else's profile, and nothing is loaded until you open it.
import { applyTheme, normalizeTheme } from '../../price/shared/theme';
import { be } from '../../price/shared/net';
import { asObject, PpSettings } from '../shared/model';
import * as store from '../shared/store';
import type { Ctx } from './ui';
import { mySid } from './who';

// the page itself (and everything it needs) loads only when you open it
let uiP: Promise<typeof import('./ui')> | undefined;
const ui = () =>
	(uiP ??= import('./ui').then(
		(m) => {
			styles(m.CSS);
			theme();
			return m;
		},
		(e) => {
			// a failed load may work next time
			uiP = undefined;
			console.error('[Profile Presets] could not load', e);
			throw e;
		},
	));

const W = window as any;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function styles(css: string) {
	if (document.getElementById('pp-css')) return;
	const st = document.createElement('style');
	st.id = 'pp-css';
	st.textContent = css;
	document.head.appendChild(st);
}

/** The suite's colours (Colours & look), so this looks like every other Vaporkit window. */
async function theme() {
	try {
		const raw = await be.getPriceSettings();
		const s = asObject<any>(raw);
		applyTheme(document, normalizeTheme(s?.theme));
	} catch {
		applyTheme(document, normalizeTheme(undefined));
	}
}

/** SteamID64 of the profile this page shows (only trusted when it is also the signed-in account). */
function pageSid(): string {
	const d = W.g_rgProfileData;
	const s = d && typeof d === 'object' ? String(d.steamid ?? '') : '';
	if (/^\d{17}$/.test(s)) return s;
	const m = location.pathname.match(/^\/profiles\/(\d{17})/);
	return m ? m[1] : '';
}

const isEdit = () => /^\/(id|profiles)\/[^/]+\/edit(\/|$)/.test(location.pathname);
const isProfile = () => /^\/(id|profiles)\/[^/]+\/?$/.test(location.pathname);

async function waitFor<T>(fn: () => T | null | undefined, ms: number): Promise<T | undefined> {
	const end = Date.now() + ms;
	for (let wait = 100; Date.now() < end; wait = Math.min(wait * 1.5, 600)) {
		const v = fn();
		if (v) return v;
		await sleep(wait);
	}
	return undefined;
}

// ---------------------------------------------------------------- profile editor

/** The editor menu's current link (not ours). */
const currentLink = (box: Element | null | undefined, ours: Element | null) =>
	[...(box?.querySelectorAll('a') ?? [])].find((x) => x !== ours && x.id !== 'pp-nav' && (x.getAttribute('aria-current') === 'page' || x.classList.contains('active')));

/** The classes only the current link has: compared with the most similar other link of the menu. */
function activeOf(cur: Element, box: Element, ours: Element | null): string[] {
	const mine = [...cur.classList];
	let best: string[] | undefined;
	let score = -1;
	for (const x of box.querySelectorAll('a')) {
		if (x === cur || x === ours || x.id === 'pp-nav') continue;
		const n = mine.filter((c) => x.classList.contains(c)).length;
		if (n > score) {
			score = n;
			best = [...x.classList];
		}
	}
	const act = best ? mine.filter((c) => !best!.includes(c)) : ['active'];
	return act.length ? act : ['active'];
}

/** The editor's menu link to "Privacy Settings": our entry goes right after it, with the same look. */
const settingsLink = () => document.querySelector<HTMLAnchorElement>('a[href$="/edit/settings"], a[href*="/edit/settings?"], a[href$="/edit/settings/"]');

/** The editor's content column next to the menu: the closest wide sibling of an ancestor of the menu. */
function contentOf(link: HTMLElement): HTMLElement | undefined {
	let a: HTMLElement | null = link;
	for (let i = 0; a && i < 8; i++, a = a.parentElement) {
		const parent: HTMLElement | null = a.parentElement;
		if (!parent) break;
		const mine = a.getBoundingClientRect().width;
		const sib = [...parent.children].find((c) => c !== a && c.id !== 'pp-page' && c instanceof HTMLElement && c.getBoundingClientRect().width > mine * 1.5 && c.getBoundingClientRect().height > 100) as HTMLElement | undefined;
		if (sib) return sib;
	}
	return undefined;
}

function startEditor(c: Ctx, menu: boolean) {
	const ID = 'pp-nav';
	let panel: HTMLElement | undefined;
	let content: HTMLElement | undefined;
	let menuBox: HTMLElement | undefined;
	// the editor's own current link, and the classes it had, while our page shows
	let theirs: { a: Element; cls: string; cur: string | null } | undefined;
	// the editor's own "current page" classes (hashed names), copied onto our entry while our page shows
	let activeCls: string[] = [];
	const hide = () => {
		if (!panel) return;
		panel.remove();
		panel = undefined;
		if (content) content.style.display = '';
		const nav = document.getElementById(ID);
		nav?.removeAttribute('aria-current');
		nav?.classList.remove('pp-on', ...activeCls);
		if (theirs?.a.isConnected) {
			theirs.a.className = theirs.cls;
			if (theirs.cur != null) theirs.a.setAttribute('aria-current', theirs.cur);
		}
		theirs = undefined;
	};
	let showing = false;
	const show = async () => {
		if (panel?.isConnected || showing) return;
		showing = true;
		try {
			await showNow().catch(() => {});
		} finally {
			showing = false;
		}
	};
	const showNow = async () => {
		const m = await ui();
		const link = settingsLink();
		// the editor may still be drawing its content column: wait for it
		const col = link ? await waitFor(() => contentOf(link), 6000) : undefined;
		if (!col?.parentElement || location.hash !== '#presets') return;
		hide();
		content = col;
		panel = document.createElement('div');
		panel.id = 'pp-page';
		panel.className = 'pp-ui sph-ui';
		panel.dataset.sphWin = 'presets';
		panel.tabIndex = -1;
		panel.style.cssText = `flex:1 1 auto;min-width:0;container-type:inline-size;margin:${getComputedStyle(col).padding};outline:none`;
		col.style.display = 'none';
		col.parentElement.insertBefore(panel, col.nextSibling);
		const nav = document.getElementById(ID);
		nav?.setAttribute('aria-current', 'page');
		const cur = currentLink(link?.parentElement, nav);
		if (cur) activeCls = activeOf(cur, link!.parentElement!, nav);
		nav?.classList.add('pp-on', ...activeCls);
		// the editor marks its own current link: take that mark off while ours shows
		if (cur) {
			theirs = { a: cur, cls: cur.className, cur: cur.getAttribute('aria-current') };
			cur.removeAttribute('aria-current');
			cur.classList.remove(...activeCls);
		}
		m.page(c, panel);
	};
	const open = (e: Event) => {
		e.preventDefault();
		e.stopPropagation();
		if (panel?.isConnected) return;
		if (location.hash !== '#presets') history.pushState(history.state, '', '#presets');
		show();
	};
	// a click on any other menu link brings the editor back (added once, on the menu box)
	const onMenu = (e: Event) => {
		const t = (e.target as HTMLElement).closest('a');
		if (t && t.id !== ID) {
			hide();
			if (location.hash === '#presets') history.replaceState(history.state, '', location.pathname + location.search);
		}
	};
	const add = () => {
		const link = settingsLink();
		if (!link?.parentElement) return;
		if (link.parentElement !== menuBox) {
			menuBox?.removeEventListener('click', onMenu, true);
			menuBox = link.parentElement;
			menuBox.addEventListener('click', onMenu, true);
		}
		// the menu entry is switched off: the page still opens from #presets, without an entry
		if (!menu || document.getElementById(ID)) return;
		// copy the look of a link that is not the current one
		// the look of a menu entry = the Privacy Settings link, without the "current page" classes
		const cur = currentLink(link.parentElement, null);
		const act = cur ? activeOf(cur, link.parentElement, null) : ['active'];
		const a = document.createElement('a');
		a.id = ID;
		a.className = link.className;
		a.classList.remove(...act);
		a.href = '#presets';
		a.textContent = 'Profile Presets';
		a.addEventListener('click', open);
		link.parentElement.insertBefore(a, link.nextSibling);
		if (panel) {
			a.setAttribute('aria-current', 'page');
			a.classList.add('pp-on', ...activeCls);
		}
	};
	// our entry uses the editor's own classes (normal and current), so it needs no styles of its own
	add();
	// the editor is a React page and may redraw its menu: watch the page (cheaply) and put the entry back
	let queued = false;
	new MutationObserver(() => {
		if (queued) return;
		queued = true;
		requestAnimationFrame(() => {
			queued = false;
			if ((menu && !document.getElementById(ID)) || settingsLink()?.parentElement !== menuBox) add();
			if (panel && !panel.isConnected) {
				// React redrew the editor and dropped our page: give the editor back its look, then show ours again
				panel = undefined;
				if (content) content.style.display = '';
				if (theirs?.a.isConnected) {
					theirs.a.className = theirs.cls;
					if (theirs.cur != null) theirs.a.setAttribute('aria-current', theirs.cur);
				}
				theirs = undefined;
				if (location.hash === '#presets') show();
			}
		});
	}).observe(document.querySelector('#application_root, .responsive_page_template_content') ?? document.body, { childList: true, subtree: true });
	addEventListener('popstate', () => (location.hash === '#presets' ? show() : hide()));
	addEventListener('hashchange', () => (location.hash === '#presets' ? !panel && show() : hide()));
	if (location.hash === '#presets') show();
}

// ---------------------------------------------------------------- profile page button

function startButton(c: Ctx) {
	const edit = document.querySelector<HTMLAnchorElement>('.profile_header_actions a[href*="/edit"], a.btn_profile_action[href*="/edit"]');
	if (!edit || document.getElementById('pp-open')) return;
	const b = edit.cloneNode(false) as HTMLAnchorElement;
	b.id = 'pp-open';
	b.href = '#presets';
	b.innerHTML = '<span>Presets</span>';
	b.title = 'Switch between your saved profile looks';
	b.addEventListener('click', (e) => {
		e.preventDefault();
		ui().then(
			(m) => m.pageDialog(c),
			() => {},
		);
	});
	edit.parentElement!.insertBefore(b, edit.nextSibling);
}

export default async function start() {
	if (location.hostname !== 'steamcommunity.com') return;
	const edit = isEdit();
	if (!edit && !isProfile()) return;
	const sid = await waitFor(() => mySid(), 8000);
	if (!sid) return;
	// only your own profile: the editor is always yours; a profile page must be yours too
	if (!edit && (await waitFor(() => pageSid(), 4000)) !== sid) return;
	const { s, ok } = await store.loadSettings();
	// "Open my presets" (Suite settings) opens the editor at #presets: that works even with the menu entry off
	if (edit ? !s.editMenu && location.hash !== '#presets' : !s.profileButton) return;
	const c: Ctx = { sid, s: s as PpSettings, settingsOk: ok, all: undefined, tab: 'user', redraw: () => {} };
	if (edit) {
		if (await waitFor(() => settingsLink(), 15000)) startEditor(c, s.editMenu);
	} else if (await waitFor(() => document.querySelector('.profile_header_actions'), 8000)) startButton(c);
}
