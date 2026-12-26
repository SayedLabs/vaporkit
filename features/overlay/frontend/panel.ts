// Notes and achievements inside Steam's in-game overlay (Shift+Tab).
// Nothing runs while you play: Steam says when the overlay opens, and only then the button is put in its
// toolbar (once per game window) and the panel is refreshed. No timers, no hooks into the game.
import { findClassModule } from 'millennium';
import { adopt, tr } from '../../../frontend/suite/i18n';
import { blockedByOld, isOn } from '../../../frontend/suite/state';
import { currentPrice } from '../../price/frontend/store';
import { applyTheme, DEFAULT_THEME } from '../../price/shared/theme';
import { Ach, AchResult, getGameAch, hasGlobal } from '../../ach/shared/data';
import { flush, getNote, getSaveState, getSettings as noteSettings, isLoaded, loadNotes, loadSettings, MAX_TEXT, onNotesChange, setLastTab, setText } from '../../notes/frontend/store';
import type { TabId } from '../../notes/shared/settings';
import { achRows, progressText, Show } from '../shared/list';
import { current, onSettings } from '../shared/settings';

const W = window as any;
const BTN = 'sov-btn';
const ID = 'sov-panel';
const PAGE = 30;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const CSS = `
#${BTN}{display:flex;align-items:center;justify-content:center;min-width:40px;min-height:40px;cursor:pointer;margin:2px 5px;color:#dfe3e6;background:#23262e;border:0;border-radius:2px;padding:0;pointer-events:auto}
#${BTN} svg{width:25px;height:25px;margin-bottom:2px}
#${BTN}:hover,#${BTN}[aria-expanded=true]{background:var(--sph-hover)}
#${BTN}.fixed{position:fixed;right:24px;bottom:24px;z-index:9000;background:var(--sph-float);border:1px solid var(--sph-line)}
#${ID}{position:fixed;top:96px;z-index:9001;width:380px;max-width:calc(100vw - 48px);max-height:calc(100vh - 220px);display:flex;flex-direction:column;box-sizing:border-box;pointer-events:auto;font:13px/1.45 "Motiva Sans",Arial,sans-serif;text-align:start;color:var(--sph-text);background:var(--sph-float);border:1px solid var(--sph-line);border-radius:max(var(--sph-radius),2px);box-shadow:0 12px 36px #000b;overflow:hidden}
#${ID}.right{right:24px}#${ID}.left{left:24px}
#${ID} *{box-sizing:border-box}
#${ID} button{font:inherit;border:0;cursor:pointer;color:inherit;background:transparent}
#${ID} button:focus-visible,#${ID} textarea:focus-visible{outline:2px solid var(--sph-accent);outline-offset:1px}
#${ID} .hd{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid var(--sph-line)}
#${ID} .hd b{flex:1;min-width:0;color:var(--sph-strong);font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#${ID} .x{width:28px;height:28px;border-radius:var(--sph-radius-sm);color:var(--sph-muted)}
#${ID} .x:hover{background:var(--sph-hover);color:var(--sph-strong)}
#${ID} .seg{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:4px;padding:3px;background:var(--sph-fill);border-radius:var(--sph-radius-sm)}
#${ID} .seg button{height:28px;padding:0 6px;border-radius:var(--sph-radius-sm);color:var(--sph-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#${ID} .seg button:hover{background:var(--sph-hover);color:var(--sph-strong)}
#${ID} .seg button.on{background:var(--sph-accent);color:var(--sph-accent-ink)}
#${ID} .bd{padding:12px 14px 14px;overflow-y:auto;display:flex;flex-direction:column;gap:10px}
#${ID} textarea{width:100%;height:240px;resize:vertical;background:var(--sph-fill);color:var(--sph-strong);border:1px solid var(--sph-line);border-radius:var(--sph-radius-sm);padding:8px 10px;font:inherit;line-height:1.5}
#${ID} .st{color:var(--sph-faint);font-size:11.5px;text-align:center}
#${ID} .st.err{color:var(--sph-bad)}
#${ID} .bar{height:6px;border-radius:3px;background:var(--sph-fill);overflow:hidden}
#${ID} .bar i{display:block;height:100%;background:var(--sph-accent)}
#${ID} .sum{display:flex;justify-content:space-between;color:var(--sph-muted);font-size:12px}
#${ID} .a{display:grid;grid-template-columns:36px minmax(0,1fr) auto;gap:10px;align-items:center;padding:6px 0;border-top:1px solid var(--sph-line)}
#${ID} .a img,#${ID} .a .ph{width:36px;height:36px;border-radius:3px;background:var(--sph-fill)}
#${ID} .a b{display:block;color:var(--sph-strong);font-weight:600}
#${ID} .a span{color:var(--sph-muted);font-size:12px;overflow-wrap:anywhere}
#${ID} .a em{font-style:normal;color:var(--sph-muted);font-size:12px;white-space:nowrap}
#${ID} .more{align-self:center;padding:6px 16px;border-radius:var(--sph-radius-sm);background:var(--sph-fill)}
#${ID} .more:hover{background:var(--sph-hover);color:var(--sph-strong)}
#${ID} .empty{padding:24px 8px;text-align:center;color:var(--sph-muted)}
`;
const ICON = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 3h10l4 4v14H5zM14 3v5h5M8.5 13l2 2 4-4M8.5 18h7"/></svg>';

