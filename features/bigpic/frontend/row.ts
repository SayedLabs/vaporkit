// One row of facts on a game's page in Big Picture, above Steam's tabs. It only shows things: a controller
// never has to go through it, so moving around the page works exactly as before.
// Runs only while Big Picture is open: Steam says when its window appears, and the check ends with the window.
import { findClassModule } from 'millennium';
import { adopt } from '../../../frontend/suite/i18n';
import { isOn } from '../../../frontend/suite/state';
import { SHORTCUT_MIN } from '../../../frontend/suite/gamestat';
import { currentPrice } from '../../price/frontend/store';
import { applyTheme, DEFAULT_THEME } from '../../price/shared/theme';
import { loadRatings } from '../../price/shared/ratings/sources';
import { fmtLength } from '../../backlog/shared/list';
import { getBacklog, load as loadBacklog, statusLabel } from '../../backlog/shared/backlog';
import { getHistory, loadHistory } from '../../play/frontend/tracker';
import { handItems, loadHand } from '../../play/frontend/manual';
import { gameIn } from '../../play/shared/stats';
import { addDays, dur, startOfDay } from '../../play/shared/util';
import { Facts, loadFacts, Part } from '../../facts/shared/data';
import { DEFAULTS as FACT_DEFAULTS } from '../../facts/shared/settings';
import { tiles } from '../../facts/shared/view';
import { current, ItemId, ITEMS } from '../shared/settings';

const W = window as any;
const ID = 'sbp-row';
const WINDOW = 'SP BPM_uid0';
const EVERY = 1500;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const CSS = `
#${ID}{box-sizing:border-box;display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:12px;margin:12px 2.8vw 4px;font-family:"Motiva Sans",Arial,sans-serif;pointer-events:none}
#${ID} div{min-width:0;padding:10px 8px;text-align:center;background:var(--sph-panel);border:var(--sph-border);border-radius:var(--sph-radius)}
#${ID} b{display:block;font-size:18px;line-height:24px;font-weight:600;color:var(--sph-strong);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#${ID} b.good{color:var(--sph-good)}#${ID} b.mid{color:var(--sph-mid)}#${ID} b.bad{color:var(--sph-bad)}
#${ID} span{display:block;margin-top:2px;font-size:12px;letter-spacing:.5px;text-transform:uppercase;color:var(--sph-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
`;

const popup = (): any => {
	try {
		return W.g_PopupManager?.GetExistingPopup?.(WINDOW);
	} catch {
		return undefined;
	}
};

function openApp(): number | undefined {
	try {
		const inst = W.SteamUIStore?.WindowStore?.GamepadUIMainWindowInstance;
		const path = String(inst?.LocationPathName ?? inst?.History?.location?.pathname ?? '');
		const m = path.match(/^\/library\/app\/(\d+)/);
		return m ? Number(m[1]) : undefined;
	} catch {
		return undefined;
	}
}

let tabsClass: string | undefined;
function tabsBox(doc: Document): HTMLElement | null {
	if (!tabsClass) {
		try {
			tabsClass = (findClassModule((m: any) => m.AppDetailsContainer && m.AppDetailsRoot) as any)?.AppDetailsContainer;
		} catch {}
	}
	if (!tabsClass) return null;
	for (const el of Array.from(doc.querySelectorAll(`.${tabsClass}`)) as HTMLElement[]) if (el.getBoundingClientRect().width > 0) return el;
	return null;
}

// ---- the numbers of the open game ----
let app = 0;
let facts: Facts | undefined;
/** minutes; null = no time known */
let story: number | null | undefined;

const wanted = (id: ItemId) => current().on[id] && isOn(ITEMS.find((i) => i.id === id)!.needs);

