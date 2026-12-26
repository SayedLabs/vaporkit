// SteamGrid Artwork: its page in the Vaporkit settings window, and its start.
import { DialogButton, Dropdown, Field, Msg, Tabs, Toggle } from '../../../frontend/suite/ui';
import { useEffect, useMemo, useState } from 'react';
import { Kind, KINDS, kindInfo, Settings, STEAM_KINDS } from '../shared/settings';
import {
	appName, customKinds, easyGridHasKey, getHistory, getKeyHint, getSettings, importEasyGridKey, loadHistory, loadSettings, onChange, openExternal, refreshKey, saveSettings, settingsLoaded,
	undo, redo, forget, checkKey, getKeyState, keyNeedsCheck, KeyState, canUndo, canRedo, undoRun, runs, undoingRun, historySaved, lastFailure,
	listPresets, savePreset, deletePreset, restorePreset, restoringPreset, Preset, lastRestoreRun, currentJob, accountId,
} from './core';
import { startHero, stopHero } from './hero';
import { collections, countOf, onProgress, progress, runBulk, stopBulk } from './bulk';
import { startLibrary, stopLibrary } from './library';
import { startMenu, stopMenu } from './menu';
import { applyCompact, removeShelf, SHELF_NAME, startShelf, stopShelf, syncShelf } from './shelf';
import { steamCollectionsReady, whenSteamReady } from '../../../frontend/suite/ready';

const W = window as any;
const ACCENT = 'var(--sph-accent,#1a9fff)';
const STRONG = 'var(--sph-strong,#fff)';
const TILE = 'var(--sph-fill,rgba(255,255,255,.05))';
const LINE = '1px solid var(--sph-line,rgba(255,255,255,.08))';
const GOOD = 'var(--sph-accent,#9fd4ff)';
const WARN = 'var(--sph-mid,#f5c542)';
const BAD = 'var(--sph-bad,#ff7b7b)';
const note: React.CSSProperties = { opacity: 0.65, fontSize: 12, marginTop: 10, marginBottom: 12, lineHeight: 1.5 };
const btn: React.CSSProperties = { width: 'auto', minWidth: 0, padding: '2px 14px', height: 30, lineHeight: '26px' };
/** Steam's buttons look the same when they're off: dim them so you can tell. */
const off = (d: boolean): React.CSSProperties => (d ? { opacity: 0.4 } : {});
const KEY_PAGE = 'https://www.steamgriddb.com/profile/preferences/api';

const when = (t: number) => {
	const d = Date.now() - t;
	if (d < 60000) return 'just now';
	if (d < 3600000) return `${Math.round(d / 60000)} min ago`;
	if (d < 86400000) return `${Math.round(d / 3600000)} h ago`;
	return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};
const openGame = (appid: number) => W.SteamClient?.URL?.ExecuteSteamURL?.(`steam://nav/games/details/${appid}`);

function useTick() {
	const [, t] = useState(0);
	useEffect(() => {
		const a = onChange(() => t((n) => n + 1));
		const b = onProgress(() => t((n) => n + 1));
		return () => {
			a();
			b();
		};
	}, []);
}

// ---------------------------------------------------------------- Setup

const KEY_LOOK: Record<KeyState['state'], { color: string; icon: string; title: string }> = {
	none: { color: 'var(--sph-muted,#8f98a0)', icon: '○', title: 'No key yet' },
	checking: { color: 'var(--sph-muted,#8f98a0)', icon: '…', title: 'Checking the key with SteamGridDB…' },
	ok: { color: 'var(--sph-good,#6dd37a)', icon: '✓', title: 'Connected: the key works' },
	bad: { color: BAD, icon: '✕', title: "The key doesn't work" },
	net: { color: WARN, icon: '!', title: "Couldn't reach SteamGridDB" },
	other: { color: WARN, icon: '!', title: 'SteamGridDB answered with an error' },
};

