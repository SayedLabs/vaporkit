// The Vaporkit settings window: a full-size window over the main Steam window, with a sidebar
// (one entry per feature) and each feature's own settings on the right. Loaded only when opened.
import { Component, ReactNode, useEffect, useRef, useState } from 'react';
import { Engine, FEATS, Feat, FeatKey, GROUPS, iconSvg } from './registry';
import {
	besides, blockedByOld, blockerName, bootOldInfo, flushAll, isOldUnknown, isOn, isReadOnly, settingsWereDamaged, loadEngine, needsRestart, oldInfo, onChange, refreshOld, saveHasFailed, setFeature,
	isPaused, pausedFeats, resume, setHeader, setLang, setMany, setMillButtons, setUpdates, startError, suiteSettings, welcomed,
} from './state';
import { loadPrice, priceLoaded, usePrice } from '../../features/price/frontend/store';
import { applyTheme } from '../../features/price/shared/theme';
import { letGo } from './focus';
import { onPulse, onWebPage } from './pulse';
import { LANGS, tr } from './i18n';
import { liftMenus } from './menulayer';
import { ARM_MS, restartSteam, runningGame } from './restart';
import { Counted, DialogButton, Field, Section, Toggle, UI_CSS, SLIP } from './ui';
import { checkUpdate, installUpdate, onUpdate, openReleasePage, UpdateError, updateState } from './update';
import { VERSION } from './version';
import { WEIGHT_TIP, weightText } from './weight';

export type PageId = 'home' | FeatKey | 'general' | 'look' | 'data';

const W = window as any;
const ID = 'sls';

function mainPopup(): any {
	try {
		return W.g_PopupManager?.GetExistingPopup?.('SP Desktop_uid0');
	} catch {
		return undefined;
	}
}