function ask(appid: number) {
	app = appid;
	facts = undefined;
	story = undefined;
	if (wanted('status')) loadBacklog().catch(() => {});
	if (wanted('month')) Promise.all([loadHistory(), loadHand()]).catch(() => {});
	if (appid >= SHORTCUT_MIN) return; // a game you added yourself has no store page to ask about
	const parts = (['reviews', 'proton', 'updated'] as Part[]).filter((p) => wanted(p));
	if (parts.length) {
		const got = (f: Facts) => {
			if (app === appid) facts = { ...f, errors: [...f.errors] };
		};
		loadFacts(appid, parts, got).then(got, () => {});
	}
	if (wanted('hltb'))
		loadRatings(appid, 24).then(
			(d) => {
				if (app === appid) story = d.hltb?.story ?? null;
			},
			() => {
				if (app === appid) story = null;
			},
		);
}

function html(appid: number): string {
	const out: string[] = [];
	const add = (k: string, v: string | undefined, tone = '') => out.push(`<div><b class="${tone}">${v === undefined ? '…' : esc(v)}</b><span>${esc(k)}</span></div>`);
	if (wanted('status')) {
		const e = getBacklog()[String(appid)];
		add('Backlog', e ? statusLabel(e.s) : 'No status');
	}
	if (wanted('month')) {
		const h = getHistory();
		const today = startOfDay(new Date());
		add('This month', h ? dur(gameIn(h, appid, new Date(today.getFullYear(), today.getMonth(), 1), addDays(today, 1), handItems())) : undefined);
	}
	if (appid < SHORTCUT_MIN) {
		if (wanted('hltb')) add('Main story', story === undefined ? undefined : story ? fmtLength(story) : 'Unknown');
		const on = { reviews: wanted('reviews'), proton: wanted('proton'), updated: wanted('updated'), bought: false };
		for (const t of tiles(facts, { ...FACT_DEFAULTS, on }, appid, undefined)) add(t.k, t.v, t.tone);
	}
	return out.join('');
}

function tick() {
	const doc: Document | undefined = popup()?.m_popup?.document;
	if (!doc?.body || doc.visibilityState === 'hidden') return;
	const old = doc.getElementById(ID);
	const appid = openApp();
	const box = appid ? tabsBox(doc) : null;
	if (!appid || !box?.parentElement) {
		old?.remove();
		if (!appid) app = 0;
		return;
	}
	if (app !== appid) ask(appid);
	const h = html(appid);
	if (!h) return old?.remove();
	let row = old;
	if (!row || row.nextElementSibling !== box) {
		row?.remove();
		if (!doc.getElementById(`${ID}-css`)) {
			const st = doc.createElement('style');
			st.id = `${ID}-css`;
			st.textContent = CSS;
			doc.head.appendChild(st);
		}
		row = doc.createElement('div');
		row.id = ID;
		applyTheme(doc, currentPrice()?.theme ?? DEFAULT_THEME, row, 'library');
		box.parentElement.insertBefore(row, box);
	}
	adopt(row); // does nothing in English or when it already is
	if ((row as any)._html !== h) {
		(row as any)._html = h;
		row.innerHTML = h;
	}
}

let timer: any;
let reg: any;
let running = false;

function watch() {
	if (timer || !running) return;
	timer = setInterval(() => {
		if (!popup()) {
			// Big Picture was closed: nothing runs until it opens again
			clearInterval(timer);
			timer = undefined;
			app = 0;
			return;
		}
		try {
			tick();
		} catch (e) {
			console.warn('[Vaporkit] Big Picture', e);
		}
	}, EVERY);
}

/** Settings changed: load what was just turned on. */
export function refreshRow() {
	app = 0;
}

export function startRow() {
	if (running) return;
	running = true;
	if (popup()) watch();
	reg = W.g_PopupManager?.AddPopupCreatedCallback?.((p: any) => {
		try {
			if (String(p?.GetName?.() ?? p?.m_strName ?? '') === WINDOW) setTimeout(watch, 500);
		} catch {}
	});
}

export function stopRow() {
	running = false;
	clearInterval(timer);
	timer = undefined;
	try {
		(reg?.Unregister ?? reg?.unregister)?.call(reg);
	} catch {}
	reg = undefined;
	app = 0;
	popup()?.m_popup?.document?.getElementById(ID)?.remove();
}