/** A clear line that says whether the key works, in colour, always in view above the key box. */
function KeyStatus() {
	const k0 = getKeyState();
	// a saved key not checked yet (or not even read yet) shows as being checked, never as "No key yet"
	const k: KeyState = (getKeyHint() === undefined || getKeyHint()) && k0.state === 'none' ? { state: 'checking' } : k0;
	const look = KEY_LOOK[k.state];
	const sub =
		k.state === 'ok'
			? `SteamGridDB accepted it${k.at ? ` (checked ${when(k.at)})` : ''}. Artwork is ready to use.`
			: k.state === 'none'
				? 'Paste your key below and press Save key.'
				: k.state === 'checking'
					? 'This takes a second.'
					: (k.text ?? '');
	return (
		<div
			style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 'max(var(--sph-radius-sm,4px),3px)', border: `1px solid ${k.state === 'none' || k.state === 'checking' ? 'var(--sph-line,rgba(255,255,255,.12))' : look.color}`, background: 'var(--sph-fill,rgba(255,255,255,.04))' }}
		>
			<span style={{ flex: 'none', width: 26, height: 26, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: look.color, color: '#0b141b', fontWeight: 700, fontSize: 14 }}>{look.icon}</span>
			<span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
				<b role="status" aria-live="polite" style={{ color: look.color, fontSize: 14 }}>
					{look.title}
				</b>
				<span style={{ opacity: 0.75, fontSize: 12 }}>{sub}</span>
			</span>
		</div>
	);
}

function KeyBox({ setMsg }: { setMsg: (m: string) => void }) {
	useTick();
	const [val, setVal] = useState('');
	const hint = getKeyHint();
	const busy = getKeyState().state === 'checking' || (getKeyHint() === undefined);
	// check the saved key once when the settings open
	useEffect(() => {
		if (keyNeedsCheck()) void checkKey();
	}, [hint]);
	const test = async () => {
		forget();
		const k = await checkKey();
		setMsg(k.state === 'ok' ? 'The key works.' : (k.text ?? ''));
	};
	return (
		<Field
			label="SteamGridDB API key"
			description={
				hint
					? `Saved (ends in …${hint}). It stays on this PC, in the Steam folder, and is only sent to SteamGridDB.`
					: 'Free: sign in on SteamGridDB with your Steam account, open Preferences → API and copy the key. It stays on this PC and is only sent to SteamGridDB.'
			}
			childrenLayout="below"
		>
			<div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%' }}>
				<KeyStatus />
				{/* a plain password box: Steam's own text field shows what you type */}
				<input
					type="password"
					autoComplete="off"
					spellCheck={false}
					placeholder="Paste your SteamGridDB API key"
					aria-label="SteamGridDB API key"
					value={val}
					onChange={(e) => setVal(e.target.value)}
					className="vk-in"
				/>
				<div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6 }}>
					<DialogButton
						style={{ ...btn, ...off(!val.trim() || busy) }}
						disabled={!val.trim() || busy}
						onClick={async () => {
							const ok = await backend.sgSetKey(val.trim()).catch(() => false);
							setVal('');
							if (ok) await test();
							else {
								await refreshKey();
								setMsg("That doesn't look like a SteamGridDB key.");
							}
						}}
					>
						Save key
					</DialogButton>
					<DialogButton style={{ ...btn, ...off(!hint || busy) }} disabled={!hint || busy} onClick={test}>
						{busy ? 'Checking…' : 'Test key'}
					</DialogButton>
					<DialogButton style={btn} onClick={() => openExternal(KEY_PAGE)}>
						Get a free key
					</DialogButton>
					{hint ? (
						<DialogButton
							style={{ ...btn, ...off(busy) }}
							disabled={busy}
							onClick={async () => {
								await backend.sgSetKey('').catch(() => false);
								forget();
								await checkKey();
								setMsg('Key removed from this PC.');
							}}
						>
							Remove key
						</DialogButton>
					) : (
						<DialogButton
							style={{ ...btn, ...off(!easyGridHasKey()) }}
							disabled={!easyGridHasKey()}
							title={easyGridHasKey() ? '' : 'No Easy SteamGrid key on this PC'}
							onClick={async () => {
								const ok = await importEasyGridKey();
								if (ok) await test();
								else setMsg("Couldn't take the key from Easy SteamGrid.");
							}}
						>
							Use Easy SteamGrid's key
						</DialogButton>
					)}
				</div>
			</div>
		</Field>
	);
}