const CSS = `
#${ID}-back{position:fixed;inset:0;z-index:9000;-webkit-app-region:no-drag;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;font-family:"Motiva Sans",Arial,sans-serif;animation:${ID}-fade .14s ease-out}
@keyframes ${ID}-fade{from{opacity:0}to{opacity:1}}
#${ID}-win{--b:var(--sph-line,rgba(255,255,255,.09));--r:var(--sph-radius,8px);width:min(1180px,calc(100vw - 40px));height:min(820px,calc(100vh - 40px));display:grid;grid-template-columns:252px minmax(0,1fr);
 background:var(--sph-page,#0f1620);color:var(--sph-text,#c6d4df);border:1px solid var(--b);border-radius:max(var(--r),6px);box-shadow:0 24px 70px rgba(0,0,0,.65);overflow:hidden;font-size:13px;line-height:1.45}
#${ID}-win:focus{outline:none}
#${ID}-win *{box-sizing:border-box}
#${ID}-side{display:flex;flex-direction:column;min-height:0;background:rgba(0,0,0,.22);border-inline-end:1px solid var(--b)}
#${ID}-brand{display:flex;align-items:center;gap:10px;padding:18px 18px 14px}
#${ID}-brand .logo{width:34px;height:34px;border-radius:9px;display:flex;align-items:center;justify-content:center;background:var(--sph-accent,#67c1f5);color:var(--sph-accent-ink,#0b141b);font-weight:700;font-size:14px;letter-spacing:.5px}
#${ID}-brand b{display:block;color:var(--sph-strong,#fff);font-size:15px;font-weight:600}
#${ID}-brand span{color:var(--sph-muted,#8f98a0);font-size:11.5px}
#${ID}-find{padding:0 14px 8px}
#${ID}-none{padding:14px 10px;color:var(--sph-muted,#8f98a0)}
#${ID}-nav{flex:1;overflow:auto;padding:4px 10px 12px;scroll-padding:40px 0}
#${ID}-nav h4{margin:14px 10px 6px;font-size:10.5px;font-weight:600;letter-spacing:1.4px;text-transform:uppercase;color:var(--sph-muted,#8f98a0)}
#${ID}-nav button{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:10px;width:100%;height:32px;padding:0 10px;border-radius:var(--sph-radius-sm,6px);color:var(--sph-text,#c6d4df);cursor:pointer;font-size:13px}
#${ID}-nav button:focus-visible,.${ID}-btn:focus-visible,.${ID}-card:focus-visible,#${ID}-x:focus-visible{outline:2px solid var(--sph-accent,#1a9fff);outline-offset:-2px}
#${ID}-nav button:hover{background:var(--sph-hover,rgba(255,255,255,.08))}
#${ID}-nav button[aria-current=page]{background:var(--sph-accent-soft,rgba(103,193,245,.14));color:var(--sph-strong,#fff)}
#${ID}-nav button[aria-current=page] svg{color:var(--sph-accent,#67c1f5)}
#${ID}-nav button .nm{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#${ID}-nav .dot{width:7px;height:7px;border-radius:50%;background:var(--sph-faint,#55606b);flex:none}
#${ID}-nav .dot.on{background:var(--sph-good,#6dd36d)}
#${ID}-nav .dot.wait{background:var(--sph-mid,#f5c542)}
#${ID}-foot{display:grid;gap:8px;text-align:center;padding:12px 14px;border-top:1px solid var(--b);color:var(--sph-muted,#8f98a0);font-size:11.5px}
#${ID}-main{display:flex;flex-direction:column;min-width:0;min-height:0}
#${ID}-head{display:flex;align-items:center;gap:14px;padding:18px 22px;border-bottom:1px solid var(--b)}
#${ID}-head .ic{width:42px;height:42px;flex:none;border-radius:10px;display:flex;align-items:center;justify-content:center;background:var(--sph-accent-soft,rgba(103,193,245,.14));color:var(--sph-accent,#67c1f5)}
#${ID}-head .tx{flex:1;min-width:0}
#${ID}-head h2{margin:0;color:var(--sph-strong,#fff);font-size:19px;font-weight:600}
#${ID}-head p{margin:2px 0 0;color:var(--sph-muted,#8f98a0)}
#${ID}-x{all:unset;width:34px;height:34px;border-radius:8px;display:flex;align-items:center;justify-content:center;cursor:pointer;color:var(--sph-muted,#8f98a0);font-size:20px;flex:none}
#${ID}-x:hover{background:var(--sph-hover,rgba(255,255,255,.08));color:var(--sph-strong,#fff)}
#${ID}-body{flex:1;overflow:auto;padding:18px 22px 26px;scrollbar-gutter:stable both-edges}
#${ID}-body .sls-inner{max-width:none}
.${ID}-note{display:flex;gap:10px;align-items:center;padding:10px 14px;margin:0 0 14px;border-radius:var(--sph-radius-sm,6px);background:var(--sph-fill,rgba(255,255,255,.06));border:1px solid var(--b)}
.${ID}-note.warn{border-color:color-mix(in srgb,var(--sph-mid,#f5c542) 45%,transparent)}
.${ID}-note .t{flex:1}
.${ID}-note b{color:var(--sph-strong,#fff)}
.${ID}-btn{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;min-height:32px;padding:4px 14px;border-radius:max(var(--sph-radius-sm,4px),3px);cursor:pointer;background:var(--sph-fill,rgba(255,255,255,.08));box-shadow:inset 0 0 0 1px var(--b);color:var(--sph-strong,#fff);font-size:13px;line-height:1.3;white-space:nowrap}
.${ID}-btn:hover{background:var(--sph-hover,rgba(255,255,255,.14))}
.${ID}-btn.pri{background:var(--sph-accent,#67c1f5);color:var(--sph-accent-ink,#0b141b);box-shadow:none}
.${ID}-btn.pri:hover{filter:brightness(1.08)}
.${ID}-sum{display:flex;align-items:center;gap:8px 18px;flex-wrap:wrap;margin-bottom:6px;color:var(--sph-muted,#8f98a0)}
.${ID}-sum b{color:var(--sph-strong,#fff);font-weight:600}
.${ID}-sum .sp{flex:1}
.${ID}-grp{display:flex;align-items:center;gap:10px;margin:20px 0 10px}
.${ID}-grp h3{margin:0;flex:1;font-size:12px;font-weight:600;letter-spacing:1.3px;text-transform:uppercase;color:var(--sph-muted,#8f98a0)}
.${ID}-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
@media (max-width:1100px){.${ID}-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:860px){#${ID}-win{width:calc(100vw - 16px);height:calc(100vh - 16px);grid-template-columns:196px minmax(0,1fr)}#${ID}-nav button{height:auto;min-height:32px;gap:8px;padding:3px 8px}#${ID}-nav button .nm{white-space:normal;line-height:1.25}#${ID}-head{padding:12px 14px}#${ID}-body{padding:14px 14px 20px}.${ID}-grid{grid-template-columns:minmax(0,1fr)}}
.${ID}-card{display:flex;flex-direction:column;gap:8px;min-height:104px;padding:14px;border-radius:var(--r);background:var(--sph-panel,rgba(255,255,255,.04));border:1px solid var(--b);cursor:pointer;transition:border-color .15s,background .15s}
.${ID}-card:hover{border-color:color-mix(in srgb,var(--sph-accent,#67c1f5) 45%,transparent)}
.${ID}-card .top{display:flex;align-items:center;gap:10px}
.${ID}-card .ci{width:32px;height:32px;border-radius:8px;flex:none;display:flex;align-items:center;justify-content:center;background:var(--sph-accent-soft,rgba(103,193,245,.14));color:var(--sph-accent,#67c1f5)}
.${ID}-card.off .ci{background:var(--sph-fill,rgba(255,255,255,.06));color:var(--sph-muted,#8f98a0)}
.${ID}-card .nm{flex:1;min-width:0;color:var(--sph-strong,#fff);font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.${ID}-card p{margin:0;flex:1;color:var(--sph-muted,#8f98a0);font-size:12.5px;display:-webkit-box;-webkit-line-clamp:5;-webkit-box-orient:vertical;overflow:hidden}
.${ID}-card.off .nm{color:var(--sph-text,#c6d4df)}
.${ID}-chip{align-self:flex-start;font-size:11px;padding:1px 8px;border-radius:999px;background:var(--sph-fill,rgba(255,255,255,.06));color:var(--sph-muted,#8f98a0)}
.${ID}-meta{display:flex;flex-wrap:wrap;gap:6px}
#${ID}-head .${ID}-chip{display:inline-block;margin-top:6px}
.${ID}-chip.on{background:color-mix(in srgb,var(--sph-good,#6dd36d) 16%,transparent);color:var(--sph-good,#6dd36d)}
.${ID}-chip.wait{background:color-mix(in srgb,var(--sph-mid,#f5c542) 16%,transparent);color:var(--sph-mid,#f5c542)}
.${ID}-tbl{width:100%;font-size:13px;color:inherit;border-collapse:collapse;margin:6px 0 18px}
.${ID}-tbl th,.${ID}-tbl td{text-align:start;padding:8px 10px;border-bottom:1px solid var(--b)}
.${ID}-tbl td:nth-child(2),.${ID}-tbl td:nth-child(3){white-space:nowrap}
.${ID}-tbl th{color:var(--sph-muted,#8f98a0);font-weight:500;font-size:12px}
.${ID}-off{opacity:.55}
.${ID}-h{margin:6px 0 8px;color:var(--sph-strong,#fff);font-size:14px;font-weight:600}
.${ID}-p{margin:0 0 12px;color:var(--sph-muted,#8f98a0)}
.${ID}-seg{display:inline-flex;gap:4px}
` + UI_CSS;

const Ico = ({ path, size = 18 }: { path: string; size?: number }) => <span style={{ display: 'inline-flex' }} dangerouslySetInnerHTML={{ __html: iconSvg(path, size) }} />;

const Switch = ({ on, ...p }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) => <Toggle value={on} {...p} />;

