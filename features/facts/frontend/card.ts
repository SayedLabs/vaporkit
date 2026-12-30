// The "Game facts" card on a game's page in the Steam Library (right column). Adds one element, hooks nothing.
import { currentAppId, SHORTCUT_MIN } from '../../../frontend/suite/gamestat';
import { mainWindowDoc, onPulse, pulseNow } from '../../../frontend/suite/pulse';
import { keepSidePlace, sideBefore, sideCardCss, sideColumn } from '../../../frontend/suite/sidecol';
import { currentPrice, onPrice } from '../../price/frontend/store';
import { applyTheme, DEFAULT_THEME } from '../../price/shared/theme';
import { watchMouse, whenFree } from '../../../frontend/suite/held';
import { onBackOnline } from '../../../frontend/suite/online';
import { askAgain, Facts, forget, loadFacts, Part, PARTS } from '../shared/data';
import { current, onSettings } from '../shared/settings';
import { gridHtml, tileCss, tiles } from '../shared/view';

const W = window as any;
const ID = 'sfc-card';
const CSS = `
#${ID}{font-family:"Motiva Sans",Arial,sans-serif;color:var(--sph-text);box-sizing:border-box;display:block;margin:0 0 18px;font-size:12px;line-height:1.35}
${tileCss(`#${ID}`)}${sideCardCss(`#${ID}`, { title: 'sf-title', body: 'sf-body', tile: 'sf-t', value: 'sf-v', label: 'sf-k' })}
@container (max-width:240px){#${ID} .sf-v{font-size:13px;line-height:18px;white-space:normal}}`;

export function overview(appid: number): any {
	try {
		return W.appStore?.GetAppOverviewByAppID?.(appid);
	} catch {
		return undefined;
	}
}

/** undefined for a game lent by your Steam family: its date is the owner's. */
export const boughtAt = (appid: number) => {
	const o = overview(appid);
	return o?.BIsBorrowed?.() ? undefined : Number(o?.rt_purchased_time) || 0;
};

/** Facts loaded for the page that is open. */
let facts: Facts | undefined;
let asked = 0;
let missApp = 0;
let missSince = 0;
let misses = 0;
let retryAt = 0;

function ask(appid: number) {
	const s = current();
	const parts = PARTS.filter((p) => s.on[p as Part]);
	asked = appid;
	retryAt = Date.now() + 16 * 60000;
	if (!parts.length) return;
	loadFacts(appid, parts, (f) => {
		if (asked !== appid) return;
		facts = { ...f, errors: [...f.errors] };
		pulseNow();
	})
		.then((f) => {
			if (asked !== appid) return;
			facts = f;
			pulseNow();
		})
		.catch((e) => console.warn('[Vaporkit] Game Facts', e));
}

function openUrl(url: string) {
	if (!/^https:\/\//.test(url)) return;
	// Steam's own pages open in Steam, ProtonDB in your web browser
	const how = /^https:\/\/store\.steampowered\.com\//.test(url) ? 'openurl' : 'openurl_external';
	W.SteamClient?.URL?.ExecuteSteamURL?.(`steam://${how}/${url}`);
}

function tick() {
	const doc = mainWindowDoc();
	if (!doc) return;
	const old = doc.getElementById(ID);
	const appid = currentAppId();
	const s = current();
	// software, videos and games you added yourself have no store page to ask about
	if (!appid || appid >= SHORTCUT_MIN || s.place === 'off' || !Object.values(s.on).some(Boolean)) {
		old?.remove();
		if (!appid) asked = missApp = 0;
		return;
	}
	if (asked !== appid) {
		facts = undefined;
		missApp = misses = 0;
		ask(appid);
	} else if (Date.now() > retryAt) ask(appid);
	const html = `<div class="sf-title">Game facts</div><div class="sf-body">${gridHtml(tiles(facts, s, appid, boughtAt(appid)), s.links)}</div>`;
	const key = `${appid}|${s.place}`;
	if (old && old.isConnected && old.dataset.key === key) {
		if ((old as any)._html !== html) {
			(old as any)._html = html;
			whenFree(old, () => (old.innerHTML = html));
		}
		// Steam adds panels later: keep the card's place among them, and their width
		keepSidePlace(old, s.place !== 'sideTop');
		return;
	}
	old?.remove();
	// looking for the column measures the page: only for the first seconds after a page opens
	if (missApp === appid && Date.now() - missSince > 8000) return;
	const spot = sideColumn(doc, ID, ++misses > 1);
	if (!spot) {
		if (missApp !== appid) {
			missApp = appid;
			missSince = Date.now();
		}
		return;
	}
	missApp = misses = 0;
	if (!doc.getElementById(`${ID}-css`)) {
		const st = doc.createElement('style');
		st.id = `${ID}-css`;
		st.textContent = CSS;
		doc.head.appendChild(st);
	}
	watchMouse(doc);
	const card = doc.createElement('div');
	card.id = ID;
	card.dataset.key = key;
	applyTheme(doc, currentPrice()?.theme ?? DEFAULT_THEME, card, 'library');
	if (spot.inset) card.style.margin = `0 ${spot.inset}px 18px`;
	card.innerHTML = html;
	(card as any)._html = html;
	card.addEventListener('click', (e) => {
		const a = (e.target as HTMLElement).closest('[data-url]') as HTMLElement | null;
		if (!a) return;
		e.preventDefault();
		openUrl(a.dataset.url ?? '');
	});
	spot.column.insertBefore(card, sideBefore(spot.column, ID, s.place !== 'sideTop'));
}

let stops: (() => void)[] = [];

export function startCard() {
	if (stops.length) return;
	stops = [
		onSettings(() => {
			asked = 0; // a fact that was just turned on is loaded now
			pulseNow();
		}),
		onBackOnline(() => {
			askAgain();
			if (!facts?.errors.length) return;
			forget(facts.appid);
			retryAt = 0;
			pulseNow();
		}),
		onPrice((p) => {
			const doc = mainWindowDoc();
			if (doc?.getElementById('sph-theme')) applyTheme(doc, p.theme);
		}),
		onPulse(() => {
			try {
				tick();
			} catch (e) {
				console.warn('[Vaporkit] Game Facts', e);
			}
		}),
	];
}

/** Switched off: stop asking and take the card off the page. */
export function stopCard() {
	for (const f of stops) f();
	stops = [];
	asked = 0;
	facts = undefined;
	mainWindowDoc()?.getElementById(ID)?.remove();
}
