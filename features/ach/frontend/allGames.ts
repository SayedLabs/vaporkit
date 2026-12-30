// "All games" window: achievement progress for every game, shown over the Steam window.
// Only exists while it is open; closing it removes everything and stops any checking.
import { btnCss } from '../../../frontend/suite/btn';
import { trapTab } from '../../../frontend/suite/focus';
import { mouseHeld } from '../../../frontend/suite/held';
import { effectiveLook } from '../../../frontend/suite/look';
import { cancelScan, countPoints, needsPoints, gameIcon, GameRow, openGamePage, releaseSaved, scanAll, ScanState } from '../shared/data';
import { fmtNum, POINTS_HELP } from '../shared/points';
import { loadSettings } from '../shared/settings';
import { applyTheme } from '../shared/theme';
import { ensureCss, esc, mainDocument } from './card';

const ID = 'sach-all';
const PAGE = 40;

const CSS = `
#${ID}{position:fixed;inset:0;z-index:20000;-webkit-app-region:no-drag;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.6);font-family:"Motiva Sans",Arial,sans-serif;color:var(--sph-text);font-size:13px}
#${ID} *{box-sizing:border-box}
#${ID} .ag-win{width:min(1180px,calc(100vw - 40px));height:min(820px,calc(100vh - 40px));display:flex;flex-direction:column;background:var(--sph-page);border:1px solid var(--sph-line);border-radius:max(var(--sph-radius),6px);box-shadow:0 24px 70px rgba(0,0,0,.65);overflow:hidden}
#${ID} .ag-head{display:grid;grid-template-columns:1fr 34px;align-items:center;padding:16px 22px;border-bottom:1px solid var(--sph-line)}
#${ID} .ag-title{font-size:19px;font-weight:600;color:var(--sph-strong)}
#${ID} .ag-x{width:34px;height:34px;border:0;border-radius:8px;background:transparent;color:var(--sph-muted);font-size:20px;line-height:1;cursor:pointer}
#${ID} .ag-x:hover{background:var(--sph-hover);color:var(--sph-strong)}
#${ID} .ag-stats{display:grid;grid-template-columns:repeat(var(--ag-tiles,4),1fr);gap:10px;padding:16px 22px 0}
#${ID} .ag-tile{background:var(--sph-tile);border-radius:var(--sph-radius-sm);padding:10px;text-align:center}
#${ID} .ag-v{font-size:20px;font-weight:bold;color:var(--sph-strong);line-height:1.1}
#${ID} .ag-k{font-size:10px;letter-spacing:.6px;text-transform:uppercase;color:var(--sph-muted);margin-top:4px}
#${ID} .ag-tools{display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:14px 22px;border-bottom:1px solid var(--sph-line)}
#${ID} .ag-seg{display:grid;grid-template-columns:repeat(4,1fr);background:var(--sph-fill);border-radius:var(--sph-radius-sm);padding:3px;gap:3px}
#${ID} .ag-seg button{height:28px;border:0;border-radius:var(--sph-radius-sm);background:transparent;color:var(--sph-muted);cursor:pointer;font:inherit;font-size:12px;white-space:nowrap}
#${ID} .ag-seg button:hover{color:var(--sph-strong);background:var(--sph-hover)}
#${ID} .ag-seg button.on{background:var(--sph-accent);color:var(--sph-accent-ink)}
#${ID} .ag-right{display:grid;grid-template-columns:1fr 1fr;gap:10px}
#${ID} input,#${ID} select{height:34px;width:100%;border:1px solid var(--sph-line);border-radius:var(--sph-radius-sm);background:var(--sph-fill);color:var(--sph-text);padding:0 10px;font:inherit;font-size:12px;outline:none}
#${ID} button:focus-visible,#${ID} input:focus-visible,#${ID} select:focus-visible,#${ID} .ag-row:focus-visible{outline:2px solid var(--sph-accent);outline-offset:1px}
#${ID} input:focus,#${ID} select:focus{border-color:var(--sph-accent)}
#${ID} select option{background:var(--sph-bg);color:var(--sph-text)}
#${ID} .ag-list{flex:1;overflow-y:auto;padding:12px 22px 18px}
#${ID} .ag-row{display:grid;grid-template-columns:32px minmax(0,1fr) 30% 84px 48px;gap:12px;align-items:center;padding:7px 8px;border-radius:var(--sph-radius-sm);cursor:pointer}
#${ID} .ag-row:nth-child(odd){background:var(--sph-fill)}
#${ID} .ag-row:hover{background:var(--sph-hover)}
#${ID} .ag-row img,#${ID} .ag-row .ag-noimg{width:32px;height:32px;border-radius:var(--sph-radius-sm);display:block;object-fit:cover;background:var(--sph-tile)}
#${ID} .ag-n{color:var(--sph-strong);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#${ID} .ag-sub{color:var(--sph-faint);font-size:11px;margin-top:1px}
#${ID} .ag-bar{height:6px;border-radius:3px;background:var(--sph-line);overflow:hidden}
#${ID} .ag-bar i{display:block;height:100%;border-radius:3px;background:var(--sph-accent)}
#${ID} .ag-bar i.full{background:var(--sph-good)}
#${ID} .ag-c{text-align:end;color:var(--sph-muted);font-size:12px;white-space:nowrap}
#${ID} .ag-p{text-align:end;color:var(--sph-strong);font-weight:bold;white-space:nowrap}
${btnCss(`#${ID} .ag-more`)}
#${ID} .ag-more{display:flex;margin:12px auto 0}
#${ID} .ag-empty{text-align:center;color:var(--sph-muted);padding:40px 0}
#${ID} .ag-foot{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:10px;padding:10px 22px;border-top:1px solid var(--sph-line);color:var(--sph-faint);font-size:11px;min-height:44px}
#${ID} .ag-foot .ag-status{grid-column:2;text-align:center}
#${ID} .ag-foot [data-count]{justify-self:start;grid-column:1;grid-row:1}
${btnCss(`#${ID} .ag-foot button`)}
#${ID} .ag-foot button{justify-self:end}
`;

type Filter = 'almost' | 'progress' | 'none' | 'perfect';
type Sort = 'pct' | 'left' | 'name' | 'played' | 'recent' | 'points' | 'ptsLeft';
const FILTERS: [Filter, string][] = [
	['almost', 'Almost done'],
	['progress', 'In progress'],
	['none', 'Not started'],
	['perfect', 'Perfect'],
];
const SORTS: [Sort, string][] = [
	['pct', 'Most complete first'],
	['left', 'Fewest left first'],
	['played', 'Most played first'],
	['recent', 'Recently played first'],
	['name', 'Name (A to Z)'],
	['points', 'Most points first'],
	['ptsLeft', 'Most points left first'],
];

let opening = false;

export async function openAllGames() {
	const doc = mainDocument();
	if (!doc || opening || doc.getElementById(ID)) return;
	opening = true;
	let s;
	try {
		s = await loadSettings();
	} finally {
		opening = false;
	}
	if (doc.getElementById(ID)) return;
	ensureCss(doc, `${ID}-css`, CSS);
	const root = doc.createElement('div');
	root.id = ID;
	applyTheme(doc, effectiveLook(s.theme), root, 'achall');
	root.innerHTML =
		`<div class="ag-win" role="dialog" aria-modal="true" aria-label="Achievements in all games">` +
		`<div class="ag-head"><div class="ag-title">Achievements · all games</div><button class="ag-x" data-close title="Close (Esc)" aria-label="Close">×</button></div>` +
		`<div class="ag-stats"></div>` +
		`<div class="ag-tools"><div class="ag-seg">${FILTERS.map(([id, l]) => `<button data-f="${id}">${l}</button>`).join('')}</div>` +
		`<div class="ag-right"><input type="search" placeholder="Search games" spellcheck="false"><select>${SORTS.filter(([id]) => s.points || (id !== 'points' && id !== 'ptsLeft'))
			.map(([id, l]) => `<option value="${id}">${l}</option>`)
			.join('')}</select></div></div>` +
		`<div class="ag-list"></div>` +
		`<div class="ag-foot"><button data-count title="Points need each game's full list: this asks Steam for it, one game at a time. ${esc(POINTS_HELP)}" style="display:none">Count points</button><span class="ag-status"></span><button data-refresh>Check again</button></div>` +
		`</div>`;
	doc.body.appendChild(root);

	const $ = <T extends Element>(q: string) => root.querySelector(q) as T;
	const list = $<HTMLElement>('.ag-list');
	const input = $<HTMLInputElement>('input');
	const select = $<HTMLSelectElement>('select');
	let filter: Filter = 'almost';
	let sort: Sort = 'pct';
	let shown = PAGE;
	let state: ScanState = { rows: [], left: 0 };
	let starting = true; // until the first answer: show "Reading your library…", no button
	let counting = -1; // games left to count points for (-1 = not counting)
	const showPts = s.points;
	if (showPts) root.style.setProperty('--ag-tiles', '5');
	const win = doc.defaultView ?? window;

	let closed = false;
	const mouse = mouseHeld(root);
	let later: any;
	const close = () => {
		if (closed) return;
		closed = true;
		cancelScan();
		win.removeEventListener('keydown', onKey, true);
		freeTab();
		mouse.stop();
		clearTimeout(later);
		root.remove();
		// nothing of this window stays behind: its styles and the saved list are freed too
		doc.getElementById(`${ID}-css`)?.remove();
		releaseSaved();
	};
	// Esc closes this window first (window + capture, so Steam doesn't also go "back")
	const onKey = (e: KeyboardEvent) => {
		if (e.key === 'Escape') {
			e.preventDefault();
			e.stopPropagation();
			close();
		}
	};
	win.addEventListener('keydown', onKey, true);
	const freeTab = trapTab(root);
	root.addEventListener('keydown', (e) => {
		const row = (e.target as HTMLElement).closest?.('.ag-row') as HTMLElement | null;
		if (!row || (e.key !== 'Enter' && e.key !== ' ')) return;
		e.preventDefault();
		row.click();
	});

	const pctOf = (r: GameRow) => (r.total ? r.done / r.total : 0);
	const matches = (r: GameRow) => {
		const p = pctOf(r);
		if (filter === 'perfect') return p >= 1;
		if (filter === 'none') return r.done === 0;
		if (filter === 'progress') return r.done > 0 && p < 1;
		return r.done > 0 && p < 1 && p >= 0.5; // almost done = at least half
	};

	const drawStats = () => {
		const rows = state.rows;
		const perfect = rows.filter((r) => r.total && r.done >= r.total).length;
		const started = rows.filter((r) => r.done > 0);
		const unlocked = rows.reduce((n, r) => n + r.done, 0);
		const avg = started.length ? Math.round((started.reduce((n, r) => n + pctOf(r), 0) / started.length) * 100) : 0;
		const tile = (v: string | number, k: string) => `<div class="ag-tile"><div class="ag-v">${esc(v)}</div><div class="ag-k">${esc(k)}</div></div>`;
		const withPts = rows.filter((r) => r.pt !== undefined);
		const earned = withPts.reduce((k, r) => k + (r.pe ?? 0), 0);
		const ptsTile = showPts
			? `<div class="ag-tile" title="${esc(`${POINTS_HELP} Counted for ${withPts.length} of ${rows.length} games.`)}" style="cursor:help"><div class="ag-v">${withPts.length ? esc(fmtNum(earned)) : '–'}</div><div class="ag-k">Points${withPts.length && withPts.length < rows.length ? ` (${withPts.length} games)` : ''}</div></div>`
			: '';
		$('.ag-stats').innerHTML =
			tile(rows.length, 'Games with achievements') + tile(perfect, 'Perfect games') + tile(unlocked.toLocaleString('en-US'), 'Achievements unlocked') + tile(`${avg}%`, 'Average (started games)') + ptsTile;
		const n = (k: number, w: string) => `${k.toLocaleString('en-US')} ${w}${k === 1 ? '' : 's'}`;
		const busy = starting || state.left > 0 || counting >= 0;
		$('.ag-status').textContent = starting
			? ''
			: state.left
			? `Checking ${n(state.left, 'more game')}…`
			: counting >= 0
			? `Counting points: ${n(counting, 'game')} left…`
			: n(rows.length, 'game');
		const cnt = $<HTMLButtonElement>('[data-count]');
		const uncounted = rows.filter(needsPoints).length;
		cnt.style.display = showPts && !busy && uncounted ? '' : 'none';
		cnt.textContent = `Count points (${fmtNum(uncounted)} games)`;
		const btn = $<HTMLButtonElement>('[data-refresh]');
		btn.disabled = busy;
		btn.textContent = busy ? 'Checking…' : 'Check again';
		btn.style.opacity = busy ? '0.5' : '';
	};

	const drawList = () => {
		const q = input.value.trim().toLowerCase();
		// typing a name searches every game, whatever tab is picked
		const rows = state.rows.filter((r) => (q ? r.name.toLowerCase().includes(q) : matches(r)));
		root.querySelectorAll('[data-f]').forEach((b) => b.classList.toggle('on', !q && (b as HTMLElement).dataset.f === filter));
		rows.sort((a, b) => {
			if (sort === 'name') return a.name.localeCompare(b.name);
			if (sort === 'played') return b.played - a.played;
			if (sort === 'recent') return b.last - a.last;
			if (sort === 'left') return a.total - a.done - (b.total - b.done) || pctOf(b) - pctOf(a);
			// games without counted points go last
			if (sort === 'points') return (b.pe ?? -1) - (a.pe ?? -1) || pctOf(b) - pctOf(a);
			if (sort === 'ptsLeft') return (b.pt === undefined ? -1 : b.pt - (b.pe ?? 0)) - (a.pt === undefined ? -1 : a.pt - (a.pe ?? 0)) || a.name.localeCompare(b.name);
			return pctOf(b) - pctOf(a) || a.total - a.done - (b.total - b.done);
		});
		if (!rows.length) {
			list.innerHTML = `<div class="ag-empty">${(starting || state.left) && !state.rows.length ? 'Reading your library…' : 'No games here.'}</div>`;
			return;
		}
		const html = rows.slice(0, shown).map((r) => {
			const p = pctOf(r);
			const icon = gameIcon(r.appid);
			const left = r.total - r.done;
			return (
				`<div class="ag-row" data-app="${r.appid}" role="button" tabindex="0" title="Open in Library">` +
				(icon ? `<img src="${esc(icon)}" alt="" loading="lazy">` : '<span class="ag-noimg"></span>') +
				`<div style="min-width:0"><div class="ag-n">${esc(r.name)}</div><div class="ag-sub">${left ? `${left} left` : 'All unlocked'}${r.played ? ` · ${r.played < 60 ? `${r.played}m` : `${Math.round(r.played / 60)}h`} played` : ''}${showPts && r.pt !== undefined ? ` · ${fmtNum(r.pe ?? 0)} / ${fmtNum(r.pt)} points` : ''}</div></div>` +
				`<div class="ag-bar"><i class="${p >= 1 ? 'full' : ''}" style="width:${(p * 100).toFixed(1)}%"></i></div>` +
				`<div class="ag-c">${r.done} / ${r.total}</div><div class="ag-p">${Math.floor(p * 100)}%</div></div>`
			);
		});
		list.innerHTML = html.join('') + (rows.length > shown ? `<button class="ag-more" data-more>Show ${Math.min(PAGE, rows.length - shown)} more</button>` : '');
	};

	/** The list redrawn by itself (not by a click): never while a mouse button is down on it. */
	const refreshList = () => {
		clearTimeout(later);
		if (closed) return;
		if (mouse.held()) later = setTimeout(refreshList, 40);
		else drawList();
	};

	const draw = () => {
		drawStats();
		drawList();
	};
	// While checking, the numbers update live but the list itself at most every 3 s (less work, steady clicks).
	let listAt = 0;
	const onScan = (st: ScanState) => {
		state = st;
		starting = false;
		// the Steam window this was drawn in is gone (closed to the tray): stop the scan and let go of everything
		if (mainDocument() !== doc) return close();
		if (!root.isConnected) return;
		drawStats();
		if (!st.left || Date.now() - listAt > 3000) {
			listAt = Date.now();
			refreshList();
		}
	};

	// clicking the dark area closes, but not when a drag (e.g. selecting search text) ends there
	let downOnBackdrop = false;
	root.addEventListener('mousedown', (e) => (downOnBackdrop = e.target === root));
	root.addEventListener('click', (e) => {
		const t = e.target as HTMLElement;
		if ((t === root && downOnBackdrop) || t.closest('[data-close]')) return close();
		const f = t.closest('[data-f]') as HTMLElement | null;
		if (f) {
			filter = f.dataset.f as Filter;
			input.value = '';
			shown = PAGE;
			list.scrollTop = 0;
			return draw();
		}
		if (t.closest('[data-more]')) {
			shown += PAGE;
			return drawList();
		}
		if (t.closest('[data-refresh]')) {
			if (starting || state.left || counting >= 0) return;
			return scanAll(onScan, true);
		}
		if (t.closest('[data-count]')) {
			if (starting || state.left || counting >= 0) return;
			counting = state.rows.filter(needsPoints).length;
			drawStats();
			let listAt2 = Date.now();
			countPoints(state.rows, (p) => {
				counting = p.left ? p.left : -1;
				if (mainDocument() !== doc) return close();
				if (!root.isConnected) return;
				drawStats();
				if (!p.left || Date.now() - listAt2 > 3000) {
					listAt2 = Date.now();
					refreshList();
				}
			})
				.catch(() => {})
				.finally(() => {
					counting = -1;
					if (mainDocument() !== doc) return close(); // the Steam window was closed meanwhile
					if (!root.isConnected) return;
					drawStats();
					refreshList();
				});
			return;
		}
		const r = t.closest('[data-app]') as HTMLElement | null;
		if (r) {
			openGamePage(Number(r.dataset.app));
			close();
		}
	});
	let typing: any;
	input.addEventListener('input', () => {
		clearTimeout(typing);
		typing = setTimeout(() => {
			shown = PAGE;
			drawList();
		}, 150);
	});
	select.addEventListener('change', () => {
		sort = select.value as Sort;
		shown = PAGE;
		drawList();
	});

	draw();
	input.focus();
	scanAll(onScan);
}