/** Re-render whenever the suite state or the Price History settings change. */
function useSuite() {
	const [, tick] = useState(0);
	useEffect(() => onChange(() => tick((n) => n + 1)), []);
	return usePrice();
}

/**
 * Is there anything of an older separate plugin on this PC (its data was picked up at first run, or its file is
 * still in Millennium's plugins folder, or it is on)? Only then the pages talk about old plugins at all.
 * (While the check itself has not worked yet, only what was found at first run counts.)
 */
function hadOld(): boolean {
	if (suiteSettings()?.migrated.length) return true;
	if (isOldUnknown()) return false;
	return Object.values(oldInfo()).some((o) => !!o && typeof o === 'object' && (o.file || o.on));
}

type Status = 'on' | 'off' | 'wait';
function status(f: Feat): Status {
	if (!isOn(f.key)) return 'off';
	return blockedByOld(f.key) || isPaused(f.key) ? 'wait' : 'on';
}
const STATUS_TEXT: Record<Status, string> = { on: 'On', off: 'Off', wait: 'Waiting' };

class Safe extends Component<{ children: ReactNode; name: string }, { error?: string }> {
	state: { error?: string } = {};
	static getDerivedStateFromError(e: unknown) {
		return { error: String((e as Error)?.message ?? e) };
	}
	componentDidCatch(e: unknown) {
		console.error('[Vaporkit] page error', this.props.name, e);
	}
	render() {
		if (this.state.error) return <div style={{ color: 'var(--sph-bad,#ff7b7b)', padding: 8 }}>{`${this.props.name} settings hit an error: ${this.state.error}`}</div>;
		return this.props.children;
	}
}

/** Loads a feature's settings page (and its code) only when you open it. */
function FeaturePage({ f }: { f: Feat }) {
	const [Page, setPage] = useState<any>();
	const [err, setErr] = useState('');
	useEffect(() => {
		let live = true;
		setPage(undefined);
		loadEngine(f.engine as Engine)
			.then((m: any) => {
				if (!live) return;
				if (f.engine === 'price') {
					const tab = f.key === 'prices' ? 'prices' : f.key === 'regions' ? 'regions' : f.key;
					setPage(() => () => <m.PriceSettings tab={tab} />);
				} else setPage(() => m.Page);
			})
			.catch((e: any) => live && setErr(String(e?.message ?? e)));
		return () => {
			live = false;
		};
	}, [f.key]);
	if (err) return <div style={{ color: 'var(--sph-bad,#ff7b7b)' }}>Could not load this page: {err}</div>;
	if (!Page) return <div style={{ opacity: 0.7 }}>Loading…</div>;
	return (
		<Safe name={f.name}>
			<Page />
		</Safe>
	);
}

function Notices({ f }: { f?: Feat }) {
	const old = oldInfo();
	const out: ReactNode[] = [];
	if (!f) out.push(<UpdateNote key="up" />);
	if (isReadOnly())
		out.push(
			<div key="ro" className={`${ID}-note warn`}>
				<span className="t">Vaporkit's settings file couldn't be read, so changes to on/off aren't saved right now. Restart Steam to try again.</span>
			</div>,
		);
	if (settingsWereDamaged())
		out.push(
			<div key="dm" className={`${ID}-note warn`}>
				<span className="t">Vaporkit's settings file was damaged, so the on/off choices started again. Your notes and other data are untouched.</span>
			</div>,
		);
	if (!priceLoaded() && (!f || f.engine === 'price'))
		out.push(
			<div key="pl" className={`${ID}-note warn`}>
				<span className="t">Your Price History settings couldn't be read just now, so changes to the store features aren't saved. Close this window and open it again in a moment.</span>
			</div>,
		);
	if (saveHasFailed() && !isReadOnly())
		out.push(
			<div key="sf" className={`${ID}-note warn`}>
				<span className="t">Couldn't save this change. It is lost when Steam restarts. Change a switch again in a moment to try once more.</span>
			</div>,
		);
	// the check itself failed at start: no old plugin is known to be on, so never name one
	const unknown = isOldUnknown();
	if (unknown && (!f || isOn(f.key)))
		out.push(
			<div key="unk" className={`${ID}-note warn`}>
				<span className="t">Couldn't check for older separate plugins yet, so features wait (nothing can run twice). The check is tried again every minute, and they start as soon as it works.</span>
			</div>,
		);
	if (!unknown && f && isOn(f.key) && blockedByOld(f.key))
		out.push(
			<div key="old" className={`${ID}-note warn`}>
				<span className="t">
					{['grids', 'disk', 'players', 'tweaks'].includes(f.key)
						? `${blockerName(f)} (the plugin this feature replaces) is still turned on in Millennium, so this feature waits to avoid showing everything twice. Turn it off in Millennium's Plugins list, then restart Steam.`
						: `${blockerName(f)} (the old separate plugin) is still turned on in Millennium, so this feature waits to avoid showing everything twice. Turn the old plugin off in Millennium's Plugins list, then restart Steam.`}
				</span>
			</div>,
		);
	if (f && f.key === 'ratings' && isOn(f.key) && besides('hltb-for-millennium'))
		out.push(
			<div key="hltb" className={`${ID}-note`}>
				<span className="t">The plugin HLTB for Steam is on too, so HowLongToBeat times show twice on a game's page. Nothing breaks. Turn one of the two off if you want them once.</span>
			</div>,
		);
	if (f && f.key === 'regions' && !isOn('prices'))
		out.push(
			<div key="reg" className={`${ID}-note`}>
				<span className="t">Region Price Compare is part of the Price History box. Turning it on also turns Price History on.</span>
			</div>,
		);
	if (f) {
		const e = startError(f.engine);
		if (e)
			out.push(
				<div key="err" className={`${ID}-note warn`}>
					<span className="t">This feature could not start: {e}</span>
				</div>,
			);
	}
	const paused = pausedFeats().filter((x) => !f || x.f.engine === f.engine);
	if (paused.length) {
		const atStart = paused[0].why === 'start';
		out.push(
			<div key="ps" className={`${ID}-note warn`}>
				<span className="t">
					{atStart
						? 'Steam stopped twice in a row while it was starting, so every feature is paused for now. If it happens again after you start them, turn them on one at a time to find the one that does it.'
						: `Steam stopped right after ${paused[0].f.name} was used, so this feature is paused for now. Another plugin or a theme can be the cause too.`}
				</span>
				<button className={`${ID}-btn`} onClick={() => resume(atStart ? undefined : paused[0].f.engine)}>
					{atStart ? 'Start them' : 'Start it'}
				</button>
			</div>,
		);
	}
	if (needsRestart())
		out.push(
			<div key="rs" className={`${ID}-note`}>
				<span className="t">A feature you turned off stops fully the next time Steam starts.</span>
				<RestartButton />
			</div>,
		);
	if (!unknown && !f && Object.values(old).some((o) => o.on))
		out.push(
			<div key="olds" className={`${ID}-note warn`}>
				<span className="t">Some older separate plugins are still turned on in Millennium. Their features here wait until you turn them off there. See Data &amp; backups.</span>
			</div>,
		);
	return <>{out}</>;
}