function Setup({ s, set, setMsg }: { s: Settings; set: (n: Settings) => void; setMsg: (m: string) => void }) {
	return (
		<div>
			<KeyBox setMsg={setMsg} />
			<Field label="Artwork button on the game page" description="A small button at the bottom right of a game's header picture in the Library." childrenLayout="inline">
				<Toggle value={s.heroButton} onChange={(v) => set({ ...s, heroButton: v })} />
			</Field>
			<Field label="Right-click menu" description="Adds SteamGrid Artwork… to a game's right-click menu in the Library." childrenLayout="inline">
				<Toggle value={s.menu} onChange={(v) => set({ ...s, menu: v })} />
			</Field>
			<Field label="Auto artwork in the right-click menu" description="Also adds Auto artwork: SteamGridDB's best picture of every kind chosen under Whole collections, in one click (undoable). Pictures that are already custom are kept unless you choose to replace them too. Needs a SteamGridDB key." childrenLayout="inline">
				<Toggle value={s.menuAuto} disabled={!s.menu} onChange={(v) => set({ ...s, menuAuto: v })} />
			</Field>
			<Field label="Header picture height" description="How tall the big picture at the top of a game's page is. Taller shows more of it on wide screens." childrenLayout="below">
				<Dropdown
					rgOptions={[
						{ data: 0, label: "Steam's own" },
						{ data: 1, label: 'Taller' },
						{ data: 2, label: 'Tallest' },
					]}
					selectedOption={s.heroHeight}
					onChange={(o: any) => set({ ...s, heroHeight: o.data })}
				/>
			</Field>
			<Field
				label="Custom artwork collection"
				description={`Keeps a Steam collection, "${SHELF_NAME}", of every game that has custom artwork on this PC: changed here, with Steam's own "Set custom artwork", or by another tool (a custom icon alone doesn't count). You can pick it in the Library shelf menu, and those games no longer count as Uncategorized. It is made once a SteamGridDB key is saved. Turning this off, or turning SteamGrid Artwork off, removes that collection (games and artwork stay).`}
				childrenLayout="inline"
			>
				<Toggle
					value={s.shelf}
					onChange={async (v) => {
						set({ ...s, shelf: v });
						const m = v ? await syncShelf() : await removeShelf();
						if (m) setMsg(m);
					}}
				/>
			</Field>
			<Field label="Compact shelf menu" description="Tighter rows in the Library's shelf menu (Favorites, collections…), so more fit without scrolling. Off = Steam's own size." childrenLayout="inline">
				<Toggle
					value={s.compactShelf}
					onChange={(v) => {
						set({ ...s, compactShelf: v });
						applyCompact(v);
					}}
				/>
			</Field>
			<Field label="Double-click the header picture" description="Opens the picker on Background." childrenLayout="inline">
				<Toggle value={s.dblclick} onChange={(v) => set({ ...s, dblclick: v })} />
			</Field>
			<Field label="Animated pictures" description="Show moving covers and backgrounds too. In the picker they only move while you point at them." childrenLayout="inline">
				<Toggle value={s.animated} onChange={(v) => set({ ...s, animated: v })} />
			</Field>
			<Field label="Joke pictures" description="Art SteamGridDB marks as humour." childrenLayout="inline">
				<Toggle value={s.humor} onChange={(v) => set({ ...s, humor: v })} />
			</Field>
			<Field label="Pictures with flashing" description="Art marked as possibly unsafe for people with photosensitive epilepsy." childrenLayout="inline">
				<Toggle value={s.epilepsy} onChange={(v) => set({ ...s, epilepsy: v })} />
			</Field>
			<Field label="Adult-only pictures" childrenLayout="inline">
				<Toggle value={s.nsfw} onChange={(v) => set({ ...s, nsfw: v })} />
			</Field>
			<div style={note}>
				Everything else SteamGridDB has is shown: every style, every file type and every cover size (square ones too). Filter by style or still/animated in the picker itself. Icons are
				set per game in the picker (by writing Steam's own icon files, originals kept); collection runs skip them.
			</div>
		</div>
	);
}

// ---------------------------------------------------------------- Collections

function Bulk({ s, set }: { s: Settings; set: (n: Settings) => void }) {
	useTick();
	const ready = steamCollectionsReady();
	const [, rebuild] = useState(0);
	useEffect(() => {
		if (ready) return undefined;
		// the list is empty until Steam's collections are loaded: build it again once they are
		let alive = true;
		// whenSteamReady gives up after a while: keep waiting until the collections are there
		const wait = (): void => {
			void whenSteamReady().then((ok) => {
				if (!alive) return;
				if (ok) rebuild((n) => n + 1);
				else wait();
			});
		};
		wait();
		return () => {
			alive = false;
		};
	}, [ready]);
	const list = useMemo(() => collections(), [progress().running, ready]);
	const p = progress();
	const [confirm, setConfirm] = useState(false);
	const [undoMsg, setUndoMsg] = useState('');
	const coll = list.find((c) => c.id === s.bulkCollection) ? s.bulkCollection : list[0]?.id;
	const toggleKind = (k: Kind, on: boolean) => set({ ...s, bulkKinds: on ? [...s.bulkKinds, k] : s.bulkKinds.filter((x) => x !== k) });
	const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
	// the newest run that still has changes to undo (also after Steam restarts)
	const busy = undoingRun();
	const last = p.running || busy ? undefined : runs()[0];
	return (
		<div>
			<Field
				label="Collection"
				description="Every game in it gets the most liked picture of each kind you pick below. Only safe art is used here: no joke, flashing or adult pictures, and only real cover sizes."
				childrenLayout="below"
			>
				<Dropdown rgOptions={list.map((c) => ({ data: c.id, label: `${c.name} (${c.count})` }))} selectedOption={coll} onChange={(o: any) => set({ ...s, bulkCollection: o.data })} disabled={p.running} />
			</Field>
			<Field label="What to change" childrenLayout="below">
				<div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6, width: '100%' }}>
					{KINDS.filter((k) => STEAM_KINDS.includes(k.kind)).map((k) => (
						<div key={k.kind} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '6px 10px', borderRadius: 6, background: TILE }}>
							<span>{k.name}</span>
							<Toggle value={s.bulkKinds.includes(k.kind)} disabled={p.running} onChange={(v) => toggleKind(k.kind, v)} />
						</div>
					))}
				</div>
			</Field>
			<Field label="Leave my own artwork alone" description="Skip a picture when the game already has a custom one of that kind." childrenLayout="inline">
				<Toggle value={s.skipCustom} disabled={p.running} onChange={(v) => set({ ...s, skipCustom: v })} />
			</Field>
			{s.excluded.length > 0 && (
				<Field label={`Skipped games (${s.excluded.length})`} description="Left alone by every run. Set per game in its artwork window (Skip in collection runs)." childrenLayout="inline">
					<DialogButton style={btn} disabled={p.running} onClick={() => set({ ...s, excluded: [] })}>
						Clear list
					</DialogButton>
				</Field>
			)}
			<Field label="Prefer animated" description="Take a moving picture when the game has one." childrenLayout="inline">
				<Toggle value={s.preferAnimated} disabled={p.running || !s.animated} onChange={(v) => set({ ...s, preferAnimated: v })} />
			</Field>
			<Field label={p.running ? `Working on ${p.collection}` : 'Start'} childrenLayout="below">
				<div style={{ width: '100%' }}>
					{p.running || p.finishedAt ? (
						<div style={{ marginBottom: 10 }}>
							<div style={{ height: 8, borderRadius: 4, background: TILE, overflow: 'hidden' }}>
								<div style={{ width: `${pct}%`, height: '100%', background: ACCENT, transition: 'width .3s' }} />
							</div>
							<div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 6, marginTop: 8, textAlign: 'center', fontSize: 12 }}>
								{(
									[
										['Changed', p.changed],
										['Skipped', p.skipped],
										['Not on SGDB', p.notFound],
										['No art', p.noArt],
										['Failed', p.failed],
									] as [string, number][]
								).map(([l, n]) => (
									<div key={l} style={{ padding: '6px 0', borderRadius: 6, background: TILE }}>
										<div style={{ fontSize: 16, color: STRONG }}>{n}</div>
										<div style={{ opacity: 0.6 }}>{l}</div>
									</div>
								))}
							</div>
							<div style={note}>
								{p.running
									? p.stopping
										? `Stopping after ${p.current}…`
										: `${p.done} of ${p.total} · ${p.current}`
									: `${p.stopped ? 'Stopped' : 'Finished'} ${when(p.finishedAt!)}: ${p.done} of ${p.total} games looked at.`}
							</div>
							{p.error && <div style={{ ...note, opacity: 1, color: BAD }}>{p.error}</div>}
						</div>
					) : null}
					<div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6 }}>
						{p.running ? (
							<DialogButton style={{ ...btn, ...off(p.stopping) }} disabled={p.stopping} onClick={stopBulk}>
								{p.stopping ? 'Stopping…' : 'Stop'}
							</DialogButton>
						) : confirm ? (
							<DialogButton
								style={{ ...btn, outline: `1px solid ${ACCENT}` }}
								onClick={() => {
									setConfirm(false);
									setUndoMsg('');
									if (coll) runBulk(coll, s.bulkKinds);
								}}
							>
								Yes, change {coll ? countOf(coll) : 0} games
							</DialogButton>
						) : (
							<DialogButton style={{ ...btn, ...off(!coll || !s.bulkKinds.length || !getKeyHint() || busy) }} disabled={!coll || !s.bulkKinds.length || !getKeyHint() || busy} onClick={() => setConfirm(true)}>
								Start
							</DialogButton>
						)}
						<DialogButton
							style={{ ...btn, ...off(!last || busy) }}
							disabled={!last || busy}
							title={last ? `${last.count} change${last.count === 1 ? '' : 's'} can be undone` : 'Nothing to undo'}
							onClick={async () => {
								if (!last || undoingRun()) return;
								setConfirm(false);
								setUndoMsg('Undoing…');
								const n = await undoRun(last.run);
								setUndoMsg(`Undid ${n} change${n === 1 ? '' : 's'} from this run.`);
							}}
						>
							{busy ? 'Undoing…' : last && p.run !== last.run ? 'Undo the last run' : 'Undo this run'}
						</DialogButton>
					</div>
					{confirm && !p.running && <div style={{ ...note, opacity: 1, color: WARN }}>Click again to start. You can stop at any time, and undo the whole run afterwards.</div>}
					{undoMsg && <div style={{ ...note, opacity: 1, color: GOOD }}>{undoMsg}</div>}
				</div>
			</Field>
			<div style={note}>It runs in the background, one game at a time, so you can close this window. A copy of every custom picture it replaces is kept, so you can undo it later.</div>
		</div>
	);
}

