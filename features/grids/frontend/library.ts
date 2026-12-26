// The Artwork button on a game's page in the Library (and double-click on the header picture).
// Adds one small button and one style tag; never hooks Steam's windows. A cheap check every 1.5 s
// notices when you open another game; nothing else runs in the background.
import { getSettings, onChange } from './core';
import { onPulse } from '../../../frontend/suite/pulse';
import { currentPrice } from '../../price/frontend/store';
import { applyTheme, DEFAULT_THEME } from '../../price/shared/theme';

const W = window as any;
const BTN = 'sga-hero-btn';
const MARK = 'sgaDbl';

const CSS = `
#${BTN}{position:absolute;z-index:100;bottom:16px;right:16px;display:inline-flex;align-items:center;gap:7px;height:30px;padding:0 12px;border:1px solid var(--sph-line,rgba(255,255,255,.12));
 border-radius:max(var(--sph-radius,6px),2px);background:var(--sph-float,rgba(35,38,46,.86));backdrop-filter:blur(6px);color:var(--sph-strong,#dcdedf);font-family:"Motiva Sans",Arial,sans-serif;
 font-size:12px;letter-spacing:.5px;text-transform:uppercase;cursor:pointer;box-shadow:0 6px 18px #0008;opacity:.88;transition:opacity .15s,background .15s}
#${BTN}:hover{opacity:1;background:var(--sph-accent,#1a9fff);color:var(--sph-accent-ink,#fff)}
#${BTN}:focus-visible{outline:2px solid var(--sph-accent,#1a9fff);outline-offset:2px}
#${BTN} svg{width:14px;height:14px}
`;
const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16v16H4zM4 16l5-5 4 4 3-3 4 4"/></svg>';

function mainDocument(): Document | undefined {
	try {
		return W.g_PopupManager?.GetExistingPopup?.('SP Desktop_uid0')?.m_popup?.document;
	} catch {
		return undefined;
	}
}

function currentAppId(): number | undefined {
	const path: string | undefined = W.MainWindowBrowserManager?.m_lastLocation?.pathname;
	const m = path?.match(/\/library\/app\/(\d+)/);
	return m ? Number(m[1]) : undefined;
}

/** The big header picture of the Library game page (null unless it is really there). */
function heroContainer(doc: Document, appid: number): HTMLElement | null {
	const ok = (e: HTMLElement | null) => !!e && e !== doc.body && e !== doc.documentElement && e.getBoundingClientRect().height >= 100 && e.getBoundingClientRect().width >= 300;
	const known = doc.querySelector('.NZMJ6g2iVnFsOOp-lDmIP') as HTMLElement | null; // class Steam uses today
	if (ok(known)) return known;
	const imgs = Array.from(doc.querySelectorAll(`img[src*="/${appid}/"],img[src*="/${appid}_"],img[src*="/${appid}."],img[src*="/${appid}p."]`)) as HTMLImageElement[];
	const hero = imgs.find((i) => /library_hero|_hero\./.test(i.src)) ?? imgs.find((i) => i.getBoundingClientRect().width > 600);
	let el: HTMLElement | null = hero?.parentElement ?? null;
	for (let i = 0; el && i < 6 && el.getBoundingClientRect().height < 100; i++) el = el.parentElement;
	return ok(el) ? el : null;
}

let timer: any;
let lastApp: number | undefined;
let lastOn: boolean | undefined;
/** The button is wanted (the picker works without a key too: From my PC… and Use Steam's). */
const wantButton = () => getSettings().heroButton;
let heroEl: HTMLElement | null = null;
/** the whole feature was switched off: no button, no double-click */
let stopped = false;

/** The game whose page is open, when the point is on its header picture (for the right-click menu). */
export function heroAppAt(x: number, y: number): number | undefined {
	const r = heroEl?.isConnected ? heroEl.getBoundingClientRect() : undefined;
	if (!r || x < r.left || x > r.right || y < r.top || y > r.bottom) return undefined;
	return currentAppId();
}