/** Asks once more in the button itself, then restarts Steam. */
function RestartButton({ wide }: { wide?: boolean }) {
	const [ask, setAsk] = useState(0);
	const timer = useRef<any>(undefined);
	useEffect(() => () => clearTimeout(timer.current), []);
	return (
		<button
			className={`${ID}-btn${ask ? ' pri' : ''}`}
			style={wide ? { width: '100%' } : undefined}
			onClick={() => {
				clearTimeout(timer.current);
				if (ask) {
					if (Date.now() - ask < SLIP) return void (timer.current = setTimeout(() => setAsk(0), ARM_MS));
					setAsk(0);
					return void restartSteam();
				}
				setAsk(Date.now());
				timer.current = setTimeout(() => setAsk(0), ARM_MS);
			}}
		>
			{!ask ? 'Restart Steam' : runningGame() ? 'A game is running. Restart?' : 'Restart now?'}
		</button>
	);
}

const UPDATE_ERRORS: Record<UpdateError, string> = {
	net: "GitHub couldn't be reached, or the connection is too slow. Try again later.",
	none: 'There is no newer version right now.',
	bad: "The download wasn't right, so nothing was changed. Try again later.",
	page: "This version can't be installed from here. Get it from its page.",
	late: 'No answer came, so it is not known if the update was installed. Restart Steam and look at the version here.',
	file: "Vaporkit's own file wasn't found, so it can't be updated from here. Get the new version from its page.",
	write: "The plugin file couldn't be replaced. Try again, or get the new version from its page.",
};

function useUpdate() {
	const [, tick] = useState(0);
	useEffect(() => onUpdate(() => tick((n) => n + 1)), []);
	return updateState();
}