// ---------------------------------------------------------------- Recent changes

const PAGE = 30;
function History({ setMsg }: { setMsg: (m: string) => void }) {
	useTick();
	const [shown, setShown] = useState(PAGE);
	const [info, setInfo] = useState<{ size: number; files: number }>();
	useEffect(() => {
		loadHistory();
		backend
			.sgBackupInfo()
			.then((r: any) => setInfo(typeof r === 'string' ? JSON.parse(r || '{}') : r))
			.catch(() => {});
	}, [getHistory().length]);
	const list = [...getHistory()].reverse();
	return (
		<div>
			{!historySaved() && <div style={{ ...note, opacity: 1, color: BAD }}>The change history couldn't be saved to disk. Changes still work, but may be forgotten when Steam restarts.</div>}
			{!list.length && <div style={{ ...note, opacity: 0.8 }}>No changes yet. Open a game in the Library and use its Artwork button.</div>}
			{list.slice(0, shown).map((c, i) => (
				<div key={`${c.at}-${i}`} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: LINE, opacity: c.undone || c.to === 'failed' ? 0.5 : 1 }}>
					<div style={{ width: 46, height: 46, flex: 'none', borderRadius: 4, overflow: 'hidden', background: TILE, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10 }}>
						{c.thumb && !/\.webm/i.test(c.thumb) ? <img src={c.thumb} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : c.to === 'steam' ? 'Steam' : c.to === 'undo' ? '↶' : '•'}
					</div>
					<div style={{ flex: 1, minWidth: 0 }}>
						<div style={{ color: STRONG, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{appName(c.appid)}</div>
						<div style={{ fontSize: 11.5, opacity: 0.6 }}>
							{kindInfo(c.kind).name} ·{' '}
							{c.to === 'steam' ? "back to Steam's own" : c.to === 'undo' ? 'undid a change' : c.to === 'redo' ? 'redid a change' : c.to === 'failed' ? "Steam refused the new picture, Undo puts the old one back" : c.to === 'file' ? 'picture from your PC' : c.to === 'preset' ? 'from a backup' : c.run ? 'SteamGridDB picture (run)' : 'SteamGridDB picture'} · {when(c.at)}
							{c.undone ? ' · undone' : ''}
						</div>
					</div>
					<DialogButton style={{ ...btn, width: 72, padding: 0 }} onClick={() => openGame(c.appid)}>
						Open
					</DialogButton>
					{c.to === 'undo' ? (
						<DialogButton
							style={{ ...btn, width: 72, padding: 0, ...off(!canRedo(c)) }}
							disabled={!canRedo(c)}
							title={canRedo(c) ? '' : c.undone ? 'Already redone' : 'The artwork changed again since this undo'}
							onClick={async () => {
								const ok = await redo(c);
								setMsg(ok ? `Redone: ${kindInfo(c.kind).name} of ${appName(c.appid)}.` : lastFailure() === 'missing' ? "Couldn't redo: the saved copy is gone." : "Couldn't redo. Nothing was changed.");
							}}
						>
							Redo
						</DialogButton>
					) : (
						<DialogButton
							style={{ ...btn, width: 72, padding: 0, ...off(!canUndo(c)) }}
							disabled={!canUndo(c)}
							title={canUndo(c) ? '' : c.undone ? 'Already undone' : "Undo the newer change of this game's artwork first"}
							onClick={async () => {
								const ok = await undo(c);
								setMsg(ok ? `Undone: ${kindInfo(c.kind).name} of ${appName(c.appid)}.` : lastFailure() === 'missing' ? "Couldn't undo: the saved copy is gone." : "Couldn't undo. Nothing was changed.");
							}}
						>
							Undo
						</DialogButton>
					)}
				</div>
			))}
			{list.length > shown && (
				<DialogButton style={{ ...btn, width: '100%', marginTop: 8 }} onClick={() => setShown(shown + PAGE)}>
					Show more ({list.length - shown} left)
				</DialogButton>
			)}
			<div style={note}>
				The last 1000 changes are kept, with a copy of each custom picture they replaced (in the Steam folder, millennium-steamgrid/backups
				{Number.isFinite(info?.size) && info ? `: ${info.files} files, ${(info.size / 1048576).toFixed(1)} MB` : ''}). Undo puts back exactly what was there before.
			</div>
		</div>
	);
}

// ---------------------------------------------------------------- the page

type Tab = 'setup' | 'bulk' | 'history' | 'backups';

const fmtSize = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const BACKUP_ERR: Record<string, string> = {
	none: 'There is no custom artwork to back up yet.',
	read: "Steam's artwork folder couldn't be read.",
	copy: "Some pictures couldn't be copied, so no backup was made.",
	write: "The backup couldn't be saved.",
	account: "Couldn't tell which Steam account is signed in.",
};

/** Whole-artwork backups: save every custom picture under a name, and put a saved set back later (one undoable run). */
function Backups({ setMsg }: { setMsg: (m: string) => void }) {
	useTick();
	const [list, setList] = useState<Preset[]>();
	const [name, setName] = useState('');
	const [busy, setBusy] = useState('');
	const [step, setStep] = useState('');
	const [sure, setSure] = useState<{ id: string; what: 'restore' | 'delete' }>();
	const lastRun = lastRestoreRun();
	// a list that couldn't be read is not "No backups yet." (the backups are still on disk)
	const reload = () =>
		listPresets().then((l) => {
			setList((old) => l ?? old ?? []);
			if (!l) setMsg("Couldn't read the backups folder. Try again.");
		});
	useEffect(() => {
		reload();
	}, []);
	const save = async () => {
		setBusy('save');
		const nm = name.trim() || `Backup ${new Date().toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}`;
		const r = await savePreset(nm);
		setBusy('');
		if (r.ok) {
			setName('');
			setMsg(`Saved "${nm}" (${r.count} picture${r.count === 1 ? '' : 's'}).`);
		} else setMsg(BACKUP_ERR[r.error ?? ''] ?? "Couldn't make the backup.");
		reload();
	};
	const restore = async (p: Preset) => {
		setSure(undefined);
		setBusy(p.id);
		setStep('Starting…');
		const r = await restorePreset(p, (d, t) => setStep(`${d} of ${t}`));
		setBusy('');
		setStep('');
		if (r.busy) setMsg('Busy with another run. Try again when it is done.');
		else if (!r.saved) setMsg("Couldn't save a copy of your artwork as it is now, so nothing was changed.");
		else
			setMsg(
				`Restored "${p.name}": ${r.changed} change${r.changed === 1 ? '' : 's'}${r.same ? `, ${r.same} already the same` : ''}${r.skipped ? `, ${r.skipped} games no longer in your library` : ''}${r.failed ? `, ${r.failed} failed (other pictures were left as they were)` : ''}. Your artwork from before is saved as an automatic backup${r.changed ? ', and Undo restore takes it all back' : ''}.`,
			);
		reload();
	};
	const remove = async (p: Preset) => {
		setSure(undefined);
		const ok = await deletePreset(p.id);
		setMsg(ok ? `Deleted "${p.name}".` : "Couldn't delete it.");
		reload();
	};
	const working = !!busy || restoringPreset() || undoingRun() || !!currentJob() || progress().running;
	const me = accountId();
	const games = (p: Preset) => new Set(p.files.map((f) => f.appid)).size;
	return (
		<div>
			<Field label="Back up now" description="Copies every custom picture of this Steam account (covers, backgrounds, logos, wide covers, icons). Your own backups are kept until you delete them." childrenLayout="below">
				<div style={{ display: 'flex', gap: 6, width: '100%' }}>
					<input className="vk-in" style={{ flex: 1 }} aria-label="Name (optional)" value={name} maxLength={80} placeholder="Name (optional)" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !working && save()} />
					<DialogButton style={{ ...btn, ...off(working) }} disabled={working} onClick={save}>
						{busy === 'save' ? 'Saving…' : 'Save'}
					</DialogButton>
				</div>
			</Field>
			{lastRun && !working && (
				<Field label="Undo restore" description="Puts every picture back as it was before the restore." childrenLayout="inline">
					<DialogButton
						style={btn}
						onClick={async () => {
							const n = await undoRun(lastRun.run);
							setMsg(n ? `Undid the restore of "${lastRun.name}" (${n}).` : "Couldn't undo it.");
						}}
					>
						Undo restore
					</DialogButton>
				</Field>
			)}
			{list === undefined && <div style={{ ...note }}>Loading…</div>}
			{list && !list.length && <div style={{ ...note, opacity: 0.8 }}>No backups yet.</div>}
			{list?.map((p) => (
				<div key={p.id} style={{ padding: '8px 0', borderBottom: LINE }}>
					<div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
						<div style={{ flex: 1, minWidth: 0 }}>
							<div style={{ color: STRONG, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={p.name}>
								{p.name}
							</div>
							<div style={{ fontSize: 11.5, opacity: 0.6 }}>
								{when(p.at)} · {games(p)} game{games(p) === 1 ? '' : 's'} · {p.files.length} pictures · {fmtSize(p.size)}
								{p.auto ? ' · automatic' : ''}
								{p.account && me && p.account !== me ? ' · another Steam account' : ''}
								{busy === p.id && step ? ` · ${step}` : ''}
							</div>
						</div>
					</div>
					<div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 6 }}>
						{sure?.id === p.id ? (
							<>
								<DialogButton style={{ ...btn, color: sure.what === 'delete' ? BAD : undefined, ...off(working) }} disabled={working} onClick={() => (sure.what === 'restore' ? restore(p) : remove(p))}>
									{sure.what === 'restore' ? 'Yes, restore' : 'Yes, delete'}
								</DialogButton>
								<DialogButton style={btn} onClick={() => setSure(undefined)}>
									Cancel
								</DialogButton>
							</>
						) : (
							<>
								<DialogButton style={{ ...btn, ...off(working) }} disabled={working} title="Make your artwork look exactly like this backup (a copy of how it is now is saved first)" onClick={() => setSure({ id: p.id, what: 'restore' })}>
									Restore
								</DialogButton>
								<DialogButton style={{ ...btn, ...off(working) }} disabled={working} onClick={() => setSure({ id: p.id, what: 'delete' })}>
									Delete
								</DialogButton>
							</>
						)}
					</div>
				</div>
			))}
			<div style={note}>Backups live in Steam\millennium-steamgrid\presets. Restoring also puts back games' icons; other custom pictures not in the backup go back to Steam's own.</div>
		</div>
	);
}

