import { ConfirmButton, DialogButton, Dropdown, Field, Msg, Section, Toggle } from '../../../frontend/suite/ui';
import { useEffect, useState } from 'react';
import { onPulse, pulseNow } from '../../../frontend/suite/pulse';
import { current, DEFAULTS, fromLibrarian, goodUrl, librarian, Link, MAX_LINKS, onSettings, READY, save, saved, Settings, WIDTHS } from '../shared/settings';
import { engineActive } from '../../../frontend/suite/state';
import { startDownloads, stopDownloads, tickDownloads } from './downloads';
import { startLibrary, stopLibrary, tickLibrary } from './library';
import { startMenus, stopMenus, syncRestart, tickMenus } from './menus';
import { restoreShortcuts, tickShortcuts } from './shortcuts';

const W = window as any;
const note: React.CSSProperties = { opacity: 0.6, fontSize: 12, marginTop: 10, marginBottom: 12 };
const input: React.CSSProperties = {
	boxSizing: 'border-box', width: '100%', minWidth: 0, height: 32, padding: '0 10px', borderRadius: 'var(--sph-radius-sm,4px)', border: '1px solid var(--sph-line,rgba(255,255,255,.15))',
	background: 'var(--sph-tile,rgba(0,0,0,.25))', color: 'var(--sph-strong,#fff)', fontSize: 13, outline: 'none',
};
const btn: React.CSSProperties = { width: 'auto', minWidth: 0, padding: '2px 14px', height: 32, lineHeight: '28px' };


const findApp = (name: string): number => Number((W.appStore?.allApps ?? []).find((a: any) => a?.display_name === name)?.appid) || 0;

/** Search box for the game the Library opens with. */
const GamePick = ({ s, update }: { s: Settings; update: (n: Settings) => void }) => {
	const [q, setQ] = useState('');
	const t = q.trim().toLowerCase();
	const hits: any[] = t ? (W.appStore?.allApps ?? []).filter((a: any) => String(a?.display_name ?? '').toLowerCase().includes(t)).slice(0, 6) : [];
	return (
		<div style={{ display: 'grid', gap: 6 }}>
			<input style={input} value={q} placeholder={s.startName ? `${s.startName} (type to change)` : 'Type a game name'} aria-label="Game to open" onChange={(e) => setQ(e.target.value)} />
			{hits.map((a) => (
				<DialogButton
					key={a.appid}
					style={{ ...btn, textAlign: 'start' }}
					onClick={() => {
						update({ ...s, startApp: a.appid, startName: String(a.display_name) });
						setQ('');
					}}
				>
					{a.display_name}
				</DialogButton>
			))}
			{t && !hits.length && <div style={{ opacity: 0.6, fontSize: 12 }}>No game in your Library has that name.</div>}
		</div>
	);
};

