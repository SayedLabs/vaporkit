import { normalizeLook, Theme, themeCss } from '../shared/theme';
import { currentPrice, loadPrice } from '../../price/frontend/store';
import { DEFAULT_THEME as SUITE_DEFAULT } from '../../price/shared/theme';

/** Theme variables for Library Cleaner only, so other panels in the same window are never affected. */
export const scopedCss = (t: Theme) =>
	themeCss({ ...t, same: true }).replace(':where(.sph-ui)', ':where(.sph-ui[data-sph-win="cleaner"])') +
	PANEL_CSS;

/** The suite's look (Vaporkit → Colours & look) as it is right now; Steam's own colours when nothing was chosen yet
 *  or it can't be read, so "Use the suite colours" works on a fresh install too. */
export async function loadSharedTheme(win: 'stats' | 'toast' = 'stats'): Promise<Theme> {
	let raw: any;
	try {
		raw = currentPrice()?.theme ?? (await loadPrice()).theme;
	} catch {}
	if (!raw || typeof raw !== 'object' || !raw.all) raw = SUITE_DEFAULT;
	// "same look for every window" off: the panel uses the account stats page look (a full page, like this panel),
	// the low-space notice uses the pop-up notice look
	const look = normalizeLook(raw.same === false && raw.win?.[win] ? raw.win[win] : raw.all);
	return { same: true, all: look, win: { cleaner: look } };
}