interface View {
	doc: Document;
	appid: number;
	tab: 'notes' | 'ach';
	note?: TabId;
	/** you chose that tab here */
	picked?: boolean;
	show: Show;
	shown: number;
	/** hidden achievements you chose to see */
	seen: Set<string>;
	ach: AchResult | 'wait';
	panel?: HTMLElement;
}
/** one per running game (its overlay window's process id) */
const views = new Map<number, View>();

function popupFor(pid: number): any {
	try {
		return W.g_PopupManager?.GetExistingPopup?.(`desktopoverlay_uid${pid}`);
	} catch {
		return undefined;
	}
}

/** The game the overlay belongs to. Games you added yourself have their id on the overlay's instance only. */
function appOf(popup: any, pid: number, appid: number): number {
	try {
		const target = popup?.params?.target_browser;
		const inst = W.SteamUIStore?.WindowStore?.GetOverlayInstance?.(target?.m_unAppID ?? appid, target?.m_unPID ?? pid);
		const id = Number(inst?.params?.appid) || Number(target?.m_unAppID) || appid;
		return id >>> 0;
	} catch {
		return appid >>> 0;
	}
}

const gameName = (appid: number) => {
	try {
		return String(W.appStore?.GetAppOverviewByAppID?.(appid)?.display_name ?? '');
	} catch {
		return '';
	}
};

type OverlayClasses = Record<string, string> | undefined;
let classes: OverlayClasses | null = null;
const overlayClasses = (): OverlayClasses => {
	if (classes === null) {
		try {
			classes = findClassModule((m: any) => m.ToolbarButton && m.TopSection && m.BackToGameBtn) as OverlayClasses;
		} catch {
			classes = undefined;
		}
	}
	return classes ?? undefined;
};

/** On, and not waiting for the old separate plugin (which keeps its notes in the same file). */
export const usable = (k: 'notes' | 'ach') => isOn(k) && !blockedByOld(k);

const tabsOf = () => {
	const s = current();
	const out: ['notes' | 'ach', string][] = [];
	if (s.notes && usable('notes')) out.push(['notes', 'Notes']);
	if (s.ach && usable('ach')) out.push(['ach', 'Achievements']);
	return out;
};

const STATUS: Record<string, [string, boolean]> = {
	loading: ['Loading notes…', false],
	pending: ['Saving…', false],
	saved: ['Saved. The same notes as on the game’s Library page.', false],
	error: ['Could not save, trying again…', true],
	full: ['Notes file is full (4 MB)', true],
	notloaded: ['Notes could not be loaded, retrying…', true],
};