const SettingsPage = () => {
	const [s, setS] = useState<Settings>();
	const [tab, setTab] = useState<Tab>('setup');
	const [msg, setMsg] = useState('');
	useEffect(() => {
		Promise.all([loadSettings(), refreshKey(), customKinds()]).then(() => setS(getSettings()));
		return onChange(() => setS(getSettings()));
	}, []);
	if (!s) return <div style={{ opacity: 0.7 }}>Loading…</div>;
	const set = (n: Settings) => {
		setS(n);
		saveSettings(n);
		setMsg(settingsLoaded() ? 'Saved.' : "The settings file couldn't be read, so this change isn't saved yet.");
	};
	const tabs: [Tab, string][] = [
		['setup', 'Setup'],
		['bulk', 'Whole collections'],
		['history', 'Recent changes'],
		['backups', 'Backups'],
	];
	return (
		<div>
			<Tabs tabs={tabs} value={tab} onChange={(id) => { setTab(id); setMsg(''); }} />
			{!getKeyHint() && (tab === 'bulk' || tab === 'history') && (
				<div className="sls-note warn">
					<span className="t">Add your free SteamGridDB API key on the Setup tab to use SteamGridDB pictures.</span>
				</div>
			)}
			{tab === 'setup' && <Setup s={s} set={set} setMsg={setMsg} />}
			{tab === 'bulk' && <Bulk s={s} set={set} />}
			{tab === 'history' && <History setMsg={setMsg} />}
			{tab === 'backups' && <Backups setMsg={setMsg} />}
			<div style={note}>To change one game, open it in the Library and click Artwork on its header picture{s.dblclick ? ' (or double-click the picture)' : ''}.</div>
			<Msg text={msg} />
		</div>
	);
};