const PANEL_CSS = `
.slc{font-family:"Motiva Sans",Arial,sans-serif;color:var(--sph-text);font-size:13px}
.slc-tiles,.slc-tile,.slc-box,.slc-row,.slc-head,.slc-filters,.slc-keep{box-sizing:border-box}
.slc{container-type:inline-size}
.slc-check,.slc-btn,.slc-more,.slc-link{box-sizing:border-box;font:inherit;border:0;cursor:pointer;color:inherit;background:none;margin:0}
.slc-check:disabled,.slc-btn:disabled{opacity:.45;cursor:default}
.slc-link{padding:0;text-align:start;color:var(--sph-strong);font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.slc-link:hover,.slc-link:focus-visible{text-decoration:underline}
.slc button:focus-visible{outline:2px solid var(--sph-accent);outline-offset:1px}
.slc-tiles{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.slc-tile{background:var(--sph-panel);border:var(--sph-border);border-radius:var(--sph-radius);padding:10px 8px;text-align:center;min-width:0}
.slc-k{font-size:11px;letter-spacing:.6px;text-transform:uppercase;color:var(--sph-muted)}
.slc-v{font-size:20px;color:var(--sph-strong);margin:3px 0 1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.slc-n{font-size:12px;color:var(--sph-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.slc-box{background:var(--sph-panel);border:var(--sph-border);border-radius:var(--sph-radius);margin-top:10px;overflow:hidden}
.slc-drive{padding:9px 12px;border-bottom:1px solid var(--sph-line)}
.slc-drive:last-child{border-bottom:0}
.slc-drive-top{display:flex;justify-content:space-between;gap:10px;font-size:12px;margin-bottom:6px}
.slc-drive-top span{color:var(--sph-muted);white-space:nowrap}
.slc-drive-top .slc-lowtxt,.slc-bad{color:var(--sph-bad)}
.slc-tile,.slc-box{box-shadow:inset 0 0 0 1px var(--sph-line)}
.slc-meter{display:flex;height:8px;border-radius:4px;background:var(--sph-fill);overflow:hidden}
.slc-meter i{display:block;height:100%}
.slc-meter .g{background:var(--sph-accent)}
.slc-meter .s{background:var(--sph-accent);opacity:.4}
.slc-meter .o{background:var(--sph-faint)}
.slc-meter.low .g{background:var(--sph-bad)}
.slc-filters{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px 10px;margin-top:10px}
.slc-filters label{display:block;font-size:11px;letter-spacing:.6px;text-transform:uppercase;color:var(--sph-muted);margin:0 0 4px}
.slc-head{display:grid;grid-template-columns:22px minmax(0,1fr) 158px;gap:10px;align-items:center;padding:8px 12px;border-bottom:1px solid var(--sph-line);font-size:12px;color:var(--sph-muted)}
.slc-head b{color:var(--sph-strong);font-weight:500}
.slc-row{display:grid;grid-template-columns:22px minmax(0,1fr) 74px 158px;gap:10px;align-items:center;padding:8px 12px;border-bottom:1px solid var(--sph-line);cursor:pointer}
.slc-row:last-child{border-bottom:0}
.slc-row:hover{background:var(--sph-fill)}
.slc-row.sel{background:var(--sph-accent-soft)}
.slc-check{width:18px;height:18px;border-radius:var(--sph-radius-sm);border:1px solid var(--sph-muted);display:inline-flex;align-items:center;justify-content:center;font-size:12px;line-height:1;color:transparent;cursor:pointer;background:transparent;padding:0}
.slc-check.on{background:var(--sph-accent);border-color:var(--sph-accent);color:var(--sph-accent-ink)}
.slc-check.part{background:var(--sph-accent-soft);border-color:var(--sph-accent);color:var(--sph-accent)}
.slc-name{min-width:0;display:flex;flex-direction:column;gap:2px}
.slc-name{align-items:flex-start}
.slc-name > span:not(.slc-link){font-size:12px;color:var(--sph-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.slc-size{text-align:end;color:var(--sph-strong);font-variant-numeric:tabular-nums;white-space:nowrap}
.slc-btns{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;cursor:default}
.slc-btn{background:var(--sph-fill);border-radius:var(--sph-radius-sm);padding:5px 0;width:100%;font-size:12px;text-align:center;color:var(--sph-text);transition:background .12s}
.slc-btn:hover{background:var(--sph-hover);color:var(--sph-strong)}
.slc-danger:hover{background:var(--sph-bad);color:#1b0b0b}
.slc-more{display:block;width:100%;padding:9px 0;color:var(--sph-accent);font-size:12px;border-top:1px solid var(--sph-line)}
.slc-more:hover{background:var(--sph-fill)}
.slc-row.going{cursor:default}
.slc-row.going .slc-name,.slc-row.going .slc-size{opacity:.55}
.slc-going{display:flex;align-items:center;justify-content:center;gap:8px;font-size:12px;color:var(--sph-accent);white-space:nowrap}
.slc-going i,.slc-result.busy i{width:12px;height:12px;flex:none;border-radius:50%;border:2px solid var(--sph-accent-soft);border-top-color:var(--sph-accent);animation:slc-spin .8s linear infinite}
@keyframes slc-spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.slc-going i,.slc-result.busy i{animation-duration:4s}}
.slc-foot{position:sticky;bottom:-26px;z-index:3;display:grid;gap:8px;margin:0 0 -26px;padding:14px 0 26px;background:linear-gradient(to top,var(--sph-bg) 60%,transparent)}
.slc-ask,.slc-result{box-sizing:border-box;display:grid;gap:10px;align-items:center;padding:10px 12px;border-radius:var(--sph-radius);background:var(--sph-bg);box-shadow:inset 0 0 0 1px var(--sph-line),0 8px 24px rgba(0,0,0,.45);color:var(--sph-text)}
.slc-ask{grid-template-columns:minmax(0,1fr) 150px 150px}
.slc-ask>div{display:grid;gap:2px;min-width:0}
.slc-ask b{color:var(--sph-strong);font-weight:500;overflow-wrap:anywhere}
.slc-ask span{font-size:12px;color:var(--sph-muted);max-height:4.4em;overflow:auto}
.slc-ask .vk-btn{width:100%}
.slc-yes.slc-yes{background:var(--sph-bad);color:#1b0b0b;font-weight:600;box-shadow:none}
.slc-yes.slc-yes:hover{background:var(--sph-bad);filter:brightness(1.1)}
.slc-result{grid-template-columns:18px minmax(0,1fr) auto;color:var(--sph-strong)}
.slc-result>span{overflow-wrap:anywhere}
.slc-result>span:first-child{grid-column:1 / 3}
.slc-result svg{width:18px;height:18px;fill:none;stroke:var(--sph-good);stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.slc-result.ok{box-shadow:inset 0 0 0 1px var(--sph-good),0 8px 24px rgba(0,0,0,.45)}
.slc-result.bad{box-shadow:inset 0 0 0 1px var(--sph-bad),0 8px 24px rgba(0,0,0,.45)}
.slc-result.bad svg{stroke:var(--sph-bad)}
.slc-empty{padding:22px 12px;text-align:center;color:var(--sph-muted);line-height:1.5}
.slc-note{font-size:12px;color:var(--sph-muted);margin-top:10px;line-height:1.5;text-align:center}
.slc-wide{width:auto;padding:5px 18px}
.slc-keep{display:grid;grid-template-columns:minmax(0,1fr) 100px;gap:10px;align-items:center;padding:7px 12px;border-bottom:1px solid var(--sph-line)}
.slc-keep:last-child{border-bottom:0}
.slc-keep span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
/* narrow panel: buttons go under the name, so names stay readable */
@container (max-width:680px){.slc-filters{grid-template-columns:repeat(2,minmax(0,1fr))}}
@container (max-width:470px){
.slc-row{grid-template-columns:22px minmax(0,1fr) 74px}
.slc-btns,.slc-going{grid-column:2 / 4}
.slc-ask{grid-template-columns:repeat(2,minmax(0,1fr))}.slc-ask>div{grid-column:1 / -1}
.slc-head{grid-template-columns:22px minmax(0,1fr) 74px}
.slc-tiles .slc-v{font-size:17px}
}
`;