function notesHtml(v: View): string {
	const tabs = noteSettings().tabs.filter((t) => t.on);
	const saved = getNote(v.appid);
	if (!v.note || !tabs.some((t) => t.id === v.note)) v.note = (tabs.find((t) => t.id === saved?.tab) ?? tabs.find((t) => saved?.tabs[t.id]?.trim()) ?? tabs[0])?.id;
	return (
		(tabs.length > 1 ? `<div class="seg">${tabs.map((t) => `<button data-note="${t.id}" class="${t.id === v.note ? 'on' : ''}">${esc(t.label)}</button>`).join('')}</div>` : '') +
		`<textarea maxlength="${MAX_TEXT}" spellcheck="false" placeholder="Write a note for this game" ${isLoaded() ? '' : 'readonly'}>${esc(saved?.tabs[v.note!] ?? '')}</textarea><div class="st"></div>`
	);
}

function rowHtml(v: View, a: Ach): string {
	const secret = a.hidden && !a.done && !v.seen.has(a.id);
	const sub = secret ? '' : [a.desc, tr(progressText(a))].filter(Boolean).join(' · ');
	const img = /^https:\/\//.test(a.icon) && !secret ? `<img src="${esc(a.icon)}" alt="" loading="lazy">` : '<i class="ph"></i>';
	return `<div class="a">${img}<div><b${secret ? '' : ' data-no-i18n="text"'}>${secret ? 'Hidden achievement' : esc(a.name)}</b><span${secret ? '' : ' data-no-i18n="text"'}>${secret ? `<button data-see="${esc(a.id)}"><u>Show it</u></button>` : esc(sub)}</span></div><em title="Players who have it">${a.global > 0 ? `${a.global.toFixed(1)}%` : '—'}</em></div>`;
}

function achHtml(v: View): string {
	const g = v.ach;
	if (g === 'wait') return '<div class="empty">Loading achievements…</div>';
	if (g === null) return '<div class="empty">Steam didn’t give the achievements just now. Close and open the overlay to try again.</div>';
	if (!g) return '<div class="empty">This game has no achievements.</div>';
	const rows = achRows(g.list, v.show, current().sort);
	const pct = g.total ? Math.round((g.done / g.total) * 100) : 0;
	return (
		`<div class="sum"><span>${g.done} of ${g.total} unlocked</span><span>${pct}%</span></div><div class="bar"><i style="width:${pct}%"></i></div>` +
		`<div class="seg"><button data-show="todo" class="${v.show === 'todo' ? 'on' : ''}">Still to get</button><button data-show="done" class="${v.show === 'done' ? 'on' : ''}">Unlocked</button></div>` +
		(rows.length ? `<div>${rows.slice(0, v.shown).map((a) => rowHtml(v, a)).join('')}</div>` : `<div class="empty">${v.show === 'todo' ? 'All done. Nothing left to get.' : 'Nothing unlocked yet.'}</div>`) +
		(rows.length > v.shown ? `<button class="more" data-more>Show ${Math.min(PAGE, rows.length - v.shown)} more</button>` : '')
	);
}

function status(v: View) {
	const el = v.panel?.querySelector('.st');
	if (!el) return;
	const [text, bad] = STATUS[getSaveState()] ?? STATUS.saved;
	const note = v.appid ? getNote(v.appid) : undefined;
	const empty = text === STATUS.saved[0] && !Object.values(note?.tabs ?? {}).some((t) => String(t ?? '').trim());
	el.textContent = empty ? 'Shared with the notes on the game’s Library page.' : text;
	el.classList.toggle('err', bad);
}

function draw(v: View) {
	const p = v.panel;
	if (!p) return;
	const tabs = tabsOf();
	if (!tabs.length) return closePanel(v);
	if (!tabs.some(([id]) => id === v.tab)) v.tab = tabs[0][0];
	const s = current();
	p.className = `sph-ui ${s.side}`;
	const top = p.querySelector('.bd')?.scrollTop ?? 0;
	p.innerHTML =
		`<div class="hd"><b data-no-i18n="name">${esc(gameName(v.appid) || 'Vaporkit')}</b><button class="x" data-close title="Close" aria-label="Close">✕</button></div>` +
		`<div class="bd">${tabs.length > 1 ? `<div class="seg">${tabs.map(([id, l]) => `<button data-tab="${id}" class="${id === v.tab ? 'on' : ''}">${l}</button>`).join('')}</div>` : ''}${v.tab === 'notes' ? notesHtml(v) : achHtml(v)}</div>`;
	const bd = p.querySelector('.bd');
	if (bd) bd.scrollTop = top;
	status(v);
}

