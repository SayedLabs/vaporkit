// The "Achievement helper" card on a game's page in the Steam Library (right column).
// Read-only on Steam's UI: it adds one element and never hooks Steam's own code.
import { btnCss } from '../../../frontend/suite/btn';
import { effectiveLook, onSuiteLook } from '../../../frontend/suite/look';
import { Ach, AchResult, achUrl, GameAch, gameName, getGameAch, hasGlobal, loadGroups, guideUrl, knownTotal, openUrl, rememberProgress, watchAchievementChanges } from '../shared/data';
import { LINKS, loadSettings, onSettings, saveSettings, SectionId, Settings, settingsUnread } from '../shared/settings';
import { AchGroup, buildGroups, GROUP_SORTS, sortAch } from '../shared/groups';
import { achPoints, fmtNum, POINTS_HELP, sumPoints } from '../shared/points';
import { applyTheme } from '../shared/theme';
import { diag } from '../shared/diag';
import { whenFree } from '../../../frontend/suite/held';
import { onPulse } from '../../../frontend/suite/pulse';
import { keepSidePlace, keyClicks, sideBefore, sideCardCss, sideColumn } from '../../../frontend/suite/sidecol';
import { openAllGames } from './allGames';

const W = window as any;
const ID = 'sach-card';

export const CARD_CSS = `
#${ID}{font-family:"Motiva Sans",Arial,sans-serif;color:var(--sph-text);box-sizing:border-box;display:block;margin:0 0 18px;font-size:12px;line-height:1.35}
#${ID} *{box-sizing:border-box}
#${ID} .sa-body{display:flex;flex-direction:column;gap:14px}
#${ID} .sa-v{color:var(--sph-strong)}
#${ID} .sa-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
#${ID} .sa-bar{height:6px;border-radius:3px;background:var(--sph-fill);overflow:hidden;margin-top:8px}
#${ID} .sa-bar i{display:block;height:100%;border-radius:3px;background:var(--sph-accent)}
#${ID} .sa-perfect{margin-top:8px;text-align:center;color:var(--sph-good);font-size:11px;letter-spacing:.6px;text-transform:uppercase}
#${ID} .sa-h{display:flex;justify-content:space-between;align-items:baseline;font-size:10px;letter-spacing:1px;text-transform:uppercase;color:var(--sph-muted);margin-bottom:6px;padding:0 6px}
#${ID} .sa-list{display:flex;flex-direction:column;gap:4px}
#${ID} .sa-row{display:grid;grid-template-columns:34px minmax(0,1fr) auto;gap:8px;align-items:center;padding:5px 6px;border-radius:var(--sph-radius-sm);background:var(--sph-fill)}
#${ID} .sa-row.click{cursor:pointer}
#${ID} .sa-row.click:hover{background:var(--sph-hover)}
#${ID} .sa-row img,#${ID} .sa-row .sa-noimg{width:34px;height:34px;border-radius:var(--sph-radius-sm);display:block;object-fit:cover;background:var(--sph-tile)}
#${ID} .sa-n{color:var(--sph-strong);font-size:12px;line-height:15px;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere}
#${ID} .sa-d{color:var(--sph-muted);font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px}
#${ID} .sa-list.nopct .sa-row{grid-template-columns:34px minmax(0,1fr)}
#${ID} .sa-p{text-align:end;min-width:0}
#${ID} .sa-pv{font-size:13px;font-weight:bold;color:var(--sph-text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#${ID} .sa-pk{font-size:9px;letter-spacing:.5px;text-transform:uppercase;color:var(--sph-faint);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#${ID} .r-ultra .sa-pv{color:var(--sph-mid)}
#${ID} .r-rare .sa-pv{color:var(--sph-accent)}
#${ID} .sa-prog{height:3px;border-radius:2px;background:var(--sph-line);overflow:hidden;margin-top:4px}
#${ID} .sa-prog i{display:block;height:100%;background:var(--sph-accent)}
#${ID} .sa-blur .sa-n,#${ID} .sa-blur .sa-d{filter:blur(4px);transition:filter .15s}
#${ID} .sa-blur:hover .sa-n,#${ID} .sa-blur:hover .sa-d{filter:none}
#${ID} .sa-links{display:flex;flex-wrap:wrap;gap:6px}
${btnCss(`#${ID} .sa-links a`, true)}
#${ID} .sa-links a{flex:1 1 84px;white-space:nowrap;padding-inline:4px}
#${ID} .sa-empty{color:var(--sph-muted);font-size:12px;text-align:center;padding:4px 0}
#${ID} .sa-h a{color:var(--sph-accent);cursor:pointer;text-transform:none;letter-spacing:0;font-size:11px}
#${ID} .sa-h a:hover{text-decoration:underline}
#${ID} .sa-pts{display:flex;justify-content:center;gap:5px;align-items:baseline;margin-top:8px;color:var(--sph-muted);font-size:11px;cursor:help}
#${ID} .sa-pts b{color:var(--sph-strong);font-size:13px}
#${ID} .sa-groups{display:flex;flex-direction:column;gap:6px}
#${ID} .sa-g{background:var(--sph-fill);border-radius:var(--sph-radius-sm);padding:7px 8px}
#${ID} .sa-gh{display:flex;align-items:center;gap:6px;cursor:pointer;min-width:0}
#${ID} .sa-gh:hover .sa-gn{color:var(--sph-accent)}
#${ID} .sa-ga{width:10px;color:var(--sph-muted);font-size:10px;flex:none}
#${ID} .sa-gn{flex:1;min-width:0;color:var(--sph-strong);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#${ID} .sa-tag{flex:none;font-size:9px;letter-spacing:.5px;padding:1px 4px;border-radius:3px;background:var(--sph-accent-soft);color:var(--sph-accent)}
#${ID} .sa-gc{flex:none;color:var(--sph-muted);font-size:11px;white-space:nowrap}
#${ID} .sa-gp{flex:none;width:34px;text-align:end;color:var(--sph-strong);font-weight:bold;white-space:nowrap}
#${ID} .sa-g .sa-bar{height:4px;margin-top:6px;background:var(--sph-line)}
#${ID} .sa-g .sa-bar i.full{background:var(--sph-good)}
#${ID} .sa-gpts{margin-top:4px;color:var(--sph-faint);font-size:10px;cursor:help}
#${ID} .sa-g .sa-list{margin-top:8px}
#${ID} .sa-g .sa-row{background:var(--sph-tile,var(--sph-fill))}
#${ID} .sa-got .sa-pk{color:var(--sph-good)}
#${ID} .sa-skel{height:34px;border-radius:var(--sph-radius-sm);background:var(--sph-fill);animation:sach-pulse 1.2s ease-in-out infinite}
@keyframes sach-pulse{50%{opacity:.45}}
${sideCardCss(`#${ID}`, { title: 'sa-title', link: 'a', body: 'sa-body', tile: 'sa-tile', value: 'sa-v', label: 'sa-k' })}
@container (max-width:240px){#${ID} .sa-row{gap:6px}#${ID} .sa-n{-webkit-line-clamp:3}#${ID} .sa-pk{font-size:10px;letter-spacing:0;text-transform:none}#${ID} .sa-pv{font-size:12px}}`;

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function mainDocument(): Document | undefined {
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

export function ensureCss(doc: Document, id: string, css: string) {
	if (doc.getElementById(id)) return;
	const st = doc.createElement('style');
	st.id = id;
	st.textContent = css;
	doc.head.appendChild(st);
}

// ---------- rendering ----------

function rarity(p: number): [string, string] {
	if (p < 5) return ['r-ultra', 'Ultra rare'];
	if (p < 15) return ['r-rare', 'Rare'];
	if (p < 40) return ['', 'Uncommon'];
	return ['', 'Common'];
}

const pct = (p: number) => (p > 0 && p < 0.1 ? '<0.1%' : (p < 10 ? p.toFixed(1) : Math.round(p).toString()) + '%');
const date = (t: number) => (t ? new Date(t * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

function row(a: Ach, s: Settings, mode: 'pct' | 'date' | 'none' | 'group', global = true) {
	const secret = a.hidden && !a.done;
	const masked = secret && s.hidden === 'hide';
	const blur = secret && s.hidden === 'hover';
	const [rc, rl] = rarity(a.global);
	const name = masked ? 'Hidden achievement' : a.name;
	const desc = masked ? 'Unlock it to see what it is' : a.desc || (secret ? 'Hidden achievement' : '');
	const span = a.max - a.min;
	const prog = !masked && !a.done && span > 0 && a.cur > a.min ? `<div class="sa-prog"><i style="width:${Math.min(100, ((a.cur - a.min) / span) * 100).toFixed(1)}%"></i></div>` : '';
	const progText = prog ? ` · ${Math.floor(a.cur)} / ${Math.floor(a.max)}` : '';
	const click = s.click !== 'none' && !masked;
	const right =
		mode === 'group'
			? groupRight(a, s, global, s.rarityColors ? rc : '', rl)
			: mode === 'none'
			? ''
			: mode === 'date'
			? `<div class="sa-p"><div class="sa-pv">${esc(date(a.at))}</div><div class="sa-pk">${a.global > 0 ? esc(pct(a.global)) : ''}</div></div>`
			: `<div class="sa-p ${s.rarityColors ? rc : ''}"><div class="sa-pv">${esc(pct(a.global))}</div><div class="sa-pk">${esc(rl)}</div></div>`;
	const img = a.icon && !masked ? `<img src="${esc(a.icon)}" alt="" loading="lazy">` : '<span class="sa-noimg"></span>';
	return (
		`<div class="sa-row${click ? ' click' : ''}${blur ? ' sa-blur' : ''}${mode === 'group' && a.done ? ' sa-got' : ''}"${click ? ` data-ach="${esc(a.id)}" role="button" tabindex="0" title="Find a guide for this achievement"` : ''}>` +
		img +
		`<div style="min-width:0"><div class="sa-n">${esc(name)}</div><div class="sa-d" dir="auto">${esc(desc)}${esc(progText)}</div>${prog}</div>` +
		right +
		`</div>`
	);
}

/** Right side of a row inside a base game / DLC group: points (or %) and whether it is unlocked. */
function groupRight(a: Ach, s: Settings, global: boolean, rc: string, rl: string) {
	const top = global ? (s.points ? `${achPoints(a.global)} pts` : pct(a.global)) : a.done ? '✓' : '';
	const sub = a.done ? 'Unlocked' : global ? (s.points ? pct(a.global) : rl) : '';
	return `<div class="sa-p ${rc}"${global && s.points ? ` title="${esc(POINTS_HELP)}"` : ''}><div class="sa-pv">${esc(top)}</div><div class="sa-pk">${esc(sub)}</div></div>`;
}

// opened groups ("appid:groupid"), kept while Steam runs
const openGroups = new Set<string>();

function groupsHtml(g: GameAch, s: Settings, groups: AchGroup[]): string {
	const global = hasGlobal(g);
	const sortLabel = GROUP_SORTS.find((x) => x[0] === s.groupSort)?.[1] ?? '';
	const mode = 'group' as const;
	const items = groups.map((gr) => {
		const open = openGroups.has(`${g.appid}:${gr.id}`);
		const p = gr.total ? (gr.done / gr.total) * 100 : 0;
		const pts =
			s.points && gr.points !== undefined && gr.earned !== undefined
				? `<div class="sa-gpts" title="${esc(POINTS_HELP)}">${fmtNum(gr.earned)} / ${fmtNum(gr.points)} points</div>`
				: '';
		const list = open ? `<div class="sa-list">${sortAch(gr.list, global ? s.groupSort : 'steam').map((a) => row(a, s, mode, global)).join('')}</div>` : '';
		return (
			`<div class="sa-g"><div class="sa-gh" role="button" tabindex="0" aria-expanded="${!!open}" data-g="${gr.id}" title="${open ? 'Hide' : 'Show'} its achievements">` +
			`<span class="sa-ga">${open ? '▼' : '▶'}</span><span class="sa-gn"${gr.id ? ' data-no-i18n="name"' : ''}>${esc(gr.name)}</span>${gr.dlc ? '<span class="sa-tag">DLC</span>' : ''}` +
			`<span class="sa-gc">${gr.done}/${gr.total}</span><span class="sa-gp">${Math.floor(p)}%</span></div>` +
			`<div class="sa-bar"><i class="${gr.total && gr.done >= gr.total ? 'full' : ''}" style="width:${p.toFixed(1)}%"></i></div>${pts}${list}</div>`
		);
	});
	const sort = global ? `<a data-gsort title="Order of the achievements in an opened group">${esc(sortLabel)}</a>` : '<span></span>';
	return `<div><div class="sa-h"><span>Base game and DLC</span>${sort}</div><div class="sa-groups">${items.join('')}</div></div>`;
}

const LIST_TITLES: Record<string, [string, string]> = {
	easiest: ['Easiest left', 'Players'],
	rarestLeft: ['Rarest left', 'Players'],
	rarestOwned: ['Your rarest', 'Players'],
	recent: ['Latest unlocks', 'Unlocked'],
};


function listFor(id: SectionId, g: GameAch): Ach[] {
	const locked = g.list.filter((a) => !a.done);
	const owned = g.list.filter((a) => a.done);
	if (!hasGlobal(g) && id !== 'recent') {
		// no rarity data: "easiest" = closest to done by progress, the rest by name
		if (id === 'easiest') {
			const f = (x: Ach) => (x.max > x.min ? (x.cur - x.min) / (x.max - x.min) : 0);
			return locked.sort((a, b) => f(b) - f(a) || a.name.localeCompare(b.name));
		}
		if (id === 'rarestLeft' || id === 'rarestOwned') return [];
	}
	if (id === 'easiest') return locked.sort((a, b) => b.global - a.global);
	if (id === 'rarestLeft') return locked.sort((a, b) => a.global - b.global);
	if (id === 'rarestOwned') return owned.sort((a, b) => a.global - b.global);
	if (id === 'recent') return owned.sort((a, b) => b.at - a.at);
	return [];
}

/**
 * Asks Steam for the game's groups after the card is shown (never holds the card up) and puts them into the
 * empty spot left for them; the rest of the card is not redrawn, so nothing flashes.
 */
function fillGroups(card: HTMLElement, g: GameAch) {
	if (g.schema || !card.querySelector('[data-gslot]')) return;
	loadGroups(g.appid)
		.then((v) => {
			if (!v || g.schema) return;
			g.schema = v; // kept on the cached list too, so the next draw has them at once
			const slot = card.querySelector('[data-gslot]');
			if (!slot || !card.isConnected || Number(card.dataset.app) !== g.appid) return;
			const groups = buildGroups(g.list, v, gameName, gameName(g.appid));
			if (groups.length > 1) slot.outerHTML = groupsHtml(g, settings, groups);
		})
		.catch(() => {});
}

/** "Points 420 / 1,230" under the progress bar (only with global % and Steam's full list). */
function pointsLine(g: GameAch, s: Settings): string {
	if (!s.points || g.list.length < g.total) return '';
	const p = sumPoints(g.list);
	return p ? `<div class="sa-pts" title="${esc(POINTS_HELP)}"><span>Points</span><span data-ltr style="display:inherit;align-items:inherit;gap:inherit"><b>${fmtNum(p.earned)}</b><span>/ ${fmtNum(p.total)}</span></span></div>` : '';
}

function render(g: GameAch | undefined, s: Settings): string {
	const parts: string[] = [];
	for (const sec of s.sections) {
		if (!sec.on) continue;
		if (!g && sec.id !== 'guides') {
			parts.push('<div class="sa-list"><div class="sa-skel"></div></div>');
			continue;
		}
		if (sec.id === 'summary') {
			const left = g.total - g.done;
			const p = g.total ? (g.done / g.total) * 100 : 0;
			parts.push(
				`<div><div class="sa-stats">` +
					`<div class="sa-tile"><div class="sa-v">${g.done}/${g.total}</div><div class="sa-k">Unlocked</div></div>` +
					`<div class="sa-tile"><div class="sa-v">${Math.floor(p)}%</div><div class="sa-k">Complete</div></div>` +
					`<div class="sa-tile"><div class="sa-v">${left}</div><div class="sa-k">Left</div></div>` +
					`</div><div class="sa-bar"><i style="width:${p.toFixed(1)}%"></i></div>` +
					pointsLine(g, s) +
					(left === 0 ? `<div class="sa-perfect">Perfect game · every achievement unlocked</div>` : '') +
					`</div>`,
			);
			continue;
		}
		if (sec.id === 'groups') {
			// groups not here yet: an empty, invisible spot, filled in place when Steam answers (see fillGroups)
			if (!g.schema) {
				parts.push('<div data-gslot style="display:none"></div>');
				continue;
			}
			const groups = buildGroups(g.list, g.schema, gameName, gameName(g.appid));
			// one group = the game has no DLC achievements (or Steam gave no groups): the rest of the card covers it
			if (groups.length > 1) parts.push(groupsHtml(g, s, groups));
			continue;
		}
		if (sec.id === 'guides') {
			const on = LINKS.filter((l) => s.links[l.id]);
			if (!on.length) continue;
			parts.push(
				`<div><div class="sa-h"><span>Guide links</span></div><div class="sa-links">` +
					on.map((l) => `<a role="button" tabindex="0" data-link="${l.id}" title="${esc(l.label)}">${esc(l.id === 'steamGuides' ? 'Steam guides' : l.label)}</a>`).join('') +
					`</div></div>`,
			);
			continue;
		}
		if (!g) continue;
		const list = listFor(sec.id, g).slice(0, s.rows);
		if (!list.length) continue; // e.g. nothing left on a perfect game
		const [title, right] = LIST_TITLES[sec.id];
		const mode = sec.id === 'recent' ? 'date' : hasGlobal(g) ? 'pct' : 'none';
		const cls = mode === 'date' ? ' dates' : mode === 'none' ? ' nopct' : '';
		parts.push(
			`<div><div class="sa-h"><span>${title}</span><span>${mode === 'none' ? '' : right}</span></div><div class="sa-list${cls}">${list.map((a) => row(a, s, mode)).join('')}</div></div>`,
		);
	}
	if (!parts.length)
		parts.push(`<div class="sa-empty">${s.sections.some((x) => x.on) ? 'Nothing left to show for this game.' : 'Turn on a part of the card in Vaporkit settings → Achievement Helper.'}</div>`);
	return `<div class="sa-title"><span>Achievement helper</span><a role="button" tabindex="0" data-all="1">All games</a></div><div class="sa-body">${parts.join('')}</div>`;
}

// ---------- mounting ----------


let settings: Settings;
// games without achievements: don't keep asking (for 30 minutes; new DLC can add some)
const noAch = new Map<number, number>();
const isNoAch = (appid: number) => {
	const t = noAch.get(appid);
	if (t && Date.now() - t < 30 * 60_000) return true;
	if (t) noAch.delete(appid);
	return false;
};
let cardShown = false;
let current = 0;
let missSince = 0;
let missApp = 0;
let misses = 0;
let lastSeen = 0;
let token = 0;
let layoutGen = 0; // bumps when a setting that changes the card's content changes
let quiet = false; // redraw after an unlock: keep the old card until the new one is ready
let lastRedraw = 0;

function cleanup(doc?: Document) {
	doc?.getElementById(ID)?.remove();
}

async function tick() {
	const isQuiet = quiet;
	quiet = false;
	const doc = mainDocument();
	if (!doc) return;
	const appid = currentAppId();
	// A freshly opened page starts over: new column search, and a game that gave up gets another try.
	if ((appid ?? 0) !== lastSeen) {
		lastSeen = appid ?? 0;
		if (appid && settingsUnread()) loadSettings(); // settings file couldn't be read yet: try again (once per page)
		missApp = 0;
		misses = 0;
		if (appid && retry.app === appid && retry.at === Infinity) retry = { app: 0, n: 0, at: 0 };
	}
	if (!appid || settings.placement === 'off' || isNoAch(appid) || knownTotal(appid) === 0) return cleanup(doc);
	if (appid === retry.app && Date.now() < retry.at) {
		if (Number(doc.getElementById(ID)?.dataset.app) !== appid) cleanup(doc);
		return;
	}
	const existing = doc.getElementById(ID);
	if (existing && Number(existing.dataset.app) === appid && existing.dataset.place === settings.placement) {
		// Steam adds panels later (DLC, trading cards...): keep the card's place among them, and their width
		keepSidePlace(existing, settings.placement === 'sideBottom');
		return;
	}
	// Looking for the column measures the page, so only try for a few seconds after opening a game.
	if (missApp === appid && !missSince) return;
	// the search by shape (any Steam language) from the second look on: the first look is often a half-drawn page
	const spot = sideColumn(doc, ID, ++misses > 1);
	if (!spot) {
		if (missApp !== appid) {
			missApp = appid;
			missSince = Date.now();
		} else if (Date.now() - missSince > 8000) {
			diag('card', `app ${appid}: right column not found, giving up until the page is opened again`);
			missSince = 0;
		}
		return cleanup(doc);
	}
	missApp = 0;
	misses = 0;
	const s = settings;
	const my = ++token;
	const myLayout = layoutGen;
	// Show a placeholder only when Steam already says the game has achievements (no flicker otherwise).
	const known = (knownTotal(appid) ?? 0) > 0;
	let g: AchResult = undefined;
	const card = doc.createElement('div');
	card.id = ID;
	card.dataset.app = String(appid);
	keyClicks(card);
	card.dataset.place = s.placement;
	if (spot.inset) card.style.margin = `0 ${spot.inset}px 18px`;
	card.addEventListener('click', (e) => {
		const t = e.target as HTMLElement;
		if (t.closest('[data-all]')) return void openAllGames();
		const gh = t.closest('[data-g]') as HTMLElement | null;
		if (gh && g) {
			const k = `${appid}:${gh.dataset.g}`;
			if (!openGroups.delete(k)) openGroups.add(k);
			card.innerHTML = render(g, settings);
			return;
		}
		if (t.closest('[data-gsort]')) {
			const i = GROUP_SORTS.findIndex((x) => x[0] === settings.groupSort);
			// changed here first, so the settings listener sees no change and doesn't rebuild the card; redrawn in place
			settings = { ...settings, groupSort: GROUP_SORTS[(i + 1) % GROUP_SORTS.length][0] };
			saveSettings(settings);
			if (g) card.innerHTML = render(g, settings);
			return;
		}
		const link = t.closest('[data-link]') as HTMLElement | null;
		if (link) return openUrl(guideUrl(link.dataset.link as any, appid), s.openIn);
		const r = t.closest('[data-ach]') as HTMLElement | null;
		const a = r && g?.list.find((x) => x.id === r.dataset.ach);
		if (a) openUrl(achUrl(s.click, appid, a), s.openIn);
	});
	const place = () => {
		cleanup(doc);
		ensureCss(doc, `${ID}-css`, CARD_CSS);
		applyTheme(doc, effectiveLook(settings.theme), card, 'achcard');
		if (!spot.column.isConnected) return false;
		spot.column.insertBefore(card, sideBefore(spot.column, ID, s.placement !== 'sideTop'));
		return true;
	};
	if (known && !isQuiet && retry.app !== appid) {
		card.innerHTML = render(undefined, s);
		place();
	}
	g = await getGameAch(appid);
	// the user may have moved to another game meanwhile
	if (my !== token || currentAppId() !== appid || myLayout !== layoutGen) return;
	// right after its start Steam can say "none" for a game that has some: believed at once only when Steam's own count
	// says so too, and never when that count is above 0
	const count = knownTotal(appid);
	const doubt = g === undefined && count !== 0 && (!!count || retry.app !== appid || retry.n < 2);
	if (g === null || doubt) {
		// Steam didn't answer: try again after 5 s, 15 s, 60 s, then wait until the page is opened again
		const n = retry.app === appid ? retry.n + 1 : 1;
		const wait = [5000, 15000, 60000][n - 1];
		retry = { app: appid, n, at: wait ? Date.now() + wait : Infinity };
		diag('card', `app ${appid}: ${doubt ? `an empty list, Steam's count is ${count ?? 'not known'}` : 'no answer from Steam'} (${n})`);
		cleanup(doc);
		return;
	}
	if (retry.app === appid) retry = { app: 0, n: 0, at: 0 };
	if (!g) {
		noAch.set(appid, Date.now());
		diag('card', `app ${appid}: no achievements`);
		return cleanup(doc);
	}
	card.innerHTML = render(g, s);
	if (!card.isConnected && !place()) return;
	fillGroups(card, g);
	if (current !== appid) diag('card', `app ${appid}: shown (${s.placement}, inset ${spot.inset})`);
	current = appid;
	rememberProgress(g).catch(() => {});
	if (hasGlobal(g)) return;
	// Steam often has the % of players only a moment after the page opened: look again a few times while the card is there
	void (async () => {
		for (const wait of [1500, 2500, 5000, 10000, 20000]) {
			await new Promise((r) => setTimeout(r, wait));
			if (!card.isConnected || my !== token || currentAppId() !== appid) return;
			const n = await getGameAch(appid, true).catch(() => null);
			if (!card.isConnected || my !== token || myLayout !== layoutGen) return;
			if (!n || !hasGlobal(n)) continue;
			g = n;
			whenFree(card, () => {
				card.innerHTML = render(n, settings);
				fillGroups(card, n);
			});
			rememberProgress(n).catch(() => {});
			return;
		}
	})();
}

// pages being handled right now (one at a time per page; a different page may start meanwhile)
const running = new Set<number>();
let retry = { app: 0, n: 0, at: 0 };
let redrawAt = 0;
export async function startCard() {
	settings = await loadSettings();
	onSettings((n) => {
		const old = settings;
		settings = n;
		// colours: update the variables once, right away (no per-second work)
		const doc = mainDocument();
		if (doc?.getElementById('sach-theme')) applyTheme(doc, effectiveLook(n.theme));
		// colours alone need no redraw (applied above); anything else redraws the card
		if (JSON.stringify({ ...old, theme: 0 }) !== JSON.stringify({ ...n, theme: 0 })) {
			layoutGen++;
			cleanup(mainDocument());
		}
	});
	onSuiteLook(() => {
		const doc = mainDocument();
		if (doc?.getElementById('sach-theme')) applyTheme(doc, effectiveLook(settings.theme));
	});
	// redraw the card when an achievement of the game on screen is unlocked (at most every 5 s)
	watchAchievementChanges((appid) => {
		if (appid && appid !== currentAppId()) return;
		redrawAt = Math.max(redrawAt, Date.now() + 1500, lastRedraw + 5000);
	});
	// One light check per second: reads the current page path and looks for our element.
	// Off a game page it only reads the path: nothing is built or kept in memory.
	// not handed to the heartbeat as a promise: the card keeps its own guard per game ("running"), so a slow
	// answer for one game never holds up the next one
	const achTick = async () => {
		const app = currentAppId() ?? 0;
		if (!app) {
			if (cardShown) {
				cardShown = false;
				lastSeen = 0;
				cleanup(mainDocument());
			}
			return;
		}
		cardShown = true;
		// a slow Steam answer for one game must not hold up the next game the user opens
		if (running.has(app)) return;
		running.add(app);
		try {
			const doc = mainDocument();
			if (redrawAt && Date.now() >= redrawAt) {
				redrawAt = 0;
				lastRedraw = Date.now();
				const el = doc?.getElementById(ID);
				if (el) {
					el.dataset.app = '0'; // forces a fresh draw below
					quiet = true;
				}
			}
			await tick();
		} catch (e) {
			diag('card', `error: ${e}`);
		} finally {
			running.delete(app);
		}
	};
	onPulse(() => {
		void achTick();
	});
}