/** The one button that fits: check, update, or restart. */
function UpdateButtons() {
	const u = useUpdate();
	if (u.ready) return <RestartButton />;
	return (
		<span className={`${ID}-seg`}>
			{u.latest && <DialogButton onClick={openReleasePage}>What's new</DialogButton>}
			{u.latest ? (
				<DialogButton primary disabled={!!u.busy} onClick={() => void installUpdate()}>
					{u.busy === 'install' ? 'Updating…' : 'Update'}
				</DialogButton>
			) : (
				<DialogButton disabled={!!u.busy} onClick={() => void checkUpdate(true)}>
					{u.busy ? 'Checking…' : 'Check now'}
				</DialogButton>
			)}
		</span>
	);
}

function updateText(u: ReturnType<typeof updateState>): string {
	if (u.ready) return `Vaporkit ${u.ready} is installed. Restart Steam to use it.`;
	if (u.error) return UPDATE_ERRORS[u.error] ?? UPDATE_ERRORS.write;
	if (u.latest) return `Vaporkit ${u.latest} is out. You have ${VERSION}.`;
	return u.known ? `You have ${VERSION}, the newest version.` : `You have ${VERSION}.`;
}

/** On the Overview page, only while there is something to update. */
function UpdateNote() {
	const u = useUpdate();
	if (!u.latest && !u.ready) return null;
	return (
		<div className={`${ID}-note`} role="status">
			<span className="t">{updateText(u)}</span>
			<UpdateButtons />
		</div>
	);
}

function UpdateRow() {
	return (
		<Field label="Version" description={updateText(useUpdate())} childrenLayout="inline">
			<UpdateButtons />
		</Field>
	);
}

const LangPick = () => (
	<span className={`${ID}-seg`} role="group" aria-label="Language">
		{LANGS.map((l) => (
			<button key={l.id} data-no-i18n lang={l.id} className={`${ID}-btn${(suiteSettings()?.lang ?? 'en') === l.id ? ' pri' : ''}`} aria-pressed={(suiteSettings()?.lang ?? 'en') === l.id} onClick={() => setLang(l.id)}>
				{l.name}
			</button>
		))}
	</span>
);

/** Vaporkit's own settings: language, the buttons at the top of Steam, restart. */
function GeneralPage() {
	const s = suiteSettings();
	const header = s?.header !== false;
	return (
		<div>
			<Field label="Language" description="The language of Vaporkit's own text. Steam's text follows Steam's own setting." childrenLayout="inline">
				<LangPick />
			</Field>
			<Section title="Top of the Steam window" />
			<Field label="Vaporkit button" description="Opens this window. It sits next to your profile picture." childrenLayout="inline">
				<Toggle value={header} label="Vaporkit button" onChange={(v) => setHeader(v)} />
			</Field>
			<Field label="Millennium buttons" description="Millennium's settings, and its plugins & themes." childrenLayout="inline">
				<Toggle value={header && !!s?.millButtons} disabled={!header} label="Millennium buttons" onChange={(v) => setMillButtons(v)} />
			</Field>
			<Section title="Updates" />
			<UpdateRow />
			<Field label="Tell me about new versions" description="Asks GitHub once a day. Nothing is installed until you press Update." childrenLayout="inline">
				<Toggle value={s?.updates !== false} label="Tell me about new versions" onChange={(v) => setUpdates(v)} />
			</Field>
			<Section title="Steam" />
			<Field label="Restart Steam" description="Saves what Vaporkit has open first. Needed after you add or turn off a plugin." childrenLayout="inline">
				<RestartButton />
			</Field>
		</div>
	);
}

/** While nothing is on: what to do here. */
function Welcome() {
	return (
		<div className={`${ID}-note`}>
			<span className="t">
				<b>Choose what you want to use.</b> <span>Every feature is off until you turn it on. Use the switches below, and click a card for its settings.</span>
			</span>
			<button className={`${ID}-btn`} onClick={() => setMany(FEATS.map((f) => f.key), true)}>
				Turn everything on
			</button>
		</div>
	);
}

/** How much memory the feature takes, so it can be weighed before it is turned on. */
function WeightChip({ k }: { k: FeatKey }) {
	return <span className={`${ID}-chip`} title={WEIGHT_TIP}>{weightText(k)}</span>;
}

function Home({ go }: { go: (p: PageId) => void }) {
	const on = FEATS.filter((f) => status(f) === 'on').length;
	const wait = FEATS.filter((f) => status(f) === 'wait').length;
	// the "waiting" tile is only for someone who has (or had) a plugin that a feature replaces
	const showWait = wait > 0 || hadOld();
	return (
		<div>
			<Notices />
			{on + wait === 0 && !isReadOnly() && <Welcome />}
			<div className={`${ID}-sum`}>
				<span>
					<Counted n={on} text={on === 1 ? 'feature on' : 'features on'} />
				</span>
				<span>
					<b>{FEATS.length - on - wait}</b> off (they load nothing)
				</span>
				{showWait && wait > 0 && (
					<span>
						<b>{wait}</b> {isOldUnknown() ? 'waiting for the plugin check' : pausedFeats().length ? 'waiting (see above)' : 'waiting for another plugin to be turned off'}
					</span>
				)}
				<span className="sp" />
				<LangPick />
			</div>
			{GROUPS.map((g) => {
				const list = FEATS.filter((f) => f.group === g);
				const allOn = list.every((f) => isOn(f.key));
				return (
					<div key={g}>
						<div className={`${ID}-grp`}>
							<h3>{g}</h3>
							<button className={`${ID}-btn`} onClick={() => setMany(list.map((f) => f.key), !allOn)}>
								{allOn ? 'Turn all off' : 'Turn all on'}
							</button>
						</div>
						<div className={`${ID}-grid`}>
							{list.map((f) => {
								const st = status(f);
								return (
									<div key={f.key} className={`${ID}-card${st === 'off' ? ' off' : ''}`} onClick={() => go(f.key)} role="button" tabIndex={0} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), go(f.key))}>
										<div className="top">
											<span className="ci">
												<Ico path={f.icon} />
											</span>
											<span className="nm">{f.name}</span>
											<Switch on={isOn(f.key)} label={f.name} onChange={(v) => setFeature(f.key, v)} />
										</div>
										<p>{f.blurb}</p>
										<div className={`${ID}-meta`}>
											<WeightChip k={f.key} />
											{st === 'wait' && <span className={`${ID}-chip ${st}`}>{STATUS_TEXT[st]}</span>}
										</div>
									</div>
								);
							})}
						</div>
					</div>
				);
			})}
		</div>
	);
}