/** Ask Steam for the list again (each time the panel is shown: you may have unlocked something since). */
function loadAch(v: View, tries = 3) {
	if (!tabsOf().some(([id]) => id === 'ach')) return;
	getGameAch(v.appid, true)
		.then((r) => {
			// no answer now: keep the list shown before
			if (r !== null || v.ach === 'wait') v.ach = r;
			if (v.tab === 'ach') draw(v);
			// Steam often has the % of players only a moment later
			if (r && !hasGlobal(r) && tries > 0) setTimeout(() => v.panel?.isConnected && loadAch(v, tries - 1), 3000);
		})
		.catch(() => {});
}

function closePanel(v: View) {
	v.panel?.remove();
	v.panel = undefined;
	v.doc.getElementById(BTN)?.setAttribute('aria-expanded', 'false');
	flush();
}

function openPanel(v: View) {
	const doc = v.doc;
	if (v.panel?.isConnected) return;
	const p = doc.createElement('div');
	p.id = ID;
	v.panel = p;
	applyTheme(doc, currentPrice()?.theme ?? DEFAULT_THEME, p, 'library');
	// clicks here are not clicks on the empty overlay behind; typing stays out of Steam's shortcuts
	// (Escape and Shift+Tab still close the overlay)
	for (const ev of ['mousedown', 'mouseup', 'click', 'dblclick', 'wheel']) p.addEventListener(ev, (e) => e.stopPropagation());
	for (const ev of ['keydown', 'keyup', 'keypress']) p.addEventListener(ev, (e) => !['Escape', 'Tab'].includes((e as KeyboardEvent).key) && e.stopPropagation());
	p.addEventListener('click', (e) => {
		const t = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
		if (!t) return;
		const d = t.dataset;
		if (d.close !== undefined) return closePanel(v);
		if (d.tab) v.tab = d.tab as View['tab'];
		else if (d.note) {
			v.note = d.note as TabId;
			v.picked = true;
			setLastTab(v.appid, v.note);
		} else if (d.show) {
			v.show = d.show as Show;
			v.shown = PAGE;
		} else if (d.more !== undefined) v.shown += PAGE;
		else if (d.see) v.seen.add(d.see);
		else return;
		draw(v);
	});
	p.addEventListener('input', (e) => {
		const t = e.target as HTMLTextAreaElement;
		if (t.tagName === 'TEXTAREA' && v.note) setText(v.appid, v.note, t.value);
	});
	p.addEventListener('focusout', () => flush());
	doc.body.appendChild(p);
	adopt(p);
	doc.getElementById(BTN)?.setAttribute('aria-expanded', 'true');
	draw(v);
	loadAch(v);
	if (current().notes && usable('notes')) Promise.all([loadNotes(), loadSettings()]).then(() => {
			// the first look was before the notes were read: choose the tab again, now that it is known which has text
			if (v.panel !== p || v.tab !== 'notes' || typing(v)) return;
			if (!v.picked) v.note = undefined;
			draw(v);
		});
}

const typing = (v: View) => v.doc.activeElement?.tagName === 'TEXTAREA' && !!v.panel?.contains(v.doc.activeElement);

/** While the caret is in the box nothing is redrawn, but text changed in the Library meanwhile is still shown: typing on would bring the old text back. */
function refresh(v: View) {
	const t = v.panel?.querySelector('textarea');
	const now = (v.note && getNote(v.appid)?.tabs[v.note]) ?? '';
	if (t && v.note && isLoaded() && t.value !== now && (t.value.trim() || now.trim())) {
		const at = Math.min(t.selectionStart, now.length);
		t.value = now;
		t.setSelectionRange(at, at);
	}
	status(v);
}

