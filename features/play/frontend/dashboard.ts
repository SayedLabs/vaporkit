// The Insights window: a panel over the Steam window with your playtime for a week / month / year.
// Plain DOM (no hooks into Steam's UI). Nothing runs until you open it; closing removes it fully.
import { btnCss } from '../../../frontend/suite/btn';
import { trapTab } from '../../../frontend/suite/focus';
import { effectiveLook } from '../../../frontend/suite/look';
import { getSettings, onSettings, Range, RANGES, Settings } from '../shared/settings';
import { period, summarize, Summary } from '../shared/stats';
import { addDays, dur, esc, firstDay, hrs, longDate, money, parseDay, shortDate, WEEKDAYS } from '../shared/util';
import { amountText, buildPicker, earliestHandDay, handTotal, parseAmount, Picker, resolveGame, sortHand, validDay } from '../shared/hand';
import { addHand, handItems, handReadOnly, loadHand, onHand, removeHand, updateHand } from './manual';
import { copyText, exportText, openFolder, saveExport } from './exporter';
import { recap, recapText, RecapTile } from '../shared/recap';
import { libraryValue } from '../shared/value';
import { applyTheme } from '../shared/theme';
import { counts, getHistory, loadHistory, onHistory, runningNow, totalPlayed, trackerStatus } from './tracker';
import { applyPurchases, borrowed, costOf, costPerHour, currencyFor, loadPriceData, onPrices, parsePrice, priceInfo, refreshPrices, setPaid, valueGames } from './prices';

const W = window as any;
const ID = 'pti-win';
const PAGE = 25;