const fmtSize = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`);

function DataPage() {
	const [info, setInfo] = useState<Record<string, { size: number; files: number }>>();
	useEffect(() => {
		refreshOld();
		backend
			.slDataInfo()
			.then((r: any) => setInfo(typeof r === 'string' ? JSON.parse(r || '{}') : r))
			.catch(() => setInfo({}));
	}, []);
	const old = oldInfo();
	const s = suiteSettings();
	const olds = hadOld();
	// a new user sees feature names; someone coming from the older separate plugins sees which plugin each replaces
	const plain: Record<string, string> = {
		price: 'Price History, Region Price Compare, Account Stats, Wishlist Alerts',
		ratings: 'Ratings & HLTB',
		gift: 'Gift History',
		notes: 'Game Quick Notes',
		grids: 'SteamGrid Artwork',
		presets: 'Profile Presets',
		disk: 'Size on Disk (non-Steam game sizes)',
		players: 'Player Count (keeps nothing on disk)',
		tweaks: 'Library Tweaks',
		freebies: 'Free to Keep Games (settings and the list of claimed games)',
	};
	const rows0: [string, string, string][] = [
		['Steam Price History (Price, Region compare, Account stats, Wishlist)', 'price', 'millennium-price-history'],
		['Game Ratings & HLTB', 'ratings', 'millennium-game-ratings'],
		['Steam Gift History', 'gift', 'millennium-gift-history'],
		['Achievement Helper', 'ach', 'millennium-achievement-helper'],
		['Playtime Insights', 'play', 'millennium-playtime-insights'],
		['Backlog Tracker', 'backlog', 'millennium-backlog-tracker'],
		['Quick Notes', 'notes', 'millennium-quick-notes'],
		['Library Cleaner', 'cleaner', 'millennium-library-cleaner'],
		['Library Load More', 'loadmore', ''],
		['SteamGrid Artwork (replaces Easy SteamGrid, another author\'s plugin)', 'grids', 'millennium-steamgrid'],
		['Profile Presets (its own new folder; the older plugin\'s presets are copied in with Import, never moved)', 'presets', 'millennium-profile-presets'],
		['Size on Disk (replaces another author\'s plugin; non-Steam game sizes are kept in the Vaporkit folder)', 'disk', 'millennium-sayedlabs-suite'],
		['Game Facts (kept with the ratings)', 'facts', 'millennium-game-ratings'],
		['Player Count (replaces another author\'s plugin; keeps nothing on disk)', 'players', ''],
		['Library Tweaks (replaces Steam Librarian, another author\'s plugin)', 'tweaks', ''],
		['Free to Keep Games (settings and the list of claimed games)', 'freebies', ''],
	];
	const rows: [string, string, string][] = olds ? rows0 : rows0.map(([name, k, dir]) => [plain[k] ?? name, k, dir]);
	return (
		<div>
			<div className={`${ID}-h`}>Your saved data</div>
			<p className={`${ID}-p`}>
				{olds
					? 'Every feature keeps using the same folder its older separate plugin used, inside your Steam folder. Your notes, backlog states, playtime history, gift list and settings were picked up as they are: nothing was copied, moved or deleted, so the older plugins would still find everything too.'
					: 'Every feature keeps its data in its own folder inside your Steam folder. To back it up, copy these folders while Steam is closed.'}
			</p>
			<table className={`${ID}-tbl`}>
				<thead>
					<tr>
						<th>{olds ? 'Older plugin' : 'Feature'}</th>
						<th>Data folder</th>
						<th>Size</th>
						{olds && <th>Older plugin in Millennium</th>}
					</tr>
				</thead>
				<tbody>
					{rows.map(([name, key, folder]) => {
						const o = old[key];
						const d = folder && info?.[folder];
						return (
							<tr key={key}>
								<td>{name}</td>
								<td>{folder ? (d ? folder : <span className={`${ID}-off`}>none yet</span>) : <span className={`${ID}-off`}>kept in Steam's own storage</span>}</td>
								<td>{d ? `${fmtSize(d.size)} · ${d.files} file${d.files === 1 ? '' : 's'}` : '—'}</td>
								{olds && <td>
									{isOldUnknown() ? (
										'not checked yet'
									) : o?.on ? (
										<span style={{ color: 'var(--sph-mid,#f5c542)' }}>still on: turn it off</span>
									) : bootOldInfo()[key]?.on ? (
										'turned off: restart Steam to start it here'
									) : o?.file ? (
										'installed, off'
									) : (
										'not installed'
									)}
								</td>}
							</tr>
						);
					})}
				</tbody>
			</table>
			<div className={`${ID}-h`}>Vaporkit settings</div>
			<p className={`${ID}-p`}>
				Which features are on is kept in <b>millennium-sayedlabs-suite</b> (with a backup copy of the last good version). Set up on{' '}
				{s ? new Date(s.setupAt).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : '…'}
				{s?.migrated.length ? `, picking up data from ${s.migrated.length} earlier plugin${s.migrated.length > 1 ? 's' : ''}.` : '.'}
			</p>
			{olds && (
				<>
					<div className={`${ID}-h`}>Going back</div>
					<p className={`${ID}-p`}>
						To go back to the separate plugins, turn Vaporkit off in Millennium, put the older plugin files back in Millennium's plugins folder and turn them on. They read the same folders, so nothing is
						lost either way.
					</p>
				</>
			)}
		</div>
	);
}

function LookPage() {
	const [Page, setPage] = useState<any>();
	useEffect(() => {
		loadEngine('price')
			.then((m: any) => setPage(() => () => <m.PriceSettings tab="look" />))
			.catch((e: any) => setPage(() => () => <div style={{ color: 'var(--sph-bad,#ff7b7b)' }}>Could not load this page: {String(e?.message ?? e)}</div>));
	}, []);
	return (
		<div>
			<p className={`${ID}-p`}>
				One look for the store boxes, the Library cards, the notices and this window. A feature with its own colour page can use other colours there. Steam themes can restyle everything too.
			</p>
			{Page ? (
				<Safe name="Colours">
					<Page />
				</Safe>
			) : (
				<div style={{ opacity: 0.7 }}>Loading…</div>
			)}
		</div>
	);
}

const PALETTE = 'M12 3a9 9 0 000 18c1.2 0 2-.8 2-2 0-.5-.2-1-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1.1.9-2 2-2h2.3A4.7 4.7 0 0022 9.7C22 5.9 17.5 3 12 3zM7 12a1 1 0 110-2 1 1 0 010 2zm3-4a1 1 0 110-2 1 1 0 010 2zm5 0a1 1 0 110-2 1 1 0 010 2z';
const DATA = 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6';

/** Tab goes round inside the window: what is behind it can't be used while it is open. */
function keepTab(e: React.KeyboardEvent<HTMLElement>) {
	if (e.key !== 'Tab') return;
	const all = [...e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select,textarea,a[href],[tabindex="0"]')].filter((x) => x.offsetParent !== null);
	const [first, last] = [all[0], all[all.length - 1]];
	const at = e.target as HTMLElement;
	if (e.shiftKey ? at === first || at === e.currentTarget : at === last) {
		e.preventDefault();
		(e.shiftKey ? last : first)?.focus();
	}
}

function SuiteWindow({ initial, onClose }: { initial: PageId; onClose: () => void }) {
	const [page, setPage] = useState<PageId>(initial);
	const [find, setFind] = useState('');
	const p = useSuite();
	(SuiteWindow as any).go = setPage;
	const box = useRef<HTMLDivElement>(null);
	useEffect(() => box.current?.focus({ preventScroll: true }), []);
	// the price theme follows the "Colours & look" page
	useEffect(() => {
		const doc = mainPopup()?.m_popup?.document as Document | undefined;
		if (doc && p) applyTheme(doc, p.theme);
	}, [p?.theme]);
	// the page's entry in the list on the side stays in view, wherever the page was opened from
	const nav = useRef<HTMLElement>(null);
	useEffect(() => {
		nav.current?.querySelector('[aria-current=page]')?.scrollIntoView({ block: 'nearest' });
	}, [page]);
	const f = FEATS.find((x) => x.key === page);
	const title = f ? f.name : page === 'look' ? 'Colours & look' : page === 'data' ? 'Data & backups' : page === 'general' ? 'General' : 'Overview';
	const blurb = f
		? f.blurb
		: page === 'look'
			? 'One look for every part of Vaporkit.'
			: page === 'data'
				? hadOld()
					? 'Where your notes, history and settings are kept, and the older separate plugins.'
					: 'Where your notes, history and settings are kept.'
				: page === 'general'
					? 'Language, the buttons at the top of Steam, updates and restart.'
					: 'Steam tools in one plugin. Turn on only what you use: a feature that is off loads nothing.';
	const icon = f ? f.icon : page === 'look' ? PALETTE : page === 'data' ? DATA : page === 'general' ? 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4' : 'M3 11l9-8 9 8M5 9.5V21h14V9.5M10 21v-6h4v6';
	const GEAR = 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4';
	const words = find.trim().toLowerCase();
	// matches what is on screen too: the name in the chosen language
	const hit = (...parts: string[]) => !words || parts.some((x) => x.toLowerCase().includes(words) || tr(x).toLowerCase().includes(words));
	const more: [PageId, string, string, string][] = [
		['general', 'General', GEAR, 'language buttons restart steam update version'],
		['look', 'Colours & look', PALETTE, 'theme colors'],
		['data', 'Data & backups', DATA, 'folder files'],
	];
	const found = FEATS.filter((x) => hit(x.name, x.blurb));
	const foundMore = more.filter(([, n, , k]) => hit(n, k));
	const navBtn = (id: PageId, name: string, path: string, dot?: Status) => (
		<button key={id} aria-current={page === id ? 'page' : undefined} onClick={() => setPage(id)} title={name}>
			<Ico path={path} size={16} />
			<span className="nm">{name}</span>
			{dot && <span className={`dot ${dot === 'off' ? '' : dot}`} title={STATUS_TEXT[dot]} />}
		</button>
	);
	const home = 'M3 11l9-8 9 8M5 9.5V21h14V9.5M10 21v-6h4v6';
	return (
		<div id={`${ID}-win`} ref={box} className="sph-ui" data-sph-win="suite" role="dialog" aria-modal="true" tabIndex={-1} aria-label="Vaporkit settings" onKeyDown={keepTab} onClick={(e) => e.stopPropagation()}>
			<aside id={`${ID}-side`}>
				<div id={`${ID}-brand`}>
					<span className="logo">VK</span>
					<div>
						<b>Vaporkit</b>
						<span>Settings · <bdi dir="ltr">{VERSION}</bdi></span>
					</div>
				</div>
				<div id={`${ID}-find`}>
					<input
						className="vk-in"
						type="text"
						value={find}
						placeholder="Search features"
						aria-label="Search features"
						spellCheck={false}
						onChange={(e) => setFind(e.target.value)}
						onKeyDown={(e) => {
							const first = GROUPS.flatMap((g) => found.filter((x) => x.group === g))[0]?.key ?? foundMore[0]?.[0];
							if (e.key === 'Enter' && words && first) setPage(first);
						}}
					/>
				</div>
				<nav id={`${ID}-nav`} ref={nav}>
					{!words && navBtn('home', 'Overview', home)}
					{GROUPS.map((g) => {
						const list = found.filter((x) => x.group === g);
						if (!list.length) return null;
						return (
							<div key={g}>
								<h4>{g}</h4>
								{list.map((x) => navBtn(x.key, x.name, x.icon, status(x)))}
							</div>
						);
					})}
					{foundMore.length > 0 && <h4>Vaporkit</h4>}
					{foundMore.map(([id, n, icon]) => navBtn(id, n, icon))}
					{!found.length && !foundMore.length && <div id={`${ID}-none`}>Nothing matches that.</div>}
				</nav>
				<div id={`${ID}-foot`}>
					<RestartButton wide />
					<span>Esc closes this window</span>
				</div>
			</aside>
			<main id={`${ID}-main`}>
				<header id={`${ID}-head`}>
					<span className="ic">
						<Ico path={icon} size={22} />
					</span>
					<div className="tx">
						<h2>{title}</h2>
						<p>{blurb}</p>
						{f && <WeightChip k={f.key} />}
					</div>
					{f && <Switch on={isOn(f.key)} label={`Turn on or off: ${f.name}`} onChange={(v) => setFeature(f.key, v)} />}
					<button id={`${ID}-x`} aria-label="Close" title="Close (Esc)" onClick={onClose}>
						×
					</button>
				</header>
				<div id={`${ID}-body`} key={page}>
					<div className="sls-inner">
						{page === 'home' && <Home go={setPage} />}
						{f && (
							<>
								<Notices f={f} />
								{!isOn(f.key) && (
									<div className={`${ID}-note`}>
										<span className="t">This feature is off. You can still change its settings below.</span>
										<button className={`${ID}-btn pri`} onClick={() => setFeature(f.key, true)}>
											Turn on
										</button>
									</div>
								)}
								<FeaturePage key={f.key} f={f} />
							</>
						)}
						{page === 'general' && <GeneralPage />}
						{page === 'look' && <LookPage />}
						{page === 'data' && <DataPage />}
					</div>
				</div>
			</main>
		</div>
	);
}

let root: any;
let cleanup: (() => void) | undefined;
let opening: Promise<boolean> | undefined;

/* Store, community and other web pages in the main window are drawn by a separate browser view that sits on top of
   the window's own page, so nothing in the page (whatever its z-index) can cover it. While the settings window is
   open that view is hidden (checked again on every pulse: a page opened from inside the window, or Steam showing the
   view again by itself), and shown again when the window closes or the main window leaves the web page.
   Hiding the view is not enough: Steam marks the box under it "pass-through" (app-region), so Windows never gives the
   page a click there, hidden view or not, and the title bar "drag". Both ignore z-index. That is why the backdrop of
   this window (and of every other full-size one) has app-region: no-drag. Scripted clicks skip all this: test it with
   a real mouse. */
let hidWeb: any;
let unwatchWeb: (() => void) | undefined;
/* Where the main window was when the settings window opened. A button inside the window that opens a page
   (a game in the Library, your profile, a store page) changes it: the window then closes, so the page it opened is
   seen instead of staying hidden behind the window. */
let openedAt: string | undefined;
function whereNow(): string {
	try {
		const path = String(W.SteamUIStore?.WindowStore?.MainWindowInstance?.m_locationPathname ?? '');
		const url = path.startsWith('/browser') ? String(W.MainWindowBrowserManager?.m_URLRequested ?? '') : '';
		return path + '|' + url.split('#')[0];
	} catch {
		return '';
	}
}
function syncWebView(): void {
	// the window went away without closing (main window closed to the tray, Big Picture...): stop and give the page back
	if (!mainPopup()?.m_popup?.document?.getElementById(`${ID}-back`)) return void closeSuite();
	if (openedAt !== undefined && whereNow() !== openedAt) return void closeSuite();
	try {
		const view = W.MainWindowBrowserManager?.m_browser;
		if (onWebPage() && typeof view?.SetVisible === 'function') {
			if (hidWeb && hidWeb !== view) showWebView(); // Steam made a new view: let go of the old one
			hidWeb = view; // set first, so a throw below still restores it
			view.SetVisible(false);
		} else if (hidWeb) showWebView();
	} catch {}
}
function showWebView() {
	const view = hidWeb;
	hidWeb = undefined;
	// the main window has left the web page: Steam hides the view itself, and shows it again when you go back.
	// Shown here it would lie over the Library and take every click.
	if (!onWebPage()) return;
	try {
		view?.SetVisible(true);
	} catch {}
}
function watchWebView() {
	openedAt = whereNow();
	syncWebView();
	unwatchWeb = onPulse(syncWebView);
}
function unwatchWebView() {
	try {
		unwatchWeb?.();
	} catch {}
	unwatchWeb = undefined;
	openedAt = undefined;
	showWebView();
}

export function closeSuite() {
	try {
		cleanup?.();
	} catch {}
	cleanup = undefined;
	try {
		root?.unmount();
	} catch {}
	root = undefined;
	const doc = mainPopup()?.m_popup?.document as Document | undefined;
	doc?.getElementById(`${ID}-back`)?.remove();
	unwatchWebView();
	flushAll();
}

/** Open the settings window over the main Steam window (or go to a page if it's already open). */
export function openSuite(page: PageId = 'home'): Promise<boolean> {
	// a double click must not build two windows
	if (opening) return opening.then(() => ((SuiteWindow as any).go?.(page), true));
	opening = openNow(page).finally(() => (opening = undefined));
	return opening;
}

const typingIn = (t: HTMLElement | null) => !!t?.matches?.('textarea, [contenteditable=true], input:not([type=checkbox], [type=radio], [type=range], [type=button], [type=color])');

async function openNow(page: PageId) {
	const popup = mainPopup();
	const doc = popup?.m_popup?.document as Document | undefined;
	if (!doc?.body) return false;
	if (doc.getElementById(`${ID}-back`) && root) {
		(SuiteWindow as any).go?.(page);
		return true;
	}
	closeSuite();
	// always start from what's on disk (a store page may have changed something)
	// (not for long: while the backend waits for a slow site, the window must still open; the page follows when the answer comes)
	await Promise.race([loadPrice(true).catch(() => undefined), new Promise((r) => setTimeout(r, 1500))]);
	// the check for older plugins failed at start: opening the window asks again right away
	if (isOldUnknown()) refreshOld().catch(() => undefined);
	if (!doc.getElementById(`${ID}-css`)) {
		const st = doc.createElement('style');
		st.id = `${ID}-css`;
		st.textContent = CSS;
		doc.head.appendChild(st);
	}
	const back = doc.createElement('div');
	back.id = `${ID}-back`;
	back.addEventListener('mousedown', (e) => {
		// (a click outside an open list only closes the list)
		if (e.target === back && !doc.querySelector('.vk-menu')) closeSuite();
	});
	doc.body.appendChild(back);
	const onKey = (e: KeyboardEvent) => {
		// the control that had the focus is gone (another page): Tab starts in the window again, not behind it
		if (e.key === 'Tab' && (doc.activeElement === doc.body || !doc.activeElement)) {
			e.preventDefault();
			doc.getElementById(`${ID}-win`)?.focus();
			return;
		}
		if (e.key !== 'Escape') return;
		// a Steam dropdown or menu open inside the window closes first
		const t = e.target as HTMLElement | null;
		if (t && t.closest?.('.DialogMenuPosition, .DialogDropDownMenu, [role=menu]')) return;
		if (doc.querySelector('.DialogMenuPosition, .vk-menu')) return;
		// another suite window opened from here (Playtime Insights, All achievements, the artwork picker) is on top:
		// the key is its own (listeners on the same document all run, stopPropagation does not stop them)
		if (doc.querySelector('#pti-win-back, #sach-all, #sga-back')) return;
		// a question on the page (uninstall?) is answered with No first
		if (t?.closest?.('[role=alertdialog]')) return;
		// a field you are typing in: the key is the field's first (it puts the old text back); see below
		if (typingIn(t)) return;
		e.stopPropagation();
		closeSuite();
	};
	doc.addEventListener('keydown', onKey, true);
	const noMenus = liftMenus(doc);
	cleanup = () => {
		doc.removeEventListener('keydown', onKey, true);
		noMenus();
		letGo(back);
	};
	watchWebView();
	try {
		root = W.SP_REACTDOM.createRoot(back);
		root.render(<SuiteWindow initial={page} onClose={closeSuite} />);
		void welcomed();
		// after the field itself (React listens on the same element, and was first): leave the field, so the next
		// Escape closes the window
		back.addEventListener('keydown', (e) => {
			const t = e.target as HTMLElement | null;
			if (e.key !== 'Escape' || !typingIn(t)) return;
			e.stopPropagation();
			t?.blur();
		});
	} catch (e) {
		console.error('[Vaporkit] settings window could not open', e);
		closeSuite();
		return false;
	}
	try {
		popup.m_popup.focus();
	} catch {}
	return true;
}