/** Put the button in the overlay's toolbar. True when it is there. */
function mount(v: View, last: boolean): boolean {
	const { doc } = v;
	if (!doc.body) return false;
	const c = overlayClasses();
	const bar = c?.Toolbar ? (doc.querySelector(`.${c.Toolbar}`) as HTMLElement | null) : null;
	const old = doc.getElementById(BTN);
	if (old && (!bar || bar.contains(old))) return true;
	if (!bar && !last) return false; // still being drawn; at the last try the button gets its own corner
	old?.remove();
	if (!doc.getElementById(`${ID}-css`)) {
		const st = doc.createElement('style');
		st.id = `${ID}-css`;
		st.textContent = CSS;
		doc.head.appendChild(st);
	}
	const b = doc.createElement('button');
	b.id = BTN;
	b.type = 'button';
	b.title = 'Vaporkit: notes and achievements';
	b.setAttribute('aria-label', b.title);
	b.setAttribute('aria-expanded', String(!!v.panel?.isConnected));
	b.innerHTML = ICON;
	if (!bar) b.classList.add('fixed');
	else if (c?.ToolbarButton) b.classList.add(c.ToolbarButton);
	applyTheme(doc, currentPrice()?.theme ?? DEFAULT_THEME, b, 'library');
	b.addEventListener('mousedown', (e) => e.stopPropagation());
	b.addEventListener('click', (e) => {
		e.stopPropagation();
		if (v.panel?.isConnected) closePanel(v);
		else openPanel(v);
	});
	(bar ?? doc.body).appendChild(b);
	adopt(b);
	return true;
}

function forget() {
	for (const [pid, v] of views) if (popupFor(pid)?.m_popup?.document !== v.doc) views.delete(pid);
}

/** Nothing to show any more: the button and the panel leave this overlay. */
function drop(pid: number) {
	const v = views.get(pid);
	if (!v) return;
	closePanel(v);
	v.doc.getElementById(BTN)?.remove();
}

function activated(pid: number, appid: number, active: boolean) {
	if (!active) {
		flush(); // back to the game: whatever was typed is saved now
		return;
	}
	forget();
	if (!tabsOf().length) return drop(pid);
	const TRIES = [0, 150, 500, 1200, 2500];
	const attempt = (i: number) => {
		if (!running) return;
		const popup = popupFor(pid);
		const doc: Document | undefined = popup?.m_popup?.document;
		if (doc?.body) {
			let v = views.get(pid);
			if (!v) views.set(pid, (v = { doc, appid: appOf(popup, pid, appid), tab: 'notes', show: 'todo', shown: PAGE, seen: new Set(), ach: 'wait' }));
			// both parts were switched off since: nothing to open
			if (!tabsOf().length) return drop(pid);
			if (mount(v, i === TRIES.length - 1)) {
				adopt(doc.getElementById(BTN)); // the language may have changed since it was made
				if (v.panel?.isConnected) {
					if (!typing(v)) draw(v);
					else if (v.tab === 'notes') refresh(v);
					loadAch(v);
				} else if (current().open) openPanel(v);
				return;
			}
		}
		if (i + 1 < TRIES.length) setTimeout(() => attempt(i + 1), TRIES[i + 1] - TRIES[i]);
	};
	attempt(0);
}

let running = false;
let stops: (() => void)[] = [];

export function startOverlay() {
	if (running) return;
	running = true;
	const reg = W.SteamClient?.Overlay?.RegisterForOverlayActivated?.((pid: number, appid: number, active: boolean) => {
		try {
			activated(Number(pid), Number(appid), !!active);
		} catch (e) {
			console.warn('[Vaporkit] In-game Overlay', e);
		}
	});
	const redraw = () => views.forEach((v) => v.panel?.isConnected && !typing(v) && draw(v));
	stops = [
		() => reg?.unregister?.(),
		onSettings(redraw),
		onNotesChange(() => views.forEach((v) => v.panel?.isConnected && v.tab === 'notes' && (typing(v) ? refresh(v) : draw(v)))),
	];
}

/** Switched off: the button and panel leave every open overlay at once. */
export function stopOverlay() {
	running = false;
	for (const f of stops) f();
	stops = [];
	for (const v of views.values()) {
		try {
			closePanel(v);
			v.doc.getElementById(BTN)?.remove();
			v.doc.getElementById(`${ID}-css`)?.remove();
		} catch {}
	}
	views.clear();
}