/** This feature's settings, shown in the Vaporkit settings window. */
export const Page = SettingsPage;

/** the feature is switched on (false again after stopFeature, also while startFeature is still loading) */
let featureOn = false;

/** Called once when the feature is on (and Easy SteamGrid is not), and again when it is switched back on. */
export function startFeature() {
	featureOn = true;
	loadSettings()
		.then(async (s) => {
			// first start: reuse the API key you already gave Easy SteamGrid on this PC (its game matches are not
			// taken over: it saved every automatic match too, and ours are found again by name and Steam id)
			if (!s.imported && settingsLoaded()) {
				await importEasyGridKey();
				await saveSettings({ ...getSettings(), imported: true });
			} else await refreshKey();
			// switched off again while this was loading
			if (!featureOn) return;
			startLibrary();
			startMenu();
			startShelf();
			startHero();
		})
		.catch((e) => console.warn('[SteamGrid Artwork] start failed', e));
}

/**
 * Called when the feature is switched off in the Suite: everything it added to Steam goes, without a restart.
 * The "SteamGrid art" collection is removed (the setting is kept, so it is made again when the feature is
 * turned back on), the shelf menu and the header picture are Steam's own size again, the Artwork button and
 * the right-click items are gone, and a collection run stops. Artwork already changed stays, with its history.
 * Safe to call more than once, and before startFeature has finished.
 */
export function stopFeature(): void {
	featureOn = false;
	const each: (() => void)[] = [stopBulk, stopMenu, stopLibrary, stopHero, stopShelf];
	for (const f of each) {
		try {
			f();
		} catch (e) {
			console.warn('[SteamGrid Artwork] stop', e);
		}
	}
}

/** Open the picker for a game (used by other parts of the suite). */
export const openArtwork = (appid: number) => import('./picker').then((m) => m.openPicker(appid, 0));