function onDbl(e: MouseEvent) {
	if (stopped || !getSettings().dblclick) return;
	const t = e.target as HTMLElement | null;
	// only on the header picture itself, not on the rest of the page around it
	const r = heroEl?.isConnected ? heroEl.getBoundingClientRect() : undefined;
	if (!r || e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
	// not on buttons or anything else that does its own thing
	if (t?.closest?.('button,a,input,textarea,[role=button],#sqn-pill,#sga-hero-btn')) return;
	const appid = currentAppId();
	if (appid) import('./picker').then((m) => m.openPicker(appid, 1));
}

function place() {
	if (stopped) return;
	const doc = mainDocument();
	if (!doc || doc.hidden) return;
	const appid = currentAppId();
	const want = wantButton();
	const old = doc.getElementById(BTN);
	if (!appid) {
		old?.remove();
		lastApp = undefined;
		return;
	}
	// already done for this game: nothing to measure
	if (lastApp === appid && heroEl?.isConnected && (want ? !!old?.isConnected : !old)) return;
	const hero = heroContainer(doc, appid);
	if (!hero) return;
	if (!doc.getElementById(`${BTN}-css`)) {
		const st = doc.createElement('style');
		st.id = `${BTN}-css`;
		st.textContent = CSS;
		doc.head.appendChild(st);
	}
	old?.remove();
	lastApp = appid;
	heroEl = hero;
	// The header picture sits in a scaled layer that Steam draws its logo box over, so anything inside it
	// can't be clicked. The button goes on the first parent outside that layer.
	let scaled: HTMLElement | null = null;
	for (let el: HTMLElement | null = hero, i = 0; el && el !== doc.body && i < 6; el = el.parentElement, i++) {
		const t = getComputedStyle(el).transform;
		// a plain matrix(1, 0, 0, 1, 0, 0) changes nothing: only a real scale or 3D layer counts
		if (t && t !== 'none' && !/^matrix\(1, 0, 0, 1, 0, 0\)$/.test(t)) scaled = el;
	}
	let host: HTMLElement = (scaled && scaled.parentElement !== doc.body ? scaled.parentElement : null) ?? hero;
	if (want) {
		// the suite's colours (Steam's own by default) reach the button through the theme variables
		try {
			applyTheme(doc, currentPrice()?.theme ?? DEFAULT_THEME);
		} catch {}
		const b = doc.createElement('button');
		b.id = BTN;
		b.type = 'button';
		// the suite's colours reach it through these
		b.className = 'sph-ui';
		b.dataset.sphWin = 'library';
		b.title = "Change this game's cover, background, logo or wide cover (SteamGridDB)";
		b.innerHTML = `${ICON}<span>Artwork</span>`;
		b.addEventListener('click', (e) => {
			e.preventDefault();
			e.stopPropagation();
			const id = currentAppId();
			if (id) import('./picker').then((m) => m.openPicker(id, 0));
		});
		b.addEventListener('dblclick', (e) => e.stopPropagation());
		const view = doc.defaultView;
		const put = (h: HTMLElement) => {
			const was = h.style.position;
			if (getComputedStyle(h).position === 'static') h.style.position = 'relative';
			// keep it in the picture's bottom-right corner even when the host is bigger than the picture
			const hr = h.getBoundingClientRect();
			const pr = hero.getBoundingClientRect();
			b.style.right = `${Math.max(0, Math.round(hr.right - pr.right)) + 16}px`;
			b.style.bottom = `${Math.max(0, Math.round(hr.bottom - pr.bottom)) + 16}px`;
			h.appendChild(b);
			const r = b.getBoundingClientRect();
			const x = r.left + r.width / 2;
			const y = r.top + r.height / 2;
			// scrolled out of sight: nothing to test, keep this place
			if (!view || x < 0 || y < 0 || x > view.innerWidth || y > view.innerHeight) return true;
			const hit = doc.elementFromPoint(x, y);
			if (hit && b.contains(hit)) return true;
			b.remove();
			h.style.position = was;
			return false;
		};
		// check with a real hit test that nothing covers it; if something does, go one parent up (at most 3)
		let placed = put(host);
		for (let i = 0; !placed && i < 3; i++) {
			const up = host.parentElement;
			if (!up || up === doc.body) break;
			host = up;
			placed = put(host);
		}
		// nothing passed (covered everywhere): use the first place anyway
		if (!placed) {
			host = (scaled && scaled.parentElement !== doc.body ? scaled.parentElement : null) ?? hero;
			if (!put(host)) {
				if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
				host.appendChild(b);
			}
		}
	}
	// one double-click listener per window (it checks it is on the header picture)
	if (doc.body.dataset[MARK] !== '1') {
		doc.body.dataset[MARK] = '1';
		doc.addEventListener('dblclick', onDbl);
		// a new window size moves the picture: place the button again
		doc.defaultView?.addEventListener('resize', () => {
			lastApp = undefined;
		});
	}
}

/** The whole feature is switched off: the button and its style tag go (they come back with startLibrary). */
export function stopLibrary() {
	stopped = true;
	lastApp = undefined;
	heroEl = null;
	try {
		const doc = mainDocument();
		doc?.getElementById(BTN)?.remove();
		doc?.getElementById(`${BTN}-css`)?.remove();
	} catch {}
}

export function startLibrary() {
	if (stopped) {
		stopped = false;
		lastApp = undefined;
	}
	if (timer) return;
	lastOn = wantButton();
	// the suite's shared heartbeat: right after a page change, nothing while Steam is minimised
	timer = onPulse(() => {
		try {
			place();
		} catch (e) {
			console.warn('[SteamGrid Artwork] library button', e);
		}
	});
	onChange(() => {
		// only the button setting changes where things go
		const on = wantButton();
		if (on === lastOn) return;
		lastOn = on;
		lastApp = undefined;
		try {
			place();
		} catch {}
	});
}