const Links = ({ s, update }: { s: Settings; update: (n: Settings) => void }) => {
	const [name, setName] = useState('');
	const [url, setUrl] = useState('');
	const full = s.links.length >= MAX_LINKS;
	const ok = !full && !!name.trim() && goodUrl(url.trim());
	const add = (l: Omit<Link, 'on'>) => update({ ...s, links: [...s.links, { ...l, on: true }] });
	const ready = READY.filter((r) => !s.links.some((l) => l.url === r.url));
	const row: React.CSSProperties = { display: 'grid', gridTemplateColumns: '150px minmax(0,1fr) auto auto', gap: 8, alignItems: 'center' };
	const cut: React.CSSProperties = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' };
	return (
		<div style={{ display: 'grid', gap: 8, width: '100%' }}>
			{s.links.map((l, i) => (
				<div key={`${i}|${l.url}`} style={row}>
					<span style={{ ...cut, color: 'var(--sph-strong,#fff)' }}>{l.name}</span>
					<span style={{ ...cut, opacity: 0.6, fontSize: 12 }}>{l.url}</span>
					<Toggle value={l.on} onChange={(on) => update({ ...s, links: s.links.map((x, j) => (j === i ? { ...x, on } : x)) })} />
					<DialogButton style={btn} onClick={() => update({ ...s, links: s.links.filter((_, j) => j !== i) })}>
						Remove
					</DialogButton>
				</div>
			))}
			{full ? (
				<div style={{ opacity: 0.6, fontSize: 12 }}>That is the most a menu can hold ({MAX_LINKS}). Remove one to add another.</div>
			) : (
				<>
					<div style={{ ...row, gridTemplateColumns: '150px minmax(0,1fr) auto' }}>
						<input style={input} value={name} maxLength={40} placeholder="Name" aria-label="Link name" onChange={(e) => setName(e.target.value)} />
						<input style={input} value={url} maxLength={500} placeholder="https://example.com/<APPID>" aria-label="Link address" spellCheck={false} onChange={(e) => setUrl(e.target.value)} />
						<DialogButton
							style={{ ...btn, opacity: ok ? 1 : 0.5 }}
							disabled={!ok}
							onClick={() => {
								add({ name: name.trim(), url: url.trim() });
								setName('');
								setUrl('');
							}}
						>
							Add
						</DialogButton>
					</div>
					{url.trim() && !goodUrl(url.trim()) && <div style={{ color: 'var(--sph-mid,#f5c542)', fontSize: 12 }}>The address must start with https://, http:// or steam://openurl/ (also steam://store/, steam://nav/ or steam://url/) and have no spaces.</div>}
					{ready.length > 0 && (
						<div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
							{ready.map((r) => (
								<DialogButton key={r.url} style={btn} onClick={() => add(r)}>
									+ {r.name}
								</DialogButton>
							))}
						</div>
					)}
				</>
			)}
		</div>
	);
};

const SettingsPage = () => {
	const [s, setS] = useState<Settings>(() => (adopt(), current()));
	const [msg, setMsg] = useState('');
	useEffect(() => onSettings(() => setS(current())), []);
	const update = (n: Settings, m = 'Saved. Changes show right away.') => {
		save(n);
		setMsg(engineActive('tweaks') ? m : 'Saved. Used once this feature is on and running.');
	};
	const old = librarian();
	const toggle = (key: 'hideNews' | 'hideReview' | 'openDetails' | 'restartItem' | 'downloadMenu' | 'saveShots', label: string, description: string) => (
		<Field label={label} description={description} childrenLayout="inline">
			<Toggle value={s[key]} onChange={(v) => update({ ...s, [key]: v })} />
		</Field>
	);
	return (
		<div>
			<Section title="Library home" />
			{toggle('hideNews', "Hide What's New", "Takes the What's New shelf off the Library's home page.")}
			<Field label="Library opens with" description="The first page of the Library after Steam starts. Home stays one click away." childrenLayout="below">
				<Dropdown
					rgOptions={[
						{ data: 'off', label: 'Home (Steam)' },
						{ data: 'last', label: 'The game you played last' },
						{ data: 'game', label: 'A game you choose' },
					]}
					selectedOption={s.start}
					onChange={(o: any) => update({ ...s, start: o.data }, 'Saved. Used the next time Steam starts.')}
				/>
			</Field>
			{s.start === 'game' && (
				<Field label="Game to open" childrenLayout="below">
					<GamePick s={s} update={(n) => update(n, 'Saved. Used the next time Steam starts.')} />
				</Field>
			)}
			<Field label="Game list width" description="The list of games on the left. You can still drag its edge." childrenLayout="below">
				<Dropdown
					rgOptions={[...new Set([...WIDTHS, s.listWidth])].sort((a, b) => a - b).map((w) => ({ data: w, label: w ? `${w} px` : "Steam's own" }))}
					selectedOption={s.listWidth}
					onChange={(o: any) => update({ ...s, listWidth: o.data })}
				/>
			</Field>

			<Section title="Game pages" />
			{toggle('hideReview', 'Hide the review question', 'Takes "Would you recommend this game to other players?" off game pages.')}
			{toggle('openDetails', 'Open game details', 'Opens the details panel (the i button) on every game page. Closing it keeps it closed until you open the page again.')}
			<Field
				label="Links in the right-click menu"
				description="Shown when you right-click a game. <APPID> becomes the game's Steam number and <NAME> its name. Links with <APPID> are left out for non-Steam games."
				childrenLayout="below"
			>
				<Links s={s} update={update} />
			</Field>
			<Field label="Links open in" childrenLayout="below">
				<Dropdown
					rgOptions={[
						{ data: 'steam', label: 'Steam' },
						{ data: 'browser', label: 'Your web browser' },
					]}
					selectedOption={s.linkWhere}
					onChange={(o: any) => update({ ...s, linkWhere: o.data })}
				/>
			</Field>

			<Section title="Steam window" />
			{toggle('restartItem', 'Restart Steam in the Steam menu', 'Adds it to the menu at the top left, just above Exit. It asks before it restarts.')}
			{toggle('downloadMenu', 'Download bar menu', 'Right-click the download bar at the bottom to pause or resume everything, or to shut down, sleep or close Steam when the downloads you have now are done. You get 60 seconds to cancel, and it never happens while a Steam game is running.')}
			{toggle('saveShots', 'Save button on Community pictures', "Adds a save button to every picture in a game's Community Hub. The full-size picture goes to your Downloads folder (or to millennium-library-tweaks in Steam's folder when there is none). Pages opened from now on follow this switch.")}
			<Field label="Show non-Steam games as not installed" description="Only changes what the Library shows. No file is touched. A program in a folder with non-English letters can't be checked and stays as it is." childrenLayout="below">
				<Dropdown
					rgOptions={[
						{ data: 'off', label: "Never (Steam's own)" },
						{ data: 'missing', label: 'When their program is gone from this PC' },
						{ data: 'all', label: 'Always' },
					]}
					selectedOption={s.shortcuts}
					onChange={(o: any) => update({ ...s, shortcuts: o.data })}
				/>
			</Field>

			<Field label="Maintenance" description={old ? 'Copy your settings from the Steam Librarian plugin again (menu commands and widths in % are left out), or put these settings back to how they came.' : 'Put these settings back to how they came.'} childrenLayout="below">
				<div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
					{old && (
						<DialogButton style={{ width: 'auto' }} onClick={() => update(fromLibrarian(old, findApp), 'Copied from Steam Librarian.')}>
							Copy from Steam Librarian
						</DialogButton>
					)}
					<ConfirmButton style={{ width: 'auto' }} onClick={() => update(DEFAULTS)}>
						Reset settings
					</ConfirmButton>
				</div>
			</Field>
			<div style={note}>Links open web pages and pages inside Steam only. Vaporkit never runs programs or commands.</div>
			<Msg text={msg} />
		</div>
	);
};

/** This feature's settings, shown in the Vaporkit settings window. */
export const Page = SettingsPage;

/** Someone coming from Steam Librarian keeps the choices made there (once; its own settings are left alone). */
function adopt(): void {
	if (adopted) return;
	const old = librarian();
	if (saved() || !old) return void (adopted = true);
	adopted = true;
	save(fromLibrarian(old, findApp));
	// the chosen game is looked up by name: Steam's list of games may still be loading
	if (old.autoselect && !current().startApp) wantName = String(old.autoselect);
}
let adopted = false;
let wantName = '';
function adoptGame() {
	if (!wantName || !W.appStore?.allApps?.length) return;
	const id = findApp(wantName);
	if (id && current().start === 'off') save({ ...current(), start: 'game', startApp: id, startName: wantName });
	wantName = '';
}

let off: (() => void)[] = [];
const parts = [adoptGame, tickLibrary, tickMenus, tickDownloads, tickShortcuts];

function tick() {
	for (const p of parts) {
		try {
			const r: any = p();
			r?.catch?.((e: unknown) => console.warn('[Vaporkit] Library Tweaks', e));
		} catch (e) {
			console.warn('[Vaporkit] Library Tweaks', e);
		}
	}
}

function syncDownloads() {
	if (current().downloadMenu) startDownloads();
	else stopDownloads();
}

/** Called once when the feature is on (and the plugin it replaces is not). */
export function startFeature() {
	if (off.length) return;
	// a reloaded plugin first takes down what the old copy left running
	try {
		if (W.__sltStop !== stopFeature) W.__sltStop?.();
	} catch {}
	W.__sltStop = stopFeature;
	adopt();
	startLibrary();
	startMenus();
	syncDownloads();
	off = [
		onPulse(tick),
		onSettings(() => {
			syncDownloads();
			syncRestart();
			pulseNow();
		}),
	];
}

/** Called when the feature is switched off: everything is Steam's own again at once. */
export function stopFeature() {
	off.forEach((f) => f());
	off = [];
	stopLibrary();
	stopMenus();
	stopDownloads();
	restoreShortcuts();
}