const CSS = `
#${ID}-back{position:fixed;inset:0;z-index:9000;-webkit-app-region:no-drag;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;font-family:"Motiva Sans",Arial,sans-serif}
#${ID}{box-sizing:border-box;width:min(1180px,calc(100vw - 40px));height:min(820px,calc(100vh - 40px));display:flex;flex-direction:column;background:var(--sph-page);color:var(--sph-text);border:1px solid var(--sph-line);border-radius:max(var(--sph-radius),6px);box-shadow:0 24px 70px rgba(0,0,0,.65);overflow:hidden;font-size:13px}
#${ID} *{box-sizing:border-box}
#${ID} button{font:inherit;cursor:pointer;border:0;color:inherit}
#${ID} .w-head{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:12px;padding:16px 22px 12px;border-bottom:1px solid var(--sph-line)}
#${ID} .w-title{display:flex;align-items:center;gap:10px;color:var(--sph-strong);font-size:19px;font-weight:600;white-space:nowrap}
#${ID} .w-title i{display:inline-flex;width:28px;height:28px;align-items:center;justify-content:center;border-radius:var(--sph-radius-sm);background:var(--sph-accent-soft);color:var(--sph-accent);font-style:normal}
#${ID} .w-x{justify-self:end;width:34px;height:34px;border-radius:8px;background:transparent;color:var(--sph-muted);font-size:20px;line-height:1}
#${ID} .w-x:hover{background:var(--sph-hover);color:var(--sph-strong)}
#${ID} .seg{display:inline-flex;background:var(--sph-fill);border-radius:max(var(--sph-radius),2px);padding:3px;gap:2px}
#${ID} .seg button{min-width:86px;padding:6px 14px;border-radius:var(--sph-radius-sm);background:transparent;color:var(--sph-muted)}
#${ID} .seg button:hover{color:var(--sph-strong);background:var(--sph-hover)}
#${ID} .seg button.on{background:var(--sph-accent);color:var(--sph-accent-ink)}
#${ID} .w-nav{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;padding:12px 22px 0}
#${ID} .w-nav .nb{width:34px;height:30px;border-radius:var(--sph-radius-sm);background:var(--sph-fill);color:var(--sph-text)}
#${ID} .w-nav .nb:hover:not([disabled]){background:var(--sph-hover);color:var(--sph-strong)}
#${ID} .w-nav .nb[disabled]{opacity:.3;cursor:default}
#${ID} .w-nav .nb.r{justify-self:end}
#${ID} .w-nav .pl{text-align:center;color:var(--sph-strong);font-size:15px;font-weight:600}
#${ID} .w-nav .pl small{display:block;color:var(--sph-muted);font-size:11.5px;font-weight:400;margin-top:2px}
#${ID} .w-body{flex:1;overflow-y:auto;padding:16px 22px 22px}
#${ID} .grid{display:grid;gap:14px;margin-bottom:14px}
#${ID} .g4{grid-template-columns:repeat(4,minmax(0,1fr))}
#${ID} .g2{grid-template-columns:repeat(2,minmax(0,1fr))}
@media (max-width:1100px){#${ID} .g4{grid-template-columns:repeat(2,minmax(0,1fr))}}
#${ID} button:focus-visible,#${ID} input:focus-visible,#${ID} select:focus-visible,#${ID} [tabindex]:focus-visible{outline:2px solid var(--sph-accent);outline-offset:1px}
#${ID} .g21{grid-template-columns:minmax(0,2fr) minmax(0,1fr);margin-top:14px}
#${ID} .tile{background:var(--sph-panel);border:var(--sph-border);border-radius:var(--sph-radius);padding:14px 16px;min-height:96px;display:flex;flex-direction:column;justify-content:space-between;text-align:center}
#${ID} .tile .k{color:var(--sph-muted);font-size:11px;text-transform:uppercase;letter-spacing:1px}
#${ID} .tile .v{color:var(--sph-strong);font-size:26px;font-weight:600;line-height:1.15;margin:6px 0 4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#${ID} .tile .s{color:var(--sph-faint);font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#${ID} .panel.sec{margin-bottom:14px}
#${ID} .grid.in{margin-bottom:0}
#${ID} .in .tile{background:var(--sph-fill);border-color:transparent;min-height:88px;padding:12px 14px}
#${ID} .in .tile .v{font-size:20px}
#${ID} .tile.go{cursor:pointer}
#${ID} .tile.go:hover{background:var(--sph-hover)}
#${ID} .up{color:var(--sph-good)} #${ID} .down{color:var(--sph-bad)}
#${ID} .panel{background:var(--sph-panel);border:var(--sph-border);border-radius:var(--sph-radius);padding:14px 16px;min-width:0;display:flex;flex-direction:column}
#${ID} .ph{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px;min-height:22px}
#${ID} .ph b{color:var(--sph-strong);font-size:12px;text-transform:uppercase;letter-spacing:1.2px;font-weight:600}
#${ID} .ph span{color:var(--sph-faint);font-size:11.5px}
#${ID} .empty{flex:1;display:flex;align-items:center;justify-content:center;text-align:center;color:var(--sph-muted);font-size:12.5px;padding:24px 10px;line-height:1.5}
#${ID} .chart{position:relative;flex:1;min-height:190px;display:flex;flex-direction:column}
#${ID} .chart .plot{position:relative;flex:1;margin-inline-start:34px;display:flex;align-items:flex-end;gap:3px}
#${ID} .chart .gl{position:absolute;left:0;right:0;border-top:1px dashed var(--sph-line);pointer-events:none}
#${ID} .chart .gl em{position:absolute;inset-inline-start:-34px;top:-7px;width:30px;text-align:end;font-style:normal;color:var(--sph-faint);font-size:10px}
#${ID} .chart .c{flex:1;min-width:0;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center}
#${ID} .chart .c i{display:block;width:100%;max-width:38px;min-height:2px;border-radius:var(--sph-radius-sm) var(--sph-radius-sm) 0 0;background:var(--sph-accent);opacity:.9;transition:opacity .15s}
#${ID} .chart .c:hover i{opacity:1;filter:brightness(1.15)}
#${ID} .chart .c.z i{background:var(--sph-fill)}
#${ID} .chart .c.off i{background:transparent}
#${ID} .chart .c.now i{box-shadow:0 0 0 1px var(--sph-strong) inset}
#${ID} .chart .lbls{display:flex;gap:3px;margin-inline-start:34px;height:20px;align-items:flex-end}
#${ID} .chart .lbls u{flex:1;min-width:0;text-align:center;text-decoration:none;color:var(--sph-faint);font-size:10px;white-space:nowrap;overflow:visible}
#${ID} .chart .lbls u.now{color:var(--sph-strong)}
#${ID} .tops{display:flex;flex-direction:column;gap:9px}
#${ID} .trow{display:grid;grid-template-columns:22px minmax(0,1fr) 64px;gap:10px;align-items:center;cursor:pointer;border-radius:var(--sph-radius-sm);padding:2px 4px;margin:0 -4px}
#${ID} .trow:hover{background:var(--sph-fill)}
#${ID} .trow img,#${ID} .trow .ic{width:22px;height:22px;border-radius:3px;background:var(--sph-fill);object-fit:cover}
#${ID} .trow .nm{display:flex;flex-direction:column;gap:4px;min-width:0}
#${ID} .trow .nm span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--sph-text)}
#${ID} .trow .bar{height:6px;border-radius:3px;background:var(--sph-fill);overflow:hidden}
#${ID} .trow .bar i{display:block;height:100%;background:var(--sph-accent);border-radius:3px}
#${ID} .trow b{text-align:end;color:var(--sph-strong);font-weight:600;white-space:nowrap}
#${ID} .heat{display:grid;grid-template-columns:34px repeat(24,minmax(0,1fr));gap:3px;align-items:center}
#${ID} .heat em{font-style:normal;color:var(--sph-faint);font-size:10px;text-align:start}
#${ID} .heat .hh{font-style:normal;color:var(--sph-faint);font-size:9.5px;text-align:center;grid-column:span 6;text-align:start}
#${ID} .heat i{display:block;aspect-ratio:1/1;max-height:22px;border-radius:2px;background:var(--sph-fill)}
#${ID} .vals{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;flex:1}
#${ID} .vals h4{margin:0 0 8px;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:1px;color:var(--sph-muted);text-align:center}
#${ID} .vrow{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;padding:5px 6px;border-radius:var(--sph-radius-sm);cursor:pointer}
#${ID} .vrow:nth-child(even){background:var(--sph-fill)}
#${ID} .vrow:hover{background:var(--sph-hover)}
#${ID} .vrow span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#${ID} .vrow b{font-weight:600;white-space:nowrap}
#${ID} .vrow b.g{color:var(--sph-good)} #${ID} .vrow b.b{color:var(--sph-bad)}
#${ID} .vfoot{margin-top:10px;padding-top:10px;border-top:1px solid var(--sph-line);text-align:center;color:var(--sph-muted);font-size:12px}
#${ID} .vfoot b{color:var(--sph-strong)}
#${ID} .w-foot .warn{color:var(--sph-bad);font-weight:600}
#${ID} .tools{display:flex;justify-content:space-between;gap:10px;align-items:center;margin-bottom:10px}
#${ID} .tools input{width:100%;max-width:260px;background:var(--sph-fill);border:1px solid var(--sph-line);border-radius:var(--sph-radius-sm);color:var(--sph-strong);padding:6px 10px;font:inherit;outline:none}
#${ID} .tools input:focus{border-color:var(--sph-accent)}
#${ID} .tools .cnt{color:var(--sph-faint);font-size:11.5px;white-space:nowrap}
#${ID} table{width:100%;border-collapse:collapse;table-layout:fixed}
#${ID} th{color:var(--sph-muted);font-size:10.5px;font-weight:600;text-transform:uppercase;letter-spacing:.8px;text-align:end;padding:6px 8px;border-bottom:1px solid var(--sph-line);cursor:pointer;white-space:nowrap;user-select:none}
#${ID} th:first-child,#${ID} td:first-child{text-align:start}
#${ID} th:hover{color:var(--sph-strong)}
#${ID} th.on{color:var(--sph-accent)}
#${ID} td{padding:6px 8px;text-align:end;border-bottom:1px solid var(--sph-line);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums}
#${ID} tr.gr:hover td{background:var(--sph-fill)}
#${ID} td .gn{display:flex;align-items:center;gap:8px;cursor:pointer;min-width:0}
#${ID} td .gn img,#${ID} td .gn .ic{width:20px;height:20px;border-radius:3px;flex:none;background:var(--sph-fill);object-fit:cover}
#${ID} td .gn span{overflow:hidden;text-overflow:ellipsis}
#${ID} td .gn:hover span{color:var(--sph-strong);text-decoration:underline}
#${ID} td .pr{cursor:pointer;border-bottom:1px dotted var(--sph-faint)}
#${ID} td .pr:hover{color:var(--sph-strong)}
#${ID} td .src{color:var(--sph-faint);font-size:10.5px;margin-inline-start:4px}
#${ID} td input{width:90px;background:var(--sph-bg);border:1px solid var(--sph-accent);border-radius:var(--sph-radius-sm);color:var(--sph-strong);padding:2px 6px;font:inherit;text-align:end;outline:none}
#${ID} .dim{color:var(--sph-faint)}
#${ID} .more{display:flex;justify-content:center;margin-top:12px}
${btnCss(`#${ID} .btn`)}
#${ID} .w-foot{text-align:center;color:var(--sph-faint);font-size:11.5px;margin-top:6px;line-height:1.6}
#${ID} .live{display:inline-flex;align-items:center;gap:6px;color:var(--sph-good);font-size:11.5px}
#${ID} .live:before{content:"";width:7px;height:7px;border-radius:50%;background:var(--sph-good)}
#${ID} .hand-form{display:grid;grid-template-columns:minmax(0,2.2fr) minmax(0,1fr) minmax(0,1.2fr) minmax(0,2fr) auto;gap:8px;align-items:center;margin-bottom:6px}
#${ID} .hand-form input{min-width:0;width:100%;background:var(--sph-fill);border:1px solid var(--sph-line);border-radius:var(--sph-radius-sm);color:var(--sph-strong);padding:6px 9px;font:inherit;outline:none;color-scheme:light dark}
#${ID} .hand-form input:focus{border-color:var(--sph-accent)}
#${ID} .hand-form .acts{display:flex;gap:6px}
#${ID} .hand-hint{color:var(--sph-faint);font-size:11.5px;margin:2px 0 10px}
#${ID} .hand-hint.bad{color:var(--sph-bad)}
#${ID} .hrow{display:grid;grid-template-columns:20px minmax(0,1.6fr) 80px 96px minmax(0,1.6fr) auto;gap:10px;align-items:center;padding:5px 6px;border-radius:var(--sph-radius-sm)}
#${ID} .hrow:nth-child(even){background:var(--sph-fill)}
#${ID} .hrow img,#${ID} .hrow .ic{width:20px;height:20px;border-radius:3px;background:var(--sph-fill);object-fit:cover}
#${ID} .hrow span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#${ID} .hrow b{font-weight:600;text-align:end;white-space:nowrap}
#${ID} .hrow b.neg{color:var(--sph-bad)}
#${ID} .hrow .acts{display:flex;gap:4px}
#${ID} .hrow .acts button,#${ID} .lnk{background:transparent;color:var(--sph-muted);padding:2px 6px;border-radius:var(--sph-radius-sm);font-size:12px}
#${ID} .hrow .acts button:hover,#${ID} .lnk:hover{background:var(--sph-hover);color:var(--sph-strong)}
#${ID} .hrow .acts button.warn{color:var(--sph-bad)}
#${ID} .hrow.on{outline:1px solid var(--sph-accent)}
#${ID} .exp{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
#${ID} .exp-msg{margin-top:10px;color:var(--sph-muted);font-size:12px;line-height:1.6;word-break:break-all}
#${ID} .exp-msg code{font-family:Consolas,monospace;font-size:11.5px;color:var(--sph-strong)}
#${ID} .exp-msg.bad{color:var(--sph-bad)}
#${ID} .err{margin:40px auto;max-width:460px;text-align:center;color:var(--sph-muted);line-height:1.6}
#${ID} .err b{display:block;color:var(--sph-strong);font-size:15px;margin-bottom:6px}
@media (max-width:980px){#${ID} .g21{grid-template-columns:minmax(0,1fr)} #${ID} .hand-form{grid-template-columns:minmax(0,1fr) minmax(0,1fr)} #${ID} .g2{grid-template-columns:minmax(0,1fr)} #${ID} .g4{grid-template-columns:repeat(2,minmax(0,1fr))} #${ID} .seg button{min-width:0}}
`;

type SortKey = 'name' | 'period' | 'total' | 'price' | 'cph' | 'last';
interface ViewState {
	range: Range;
	offset: number;
	q: string;
	sort: SortKey;
	desc: boolean;
	shown: number;
	editing?: number;
	/** the "Added by hand" form (kept here so redraws while typing don't lose it) */
	hf: { game: string; appid?: number; amount: string; date: string; note: string; edit?: string; msg?: string; bad?: boolean };
	handAll?: boolean;
	/** entry waiting for a second click on Remove */
	del?: string;
	exp?: { text: string; bad?: boolean; paths?: string[] };
	/** the year in review was just copied */
	copied?: boolean;
}

const emptyForm = (): ViewState['hf'] => ({ game: '', amount: '', date: '', note: '' });

let state: ViewState | undefined;
let cleanupFns: (() => void)[] = [];

function mainPopup(): any {
	try {
		return W.g_PopupManager?.GetExistingPopup?.('SP Desktop_uid0');
	} catch {
		return undefined;
	}
}

const ov = (appid: number) => {
	try {
		return W.appStore?.GetAppOverviewByAppID?.(appid);
	} catch {
		return undefined;
	}
};
export const gameName = (appid: number) => String(ov(appid)?.display_name ?? `App ${appid}`);
function icon(appid: number) {
	const h = ov(appid)?.icon_hash;
	return h && appid <= 0x7fffffff
		? `<img loading="lazy" src="https://cdn.cloudflare.steamstatic.com/steamcommunity/public/images/apps/${appid}/${esc(h)}.jpg" onerror="this.style.visibility='hidden'">`
		: '<span class="ic"></span>';
}
/** Library games with playtime that this plugin counts (software only when turned on). */
function libraryGames(s: Settings): any[] {
	try {
		return (W.appStore?.allApps ?? []).filter((a: any) => Number(a?.minutes_playtime_forever) > 0 && Number(a.appid) <= 0x7fffffff && counts(Number(a.appid), s));
	} catch {
		return [];
	}
}
const perHour = (v: number, cur: string) => `${money(v, cur)}/h`;

const pct = (a: number, b: number) => (b > 0 ? Math.round(((a - b) / b) * 100) : undefined);

function tiles(sum: Summary, prev: Summary | undefined, label: string, fallback: string) {
	const change = prev ? pct(sum.total, prev.total) : undefined;
	const vs =
		change === 0
			? `No change vs ${esc(label)}`
			: change !== undefined
				? `<span class="${change > 0 ? 'up' : 'down'}">${change > 0 ? '▲' : '▼'} ${Math.abs(change)}%</span> vs ${esc(label)}`
				: prev && sum.total > 0
					? `Nothing played ${label.startsWith('the same') ? 'on ' : ''}${esc(label)}`
					: prev
						? 'No play in either period'
						: esc(fallback) || '&nbsp;';
	const avg = sum.total / sum.days;
	const top = sum.games[0];
	const longest = sum.longest;
	return `<div class="grid g4">
		<div class="tile"><div class="k">Time played</div><div class="v">${dur(sum.total)}</div><div class="s">${vs}</div></div>
		<div class="tile"><div class="k">Daily average</div><div class="v">${dur(avg)}</div><div class="s">${sum.activeDays} of ${sum.days} day${sum.days === 1 ? '' : 's'} with play</div></div>
		<div class="tile"><div class="k">${sum.games.length === 1 ? 'Game played' : 'Games played'}</div><div class="v">${sum.games.length}</div><div class="s">${top ? `Most: ${esc(gameName(top.appid))}` : '&nbsp;'}</div></div>
		<div class="tile"><div class="k">Longest session</div><div class="v">${longest ? dur(longest[2]) : '—'}</div><div class="s">${longest ? esc(gameName(longest[0])) : `${sum.sessions} sessions`}</div></div>
	</div>`;
}

function chart(p: ReturnType<typeof period>) {
	const b = p.buckets;
	const max = Math.max(...b.map((x) => x.sec), 0);
	if (!max) return `<div class="empty">No play recorded in this period yet.</div>`;
	// a round number of hours (or minutes) for the guide lines
	const steps = [600, 1800, 3600, 7200, 3 * 3600, 6 * 3600, 12 * 3600, 24 * 3600, 48 * 3600, 100 * 3600, 200 * 3600, 500 * 3600, 1000 * 3600];
	const step = steps.find((s) => s * 3 >= max) ?? Math.ceil(max / 3 / 3600) * 3600;
	const top = step * Math.max(1, Math.ceil(max / step));
	const lines = [];
	for (let v = step; v <= top; v += step) lines.push(`<div class="gl" style="bottom:${((v / top) * 100).toFixed(2)}%"><em>${hrs(v)}</em></div>`);
	const today = new Date();
	const every = b.length <= 12 ? 1 : b.length <= 16 ? 2 : 5;
	const isNow = (x: (typeof b)[0]) => today >= x.from && today < x.to;
	const bars = b
		.map((x) => {
			const cls = x.off ? 'off' : x.sec < 30 ? 'z' : '';
			return `<div class="c ${cls} ${isNow(x) ? 'now' : ''}" title="${esc(x.title)}: ${x.off ? 'not tracked' : dur(x.sec)}"><i style="height:${x.sec ? Math.max(1, (x.sec / top) * 100).toFixed(2) : 0}%"></i></div>`;
		})
		.join('');
	const lbls = b.map((x, i) => `<u class="${isNow(x) ? 'now' : ''}">${every === 1 || i === 0 || (i + 1) % every === 0 || isNow(x) ? esc(x.label) : ''}</u>`).join('');
	return `<div class="chart"><div class="plot">${lines.join('')}${bars}</div><div class="lbls">${lbls}</div></div>`;
}

function topGames(sum: Summary) {
	if (!sum.games.length) return `<div class="empty">Games you play in this period show up here.</div>`;
	const max = sum.games[0].sec;
	return (
		`<div class="tops">` +
		sum.games
			.slice(0, 7)
			.map(
				(g) =>
					`<div class="trow" data-app="${g.appid}" title="${esc(gameName(g.appid))}${g.away ? ` · ${dur(g.away)} on other devices` : ''}">${icon(g.appid)}<div class="nm"><span>${esc(gameName(g.appid))}</span><div class="bar"><i style="width:${Math.max(2, (g.sec / max) * 100).toFixed(1)}%"></i></div></div><b>${dur(g.sec)}</b></div>`,
			)
			.join('') +
		`</div>`
	);
}

function heat(sum: Summary, s: Settings) {
	const max = Math.max(...sum.heat.flat());
	if (!max) return `<div class="empty">Shows the days and hours you play, once you have played with Playtime Insights on.</div>`;
	const fd = firstDay(s.weekStart);
	const hourLbl = (h: number) => (s.clock24 ? `${String(h).padStart(2, '0')}:00` : h === 0 ? '12am' : h === 12 ? '12pm' : h < 12 ? `${h}am` : `${h - 12}pm`);
	let out = `<div class="heat"><em></em>${[0, 6, 12, 18].map((h) => `<em class="hh">${hourLbl(h)}</em>`).join('')}`;
	for (let i = 0; i < 7; i++) {
		const wd = (fd + i) % 7;
		out += `<em>${WEEKDAYS[wd]}</em>`;
		for (let h = 0; h < 24; h++) {
			const v = sum.heat[wd][h];
			const a = v ? 0.18 + 0.82 * Math.sqrt(v / max) : 0;
			out += `<i title="${WEEKDAYS[wd]} ${hourLbl(h)}: ${dur(v)}"${v ? ` style="background:var(--sph-accent);opacity:${a.toFixed(2)}"` : ''}></i>`;
		}
	}
	return out + '</div>';
}

function valueLists(s: Settings) {
	if (s.basis === 'off') return `<div class="empty">Cost per hour is turned off in the settings.</div>`;
	const rows: { appid: number; v: number; cur: string; c: number }[] = [];
	const ids = new Set<number>(libraryGames(s).map((a) => Number(a.appid)));
	for (const e of handItems()) ids.add(e.appid);
	for (const appid of ids) {
		const c = costPerHour(appid, totalPlayed(appid, s.tracking), s);
		if (c && c.cost.v > 0) rows.push({ appid, v: c.v, cur: c.cur, c: c.cost.v });
	}
	if (!rows.length)
		return `<div class="empty">Nothing to show yet. Games need a price (paid games only)${s.minHours > 0 ? ` and at least ${s.minHours} hour${s.minHours === 1 ? '' : 's'} played` : ''}. Prices load a minute after Steam starts, or type what you paid in the table below.</div>`;
	// compare in the most common currency only
	const counts = new Map<string, number>();
	rows.forEach((r) => counts.set(r.cur, (counts.get(r.cur) ?? 0) + 1));
	const cur = [...counts].sort((a, b) => b[1] - a[1])[0][0];
	const same = rows.filter((r) => r.cur === cur).sort((a, b) => a.v - b.v);
	const n = Math.min(5, Math.floor(same.length / 2) || 1);
	const best = same.slice(0, n);
	const worst = same.length > 1 ? same.slice(-n).reverse() : [];
	const li = (r: (typeof rows)[0], cls: string) => `<div class="vrow" data-app="${r.appid}" title="${esc(gameName(r.appid))}\nPrice: ${esc(money(r.c, r.cur))}"><span>${esc(gameName(r.appid))}</span><b class="${cls}">${esc(perHour(r.v, r.cur))}</b></div>`;
	let spent = 0;
	let hours = 0;
	for (const r of same) {
		spent += r.c;
		hours += r.c / r.v;
	}
	return (
		`<div class="vals"><div><h4>Best value</h4>${best.map((r) => li(r, 'g')).join('')}</div><div><h4>Least value</h4>${worst.length ? worst.map((r) => li(r, 'b')).join('') : '<div class="dim" style="text-align:center">—</div>'}</div></div>` +
		`<div class="vfoot">Overall <b>${esc(money(spent / Math.max(hours, 0.01), cur))}</b> per hour across ${same.length} game${same.length === 1 ? '' : 's'}</div>`
	);
}

const tile = (k: string, v: string, s: string, appid?: number) =>
	`<div class="tile${appid ? ' go' : ''}"${appid ? ` data-app="${appid}"` : ''}><div class="k">${esc(k)}</div><div class="v" title="${esc(v)}">${esc(v)}</div><div class="s" title="${esc(s)}">${esc(s)}</div></div>`;

const gamesN = (n: number) => `${n.toLocaleString('en-US')} game${n === 1 ? '' : 's'}`;

/** What the library is worth next to what was paid (four tiles). */
function libValuePanel(s: Settings) {
	const { prices, paid } = priceInfo();
	const v = libraryValue(valueGames(s), prices, paid.items);
	if (!v) return `<div class="empty">Store prices load a minute after Steam starts. Then this shows what your library is worth.</div>`;
	const saved = v.paidFull - v.paidForThose;
	const m = (n: number) => money(n, v.cur);
	return (
		`<div class="grid g4 in">` +
		tile('At full price', m(v.full), `${gamesN(v.priced)} sold on Steam`) +
		tile('At today’s prices', m(v.today), v.full > v.today ? `${Math.round((1 - v.today / v.full) * 100)}% less with today’s sales` : 'No sales on them today') +
		tile('You paid', v.paidGames ? m(v.paid) : '—', v.paidGames ? `${gamesN(v.paidGames)} with a known price` : 'Read your purchase history first') +
		tile(saved < 0 ? 'Paid above full price' : 'You saved', v.paidFull ? m(Math.abs(saved)) : '—', v.paidFull ? `${Math.round((Math.abs(saved) / v.paidFull) * 100)}% ${saved < 0 ? 'above' : 'below'} the full price of those` : 'Needs what you paid') +
		`</div>` +
		(v.waiting ? `<div class="vfoot">Prices of ${gamesN(v.waiting)} are still to be loaded, so this is not everything yet.</div>` : '') +
		(v.other ? `<div class="vfoot">${gamesN(v.other)} bought in another currency ${v.other === 1 ? 'is' : 'are'} not in “You paid”.</div>` : '')
	);
}

/** When each game was added to the library (Steam's own date). */
function addedDates(s: Settings): { appid: number; at: number }[] {
	try {
		return (W.appStore?.allApps ?? [])
			.filter((a: any) => Number(a?.rt_purchased_time) > 0 && Number(a.appid) <= 0x7fffffff && counts(Number(a.appid), s) && !borrowed(a))
			.map((a: any) => ({ appid: Number(a.appid), at: Number(a.rt_purchased_time) }));
	} catch {
		return [];
	}
}
let lastRecap: string | undefined;

function table(sum: Summary, v: ViewState, s: Settings) {
	const inPeriod = new Map(sum.games.map((g) => [g.appid, g.sec]));
	const ids = new Set<number>(sum.games.map((g) => g.appid));
	for (const a of libraryGames(s)) ids.add(Number(a.appid));
	for (const e of handItems()) ids.add(e.appid);
	const q = v.q.trim().toLowerCase();
	let rows = [...ids].map((appid) => {
		const o = ov(appid);
		const total = totalPlayed(appid, s.tracking);
		const cost = costOf(appid, s);
		const cph = costPerHour(appid, total, s);
		return { appid, name: gameName(appid), period: inPeriod.get(appid) ?? 0, total, hand: handTotal(handItems(), appid), cost, cph, last: Number(o?.rt_last_time_played) || 0 };
	});
	if (q) rows = rows.filter((r) => r.name.toLowerCase().includes(q));
	const key = v.sort;
	const val = (r: (typeof rows)[0]): number | string =>
		key === 'name' ? r.name.toLowerCase() : key === 'period' ? r.period : key === 'total' ? r.total : key === 'price' ? (r.cost?.v ?? (v.desc ? -1 : Infinity)) : key === 'cph' ? (r.cph?.v ?? (v.desc ? -1 : Infinity)) : r.last;
	rows.sort((a, b) => {
		const x = val(a);
		const y = val(b);
		const c = typeof x === 'string' ? x.localeCompare(y as string) : (x as number) - (y as number);
		return (v.desc ? -c : c) || b.total - a.total;
	});
	const th = (k: SortKey, label: string, w: string) => `<th data-sort="${k}" class="${v.sort === k ? 'on' : ''}" style="width:${w}">${label}${v.sort === k ? (v.desc ? ' ▾' : ' ▴') : ''}</th>`;
	const srcLbl = (c: NonNullable<(typeof rows)[0]['cost']>) => (c.src === 'manual' ? 'typed' : c.src === 'history' ? (c.approx ? 'paid, approx.' : 'paid') : c.src === 'free' ? '' : s.basis === 'current' ? 'store, sale' : 'store');
	const body = rows
		.slice(0, v.shown)
		.map((r) => {
			const price =
				v.editing === r.appid
					? `<input data-edit="${r.appid}" data-was="${r.cost && r.cost.src !== 'free' ? r.cost.v : r.cost ? 0 : ''}" placeholder="${esc(r.cost?.cur ?? 'price')}" value="${r.cost && r.cost.src !== 'free' ? r.cost.v : r.cost ? 0 : ''}">`
					: `<span class="pr" data-price="${r.appid}" title="Click to type what you paid">${r.cost ? (r.cost.src === 'free' ? 'Free' : esc(money(r.cost.v, r.cost.cur))) : '<span class="dim">Add price</span>'}</span>${r.cost && r.cost.src !== 'free' ? `<span class="src">${srcLbl(r.cost)}</span>` : ''}`;
			return `<tr class="gr"><td><div class="gn" data-app="${r.appid}">${icon(r.appid)}<span>${esc(r.name)}</span></div></td><td>${r.period ? dur(r.period) : '<span class="dim">—</span>'}</td><td${r.hand ? ` title="${esc(`${dur(Math.max(0, r.total - r.hand), false)} played, ${r.hand < 0 ? '−' : '+'}${dur(Math.abs(r.hand))} added by hand`)}"` : ''}>${dur(r.total, false)}${r.hand ? `<span class="src">${r.hand < 0 ? '−' : '+'}${hrs(Math.abs(r.hand))} hand</span>` : ''}</td><td>${price}</td><td>${r.cost?.src === 'free' ? 'Free' : r.cph ? esc(perHour(r.cph.v, r.cph.cur)) : '<span class="dim">—</span>'}</td><td>${r.last ? shortDate(new Date(r.last * 1000)) + (new Date(r.last * 1000).getFullYear() !== new Date().getFullYear() ? `, ${new Date(r.last * 1000).getFullYear()}` : '') : '<span class="dim">—</span>'}</td></tr>`;
		})
		.join('');
	return (
		`<div class="tools"><input data-q placeholder="Search games" value="${esc(v.q)}"><div class="cnt">${rows.length} game${rows.length === 1 ? '' : 's'}</div></div>` +
		`<table><thead><tr>${th('name', 'Game', '34%')}${th('period', 'This period', '13%')}${th('total', 'Total', '12%')}${th('price', 'Price', '15%')}${th('cph', 'Per hour', '12%')}${th('last', 'Last played', '14%')}</tr></thead><tbody>${body}</tbody></table>` +
		(rows.length > v.shown ? `<div class="more"><button class="btn" data-more>Show ${Math.min(PAGE, rows.length - v.shown)} more</button></div>` : '')
	);
}

/** Games that can be picked in the "Added by hand" form (built once per opening of the window). */
let pickerCache: Picker | undefined;
function picker(s: Settings): Picker {
	if (pickerCache) return pickerCache;
	const apps: { appid: number; name: string }[] = [];
	try {
		for (const a of W.appStore?.allApps ?? []) {
			const appid = Number(a?.appid);
			if (appid && a.display_name && counts(appid, s)) apps.push({ appid, name: String(a.display_name) });
		}
	} catch {}
	// games already in the list (maybe no longer in the library) can be picked too
	const have = new Set(apps.map((a) => a.appid));
	for (const e of handItems()) if (!have.has(e.appid)) (have.add(e.appid), apps.push({ appid: e.appid, name: gameName(e.appid) }));
	return (pickerCache = buildPicker(apps));
}
/** What the game field shows for a game. */
const pickLabel = (appid: number, s: Settings) => picker(s).label.get(appid) ?? `#${appid}`;

const dayText = (k?: string) => {
	if (!k) return 'No date';
	const d = parseDay(k);
	return shortDate(d) + (d.getFullYear() !== new Date().getFullYear() ? `, ${d.getFullYear()}` : '');
};

function handPanel(v: ViewState) {
	const f = v.hf;
	const items = sortHand(handItems());
	const shown = v.handAll ? items : items.slice(0, 8);
	const list = shown
		.map(
			(e) =>
				`<div class="hrow${f.edit === e.id ? ' on' : ''}">${icon(e.appid)}<span title="${esc(gameName(e.appid))}">${esc(gameName(e.appid))}</span><b class="${e.sec < 0 ? 'neg' : ''}">${e.sec < 0 ? '−' : '+'}${dur(Math.abs(e.sec))}</b><span class="dim">${esc(dayText(e.date))}</span><span class="dim" title="${esc(e.note ?? '')}">${esc(e.note ?? '')}</span><div class="acts"><button data-hedit="${esc(e.id)}">Edit</button><button data-hdel="${esc(e.id)}" class="${v.del === e.id ? 'warn' : ''}">${v.del === e.id ? 'Remove?' : 'Remove'}</button></div></div>`,
		)
		.join('');
	const today = new Date();
	const max = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
	return (
		`<div class="hand-form">` +
		`<input data-hf="game" list="${ID}-games" placeholder="Game" value="${esc(f.game)}" autocomplete="off">` +
		`<input data-hf="amount" placeholder="2h 30m" value="${esc(f.amount)}" title="Hours and minutes: 2h 30m, 90m, 1.5 or 2:30. Start with - to take time away.">` +
		`<input data-hf="date" type="date" max="${max}" value="${esc(f.date)}" title="The day it was played (optional)">` +
		`<input data-hf="note" placeholder="Note (optional)" maxlength="200" value="${esc(f.note)}">` +
		`<div class="acts"><button class="btn pri" data-hsave>${f.edit ? 'Save' : 'Add'}</button>${f.edit ? '<button class="btn" data-hcancel>Cancel</button>' : ''}</div>` +
		`</div>` +
		`<div class="hand-hint${f.bad ? ' bad' : ''}">${esc(f.msg ?? (handReadOnly() ? 'This list was saved by a newer version of Playtime Insights, so it can only be viewed here.' : 'Pick the game from the list (or type #appid). Time played on another PC, offline, or before tracking started. With a date it shows in the charts; without one it only counts in the totals. Start with - to take time away. Steam’s own numbers are not changed.'))}</div>` +
		(items.length ? `<div>${list}</div>` : '') +
		(items.length > 8 ? `<div class="more"><button class="btn" data-hall>${v.handAll ? 'Show fewer' : `Show all ${items.length}`}</button></div>` : '')
	);
}

function exportPanel(v: ViewState) {
	const e = v.exp;
	return (
		`<div class="exp"><button class="btn" data-exp="csv" title="Three files: per-game totals, day by day, sessions">Save CSV</button><button class="btn" data-exp="json">Save JSON</button>` +
		`<button class="btn" data-copy="csv" title="Per-game totals">Copy CSV</button><button class="btn" data-copy="json">Copy JSON</button></div>` +
		`<div class="exp-msg${e?.bad ? ' bad' : ''}">${
			e
				? `${esc(e.text)}${e.paths?.length ? `<br>${e.paths.map((p) => `<code>${esc(p)}</code>`).join('<br>')}<br><button class="lnk" data-folder>Open folder</button> <button class="lnk" data-copypath>Copy path</button>` : ''}`
				: 'Per-game totals (with time added by hand), every day recorded and every session. CSV opens in Excel; files are saved in the exports folder next to your playtime data.'
		}</div>`
	);
}

function prevLabel(r: Range, partial: boolean) {
	const unit = r === 'week' ? 'week' : r === 'month' ? 'month' : 'year';
	return partial ? `the same days last ${unit}` : `the ${unit} before`;
}

async function render(root: HTMLElement, keepTable = false) {
	const s = await getSettings();
	const h = getHistory() ?? (await loadHistory());
	const v = state!;
	const fd = firstDay(s.weekStart);
	const hand = handItems();
	const handDay = earliestHandDay(hand);
	const earliest = handDay ? parseDay(handDay).getTime() : undefined;
	const p = period(v.range, v.offset, fd, h.since, earliest);
	const live = runningNow();
	const sum = summarize(h, p, live, hand);
	// compare with the period before; for a period still running, only the same number of days
	// time added by hand can go back before tracking started
	const trackedStart = Math.min(new Date(new Date(h.since).toDateString()).getTime(), earliest ?? Infinity);
	const tomorrow = addDays(new Date(new Date().toDateString()), 1);
	let prev: Summary | undefined;
	let partial = false;
	let fallback = v.range === 'all' ? `${sum.days} day${sum.days === 1 ? '' : 's'} tracked` : '';
	if (v.range !== 'all') {
		const pp = period(v.range, v.offset + 1, fd, h.since);
		const elapsed = Math.round((Math.min(tomorrow.getTime(), p.to.getTime()) - p.from.getTime()) / 86400000);
		if (p.to > tomorrow) {
			const cut = addDays(pp.from, elapsed);
			if (cut < pp.to) {
				pp.to = cut;
				partial = true;
			}
		}
		if (partial && elapsed < 2) fallback = 'Comparison starts tomorrow';
		else if (pp.from.getTime() < trackedStart) fallback = 'No earlier data to compare';
		else prev = summarize(h, pp, [], hand);
	}
	const canBack = v.range !== 'all' && p.from.getTime() > trackedStart;
	const lastDay = addDays(p.to, -1);
	const endText = p.to > tomorrow ? 'today' : shortDate(lastDay);
	const sub =
		v.range === 'all'
			? `Since ${longDate(new Date(Math.min(h.since, earliest ?? Infinity)))}`
			: v.range === 'week' && v.offset >= 2
				? `${shortDate(p.from)} – ${shortDate(lastDay)}, ${lastDay.getFullYear()}`
				: `${shortDate(new Date(Math.max(p.from.getTime(), Math.min(trackedStart, p.to.getTime() - 1))))} – ${endText}`;
	const review: RecapTile[] = s.recap && v.range === 'year' ? recap(h, p, sum, hand, gameName, addedDates(s)) : [];
	lastRecap = review.length ? recapText(p, sum, review, trackedStart) : undefined;
	const seedTotal = Object.values(h.seed.two).reduce((a, b) => a + b, 0);
	const body = root.querySelector('.w-body') as HTMLElement | null;
	const scroll = body?.scrollTop ?? 0;
	const oldTable = keepTable ? (root.querySelector('.tbl') as HTMLElement | null) : null;
	const tableHtml = oldTable ? '' : table(sum, v, s); // live updates keep the table (the heaviest part)
	rememberFocus(root);
	root.innerHTML = `
		<div class="w-head">
			<div class="w-title"><i>◷</i>Playtime Insights</div>
			<div class="seg">${RANGES.map(([id, l]) => `<button data-range="${id}" aria-pressed="${v.range === id}" class="${v.range === id ? 'on' : ''}">${l}</button>`).join('')}</div>
			<button class="w-x" data-close title="Close (Esc)" aria-label="Close">×</button>
		</div>
		<div class="w-nav">
			<button class="nb" data-step="1" ${canBack ? '' : 'disabled'} title="Earlier" aria-label="Earlier">◀</button>
			<div class="pl">${esc(p.label)}<small>${esc(sub)}${live.length ? ` · <span class="live">Playing ${esc(gameName(live[0].appid))}</span>` : ''}</small></div>
			<button class="nb r" data-step="-1" ${v.offset > 0 ? '' : 'disabled'} title="Later" aria-label="Later">▶</button>
		</div>
		<div class="w-body">
			${tiles(sum, prev, prevLabel(v.range, partial), fallback)}
			${
				review.length
					? `<div class="panel sec"><div class="ph"><b>${p.from.getFullYear()} in review</b><button class="lnk" data-recap>${v.copied ? 'Copied' : 'Copy as text'}</button></div><div class="grid g4 in">${review.map((t) => tile(t.k, t.v, t.s, t.appid)).join('')}</div></div>`
					: ''
			}
			<div class="grid g2">
				<div class="panel"><div class="ph"><b>${v.range === 'year' || v.range === 'all' ? 'Month by month' : 'Day by day'}</b><span>${v.range === 'year' || v.range === 'all' ? 'hours per month' : 'hours per day'}</span></div>${chart(p)}</div>
				<div class="panel"><div class="ph"><b>Top games</b><span>${sum.games.length ? `${sum.games.length} played` : ''}</span></div>${topGames(sum)}</div>
			</div>
			<div class="grid g2">
				<div class="panel"><div class="ph"><b>When you play</b><span>${v.range === 'all' ? 'all time' : 'this period'}</span></div>${heat(sum, s)}</div>
				<div class="panel"><div class="ph"><b>Value for money</b><span>cost per hour, all time</span></div>${valueLists(s)}</div>
			</div>
			${s.libValue && s.basis !== 'off' ? `<div class="panel sec"><div class="ph"><b>Library value</b><span>all your games, not only the ones played</span></div>${libValuePanel(s)}</div>` : ''}
			<div class="panel"><div class="ph"><b>All games</b><span>click a price to change it</span></div><div class="tbl">${tableHtml}</div></div>
			<div class="grid g21">
				<div class="panel" data-hand-panel><div class="ph"><b>Added by hand</b><span>${hand.length ? `${hand.length} entr${hand.length === 1 ? 'y' : 'ies'}` : ''}</span></div>${handPanel(v)}</div>
				<div class="panel"><div class="ph"><b>Export</b><span>CSV and JSON</span></div>${exportPanel(v)}</div>
			</div>
			<div class="w-foot">Tracking since ${longDate(new Date(h.since))}${sum.away >= 60 ? ` · ${dur(sum.away)} of this period was played on another device` : ''}${Math.abs(sum.hand) >= 60 ? ` · ${sum.hand < 0 ? '−' : ''}${dur(Math.abs(sum.hand))} added by hand` : ''}${
				Math.abs(sum.handNoDate) >= 60 ? `<br>${dur(Math.abs(sum.handNoDate))} added by hand without a date is in the totals, not in the chart.` : ''
			}${
				!s.tracking ? '<br>Tracking is off in the settings, so nothing new is recorded.' : ''
			}${trackerStatus().canSave === false ? '<br><b class="warn">Your playtime file couldn’t be opened. New play is kept and added to it as soon as it opens (tried again every few minutes).</b>' : ''}${seedTotal && v.range === 'all' ? `<br>Before tracking, Steam counted ${dur(seedTotal)} in the two weeks up to ${longDate(new Date(h.seed.at))}.` : ''}</div>
		</div>`;
	// live updates (a game running) leave the table alone: it's the heaviest part and may be in use
	const newTable = root.querySelector('.tbl');
	if (oldTable && newTable) newTable.replaceWith(oldTable);
	const nb = root.querySelector('.w-body') as HTMLElement | null;
	if (nb) nb.scrollTop = scroll;
	lastSum = sum;
	focusEditor(root);
	restoreFocus(root);
}

/** After a redraw, put the cursor back in the "Added by hand" field it was in. */
let handFocus: { f: string; a: number; b: number } | undefined;
function rememberFocus(root: HTMLElement) {
	const a = root.ownerDocument.activeElement as HTMLInputElement | null;
	const f = a && root.contains(a) ? a.getAttribute('data-hf') : null;
	handFocus = f ? { f, a: a!.selectionStart ?? 0, b: a!.selectionEnd ?? 0 } : undefined;
}
function restoreFocus(root: HTMLElement) {
	if (!handFocus) return;
	const el = root.querySelector(`[data-hf="${handFocus.f}"]`) as HTMLInputElement | null;
	if (el) {
		el.focus();
		try {
			if (el.type !== 'date') el.setSelectionRange(handFocus.a, handFocus.b);
		} catch {}
	}
	handFocus = undefined;
}

let lastSum: Summary | undefined;

/** Redraw only the table (search, sort, show more, price edits): the rest stays as it is. */
async function renderTable(root: HTMLElement) {
	const s = await getSettings();
	const box = root.querySelector('.tbl') as HTMLElement | null;
	if (!box || !lastSum) return render(root);
	const q = root.querySelector('[data-q]') as HTMLInputElement | null;
	const hadFocus = !!q && root.ownerDocument.activeElement === q;
	const [from, to] = [q?.selectionStart ?? 0, q?.selectionEnd ?? 0];
	box.innerHTML = table(lastSum, state!, s);
	if (hadFocus) {
		const nq = box.querySelector('[data-q]') as HTMLInputElement | null;
		nq?.focus();
		nq?.setSelectionRange(from, to); // where it was: you may be typing in the middle of the name
	}
	focusEditor(root);
}

function focusEditor(root: HTMLElement) {
	const ed = root.querySelector('[data-edit]') as HTMLInputElement | null;
	if (ed) {
		ed.focus();
		ed.select();
	}
}

function errorPanel(root: HTMLElement, e: unknown) {
	root.innerHTML = `<div class="w-head"><div class="w-title"><i>◷</i>Playtime Insights</div><div></div><button class="w-x" data-close title="Close (Esc)" aria-label="Close">×</button></div>
		<div class="err"><b>Something went wrong</b>${esc(String((e as Error)?.message ?? e))}<br><br><button class="btn" data-close>Close</button></div>`;
}

function goToGame(appid: number) {
	close();
	try {
		W.SteamClient?.URL?.ExecuteSteamURL?.(`steam://nav/games/details/${appid}`);
	} catch {}
}

export function close() {
	cleanupFns.forEach((f) => {
		try {
			f();
		} catch {}
	});
	cleanupFns = [];
	state = undefined;
	lastSum = undefined; // free the numbers while the window is closed
	pickerCache = undefined;
	const doc = mainPopup()?.m_popup?.document as Document | undefined;
	doc?.getElementById(`${ID}-back`)?.remove();
	doc?.getElementById(`${ID}-css`)?.remove();
}

export const isOpen = () => !!(mainPopup()?.m_popup?.document as Document | undefined)?.getElementById(`${ID}-back`);

/**
 * Open the Insights window over the main Steam window.
 * addFor: a game to add time for by hand (from the library card): the form is filled in and shown.
 */
export async function openInsights(range?: Range, addFor?: number) {
	const popup = mainPopup();
	const doc = popup?.m_popup?.document as Document | undefined;
	if (!doc?.body) return false;
	const s = await getSettings();
	await Promise.all([loadHistory(), loadPriceData(), loadHand()]);
	if (state || isOpen()) close(); // also cleans up after a main window that was closed with Insights open
	state = { range: range ?? s.range, offset: 0, q: '', sort: 'period', desc: true, shown: PAGE, hf: emptyForm() };
	if (addFor) {
		state.hf.appid = addFor;
		state.hf.game = pickLabel(addFor, s);
	}
	if (!doc.getElementById(`${ID}-css`)) {
		const st = doc.createElement('style');
		st.id = `${ID}-css`;
		st.textContent = CSS;
		doc.head.appendChild(st);
	}
	const back = doc.createElement('div');
	back.id = `${ID}-back`;
	const root = doc.createElement('div');
	root.id = ID;
	applyTheme(doc, effectiveLook(s.theme), root, 'insights');
	back.appendChild(root);
	// game names for the "Added by hand" form: filled the first time the field is used
	const games = doc.createElement('datalist');
	games.id = `${ID}-games`;
	back.appendChild(games);
	// one timer; a smaller redraw never replaces a bigger one that is waiting
	let pending: any;
	let want = { table: false, rest: false };
	const mine = state;
	// the main window was closed (to tray) with Insights open: root stays "connected" to the dead document
	const deadWindow = () => {
		try {
			return !doc.defaultView || doc.defaultView.closed || mainPopup()?.m_popup?.document !== doc;
		} catch {
			return true;
		}
	};
	// while a mouse button is held in the window nothing is redrawn (for 3 s at most): leaving a price field saves it, and
	// a redraw between press and release would swap the button under the mouse, so its click would be lost
	let heldSince = 0;
	const letUp = () => void (heldSince = 0);
	back.addEventListener('mousedown', () => void (heldSince = Date.now()), true);
	const ends = ['mouseup', 'dragend', 'blur'];
	const view = doc.defaultView;
	const onEnd = (e: Event) => (e.type !== 'blur' || e.target === view) && letUp();
	ends.forEach((n) => view?.addEventListener(n, onEnd, true));
	cleanupFns.push(() => ends.forEach((n) => view?.removeEventListener(n, onEnd, true)));
	const draw = (table: boolean, rest: boolean, delay = 0) => {
		want = { table: want.table || table, rest: want.rest || rest };
		clearTimeout(pending);
		pending = setTimeout(() => {
			if (Date.now() - heldSince < 3000 && root.isConnected) return draw(false, false, 40);
			const w = want;
			want = { table: false, rest: false };
			if (!root.isConnected) return;
			if (deadWindow()) {
				if (state === mine) close(); // drops the subscriptions, the key listener and the cached numbers
				return;
			}
			const job = w.table && w.rest ? render(root) : w.rest ? render(root, true) : renderTable(root);
			job.catch((e) => errorPanel(root, e));
		}, delay);
	};
	const redraw = (delay = 0) => draw(true, true, delay);
	const redrawTable = (delay = 0) => draw(true, false, delay);
	const redrawLive = (delay = 0) => draw(false, true, delay);

	// close handlers first, so the window can always be closed
	back.addEventListener('mousedown', (e) => {
		if (e.target === back) close();
	});
	const onKey = (e: KeyboardEvent) => {
		if (e.key !== 'Escape' || !state) return;
		const t = e.target as HTMLInputElement;
		e.stopPropagation();
		e.preventDefault();
		if (t?.hasAttribute?.('data-edit')) {
			state.editing = undefined;
			return redrawTable();
		}
		if (t?.hasAttribute?.('data-q') && t.value) {
			state.q = '';
			state.shown = PAGE;
			return redrawTable();
		}
		close();
	};
	doc.addEventListener('keydown', onKey, true);
	cleanupFns.push(() => doc.removeEventListener('keydown', onKey, true));
	cleanupFns.push(trapTab(back));
	doc.body.appendChild(back);
	try {
		await render(root);
	} catch (e) {
		errorPanel(root, e);
	}
	if (addFor) {
		const panel = root.querySelector('[data-hand-panel]') as HTMLElement | null;
		panel?.scrollIntoView({ block: 'center' });
		(root.querySelector('[data-hf="amount"]') as HTMLInputElement | null)?.focus();
	}
	let delTimer: any;
	const exportMsg = (text: string, bad = false, paths?: string[]) => {
		if (!state) return;
		state.exp = { text, bad, paths };
		redrawLive();
	};
	let saving = false;
	const saveForm = async () => {
		if (!state || saving) return; // a second click / Enter while saving must not add it twice
		const f = state.hf;
		const s2 = await getSettings();
		// the game picked (card link, Edit, or a name from the list); typing changes it (see 'input')
		const appid = f.appid ?? resolveGame(f.game, picker(s2));
		const sec = parseAmount(f.amount);
		const bad = (msg: string) => {
			f.msg = msg;
			f.bad = true;
			redrawLive();
		};
		if (handReadOnly()) return bad('This list was saved by a newer version of Playtime Insights, so it can’t be changed here.');
		if (!appid) return bad(f.game.trim() ? 'Pick a game from the list, or type # and its app id (like #440).' : 'Choose a game first.');
		if (sec === undefined) return bad('Type the time like 2h 30m, 90m, 1.5 or 2:30 (start with - to take time away).');
		if (f.date && !validDay(f.date)) return bad('That date isn’t valid.');
		const entry = { appid, sec, date: f.date || undefined, note: f.note.trim() || undefined };
		saving = true;
		let ok = false;
		let id = f.edit;
		try {
			if (id) ok = await updateHand(id, entry);
			else ({ ok, id } = await addHand(entry));
		} finally {
			saving = false;
		}
		if (!state) return;
		if (ok) {
			state.hf = emptyForm();
			state.hf.msg = `${f.edit ? 'Saved' : 'Added'}: ${sec < 0 ? '−' : '+'}${dur(Math.abs(sec))} for ${gameName(appid)}.`;
		} else {
			// keep the form; the entry (if added) is now edited, so Save again only retries the save
			if (id) f.edit = id;
			f.appid = appid;
			f.msg = id ? 'Couldn’t save to your playtime folder (it’s shown until Steam closes). Press Save to try again.' : 'Couldn’t add this entry.';
			f.bad = true;
		}
		redraw();
	};

	root.addEventListener('click', async (e) => {
		const t = e.target as HTMLElement;
		if (t.closest('[data-close]')) return close();
		if (!state) return;
		const rb = t.closest('[data-range]') as HTMLElement | null;
		if (rb) {
			state.range = rb.dataset.range as Range;
			state.offset = 0;
			state.shown = PAGE;
			return redraw();
		}
		const st = t.closest('[data-step]') as HTMLElement | null;
		if (st && !st.hasAttribute('disabled')) {
			state.offset = Math.max(0, state.offset + Number(st.dataset.step));
			return redraw();
		}
		const so = t.closest('[data-sort]') as HTMLElement | null;
		if (so) {
			const k = so.dataset.sort as SortKey;
			if (state.sort === k) state.desc = !state.desc;
			else {
				state.sort = k;
				state.desc = k !== 'name' && k !== 'cph';
			}
			return redrawTable();
		}
		if (t.closest('[data-more]')) {
			state.shown += PAGE;
			return redrawTable();
		}
		const pr = t.closest('[data-price]') as HTMLElement | null;
		if (pr) {
			state.editing = Number(pr.dataset.price);
			return redrawTable();
		}
		if (t.closest('[data-edit]')) return;
		// ---- added by hand ----
		if (t.closest('[data-hsave]')) return saveForm();
		if (t.closest('[data-hcancel]')) {
			state.hf = emptyForm();
			return redrawLive();
		}
		if (t.closest('[data-hall]')) {
			state.handAll = !state.handAll;
			return redrawLive();
		}
		const he = t.closest('[data-hedit]') as HTMLElement | null;
		if (he) {
			const e = handItems().find((x) => x.id === he.dataset.hedit);
			if (e) state.hf = { game: pickLabel(e.appid, await getSettings()), appid: e.appid, amount: amountText(e.sec), date: e.date ?? '', note: e.note ?? '', edit: e.id, msg: 'Change the entry, then Save.' };
			redrawLive();
			setTimeout(() => (root.querySelector('[data-hf="amount"]') as HTMLInputElement | null)?.focus(), 0);
			return;
		}
		const hd = t.closest('[data-hdel]') as HTMLElement | null;
		if (hd) {
			const id = hd.dataset.hdel!;
			clearTimeout(delTimer);
			if (state.del !== id) {
				state.del = id;
				delTimer = setTimeout(() => {
					if (state?.del === id) {
						state.del = undefined;
						redrawLive();
					}
				}, 4000);
				return redrawLive();
			}
			state.del = undefined;
			if (state.hf.edit === id) state.hf = emptyForm();
			if (!(await removeHand(id)) && state) {
				state.hf.msg = handReadOnly() ? 'This list was saved by a newer version of Playtime Insights, so it can’t be changed here.' : 'Couldn’t save to your playtime folder. Try again in a moment.';
				state.hf.bad = true;
			}
			return redraw();
		}
		// ---- export ----
		const ex = t.closest('[data-exp]') as HTMLElement | null;
		if (ex) {
			exportMsg('Saving…');
			const paths = await saveExport(ex.dataset.exp as 'csv' | 'json').catch(() => [] as string[]);
			return paths.length ? exportMsg(`Saved ${paths.length === 1 ? 'to' : `${paths.length} files to`}:`, false, paths) : exportMsg('Couldn’t save the export. Check that the playtime folder in your Steam folder isn’t read-only.', true);
		}
		const cp = t.closest('[data-copy]') as HTMLElement | null;
		if (cp) {
			const kind = cp.dataset.copy as 'csv' | 'json';
			const ok = await copyText(doc, await exportText(kind)).catch(() => false);
			return exportMsg(ok ? (kind === 'csv' ? 'Per-game totals copied as CSV. Paste into a spreadsheet.' : 'All data copied as JSON.') : 'Couldn’t copy to the clipboard. Use Save instead.', !ok);
		}
		if (t.closest('[data-recap]')) {
			const ok = lastRecap ? await copyText(doc, lastRecap).catch(() => false) : false;
			if (!state) return;
			if (!ok) return exportMsg('Couldn’t copy to the clipboard. Use Save instead.', true);
			state.copied = true;
			redrawLive();
			setTimeout(() => {
				if (state !== mine) return;
				state!.copied = false;
				redrawLive();
			}, 2000);
			return;
		}
		if (t.closest('[data-folder]')) {
			const p = state.exp?.paths?.[0];
			if (p && !openFolder(p)) exportMsg('Couldn’t open the folder from Steam. The path is shown below.', true, state.exp?.paths);
			return;
		}
		if (t.closest('[data-copypath]')) {
			const p = state.exp?.paths?.[0];
			if (p) {
				const ok = await copyText(doc, p.replace(/[\\/][^\\/]*$/, '')).catch(() => false);
				exportMsg(ok ? 'Folder path copied.' : 'Couldn’t copy to the clipboard.', !ok, state.exp?.paths);
			}
			return;
		}
		const g = t.closest('[data-app]') as HTMLElement | null;
		if (g) return goToGame(Number(g.dataset.app));
	});
	root.addEventListener('input', (e) => {
		const t = e.target as HTMLInputElement;
		if (t.hasAttribute('data-q') && state) {
			state.q = t.value;
			state.shown = PAGE;
			redrawTable(150);
		}
		const hf = t.getAttribute('data-hf') as keyof ViewState['hf'] | null;
		if (hf && state && (hf === 'game' || hf === 'amount' || hf === 'date' || hf === 'note')) state.hf[hf] = t.value;
		// a name from the list (or #appid) picks that game; anything else picks none until it matches
		if (hf === 'game' && state) state.hf.appid = undefined;
		if (hf === 'game' && state) getSettings().then((s2) => state && state.hf.game === t.value && (state.hf.appid = resolveGame(t.value, picker(s2))));
	});
	root.addEventListener('focusin', (e) => {
		const t = e.target as HTMLElement;
		// the game list is built once, the first time it's needed
		if (t.getAttribute?.('data-hf') === 'game' && !games.childElementCount)
			getSettings().then((s2) => {
				if (games.childElementCount) return;
				const frag = doc.createDocumentFragment();
				// same labels the form understands: shared names carry "(#appid)"
				picker(s2).list.forEach((n) => {
					const o = doc.createElement('option');
					o.value = n;
					frag.appendChild(o);
				});
				games.appendChild(frag);
			});
	});
	let committing = false;
	const commit = async (input: HTMLInputElement) => {
		if (committing || !state) return;
		committing = true;
		try {
			const appid = Number(input.dataset.edit);
			const raw = input.value.trim();
			const was = input.dataset.was ?? '';
			state.editing = undefined;
			const s2 = await getSettings();
			if (raw === '') await setPaid(appid, undefined, '');
			else {
				const cur = await currencyFor(appid, s2);
				const v = parsePrice(raw, cur);
				if (v !== undefined && String(v) !== was) await setPaid(appid, v, cur);
			}
		} finally {
			committing = false;
		}
		redraw();
	};
	root.addEventListener('keydown', (e) => {
		const t = e.target as HTMLInputElement;
		if (t.hasAttribute?.('data-edit') && e.key === 'Enter') commit(t);
		if (t.hasAttribute?.('data-hf') && e.key === 'Enter') saveForm();
	});
	root.addEventListener(
		'blur',
		(e) => {
			const t = e.target as HTMLInputElement;
			if (t.hasAttribute?.('data-edit') && state?.editing === Number(t.dataset.edit)) commit(t);
		},
		true,
	);
	// live: refresh once a minute while a game runs, and when prices or settings change (not while typing)
	const busy = () => state?.editing !== undefined || (doc.activeElement as HTMLElement | null)?.hasAttribute?.('data-q') || (doc.activeElement as HTMLElement | null)?.hasAttribute?.('data-hf');
	// a dead window is closed here too: busy() can stay true there (a cell left in edit) and block draw()
	const gone = () => {
		if (!deadWindow()) return false;
		if (state === mine) close();
		return true;
	};
	cleanupFns.push(onHistory(() => !gone() && !busy() && redrawLive(300)));
	cleanupFns.push(onHand(() => redraw(300)));
	cleanupFns.push(onPrices(() => !gone() && !busy() && redraw(300)));
	cleanupFns.push(
		onSettings((n) => {
			if (gone()) return;
			applyTheme(doc, effectiveLook(n.theme), root, 'insights');
			if (!busy()) redraw(300);
		}),
	);
	// bring the main window forward if this was opened from another window
	try {
		popup.m_popup.focus();
	} catch {}
	// prices for games that don't have one yet, and a purchase-history read that finished (cheap, cached)
	applyPurchases().catch(() => {});
	refreshPrices(false).catch(() => {});
	return true;
}
