import { mine } from '../../../frontend/suite/account';
import { ConfirmButton, DialogButton, Dropdown, Field, Msg, Tabs, TextField, Toggle } from '../../../frontend/suite/ui';
import { createElement, useEffect, useMemo, useState } from 'react';
import { DEFAULT_SETTINGS, LABEL_MAX, PLACEMENTS, Settings, TAB_DEFAULTS } from '../shared/settings';
import * as store from './store';
import { allNotes, deleteNote, exportText, flush, getSettings, loadNotes, loadSettings, onNotesChange, reloadNotes, saveSettings } from './store';
import { panelStarted, startPanel } from './panel';
import { blockedByOld } from '../../../frontend/suite/state';
import { AppearanceSettings } from './appearanceSettings';
import { Attrs, H, MD_CSS, parse, render, safeUrl } from './markdown';

// Settings menu (Millennium sidebar). The notes panel itself is in panel.ts.

const W = window as any;
const opt = (data: any, label: string) => ({ data, label });
const ACCENT = '#67c1f5';
const note: React.CSSProperties = { opacity: 0.6, fontSize: 12, marginTop: 10, marginBottom: 12, lineHeight: 1.5 };
const btn: React.CSSProperties = { width: 'auto', minWidth: 0 };
const rowBtn: React.CSSProperties = { ...btn, minWidth: 64, padding: '4px 8px' };

const when = (t: number) => {
	const d = Date.now() - t;
	if (d < 60000) return 'just now';
	if (d < 3600000) return `${Math.round(d / 60000)} min ago`;
	if (d < 86400000) return `${Math.round(d / 3600000)} h ago`;
	return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

const openGame = (appid: number) => W.SteamClient?.URL?.ExecuteSteamURL?.(`steam://nav/games/details/${appid}`);

const PAGE = 40;

// the same formatted view as the Library panel (read-only here; React escapes all text)
const openUrl = (url: string) => {
	const u = safeUrl(url);
	if (u) W.SteamClient?.URL?.ExecuteSteamURL?.(`steam://openurl_external/${u}`);
};
let mdKey = 0;
const reactH: H<React.ReactNode> = (tag: string, a: Attrs | null, kids: React.ReactNode[]) => {
	const props: Record<string, unknown> = { key: mdKey++ };
	if (a) {
		props.className = a.class;
		if (a.dir) props.dir = a.dir;
		if (a.title) props.title = a.title;
		if (a.role) props.role = a.role;
		if (a['aria-checked']) props['aria-checked'] = a['aria-checked'];
		const url = a['data-url'];
		if (url) props.onClick = () => openUrl(url);
	}
	return createElement(tag, props, ...kids);
};
// the preview follows the colours of the window around it; these are used only where that window sets none
const MD_FALLBACK: Record<string, string> = { text: '#dcdedf', strong: '#fff', muted: '#ffffff99', line: '#ffffff1f', hover: '#ffffff14', accent: ACCENT, 'accent-ink': '#0e141b', 'accent-soft': '#67c1f533', 'radius-sm': '3px' };
const MD_STYLE = `${MD_CSS('.sqn-md').replace(/var\(--sph-([a-z-]+)\)/g, (m, k) => (MD_FALLBACK[k] ? `var(--sph-${k},${MD_FALLBACK[k]})` : m))}
.sqn-md .qn-view{display:block;cursor:default;background:transparent;border:0;padding:0;max-height:160px}`;
const NoteView = ({ text }: { text: string }) => {
	// parse and build only when this note's text changes, not on every keystroke in the search box
	const body = useMemo(() => {
		mdKey = 0;
		return render(parse(text), reactH);
	}, [text]);
	return (
		<div className="sqn-md">
			<div className="qn-view">{body}</div>
		</div>
	);
};

const NotesList = ({ s, setMsg }: { s: Settings; setMsg: (m: string) => void }) => {
	const [, force] = useState(0);
	const [q, setQ] = useState('');
	const [shown, setShown] = useState(PAGE);
	const [confirm, setConfirm] = useState<number>();
	const [open, setOpen] = useState<number>();
	useEffect(() => {
		const off = onNotesChange(() => force((n) => n + 1));
		return () => {
			off();
		};
	}, []);
	const query = q.trim().toLowerCase();
	const ver = store.version;
	const list = useMemo(
		() =>
			allNotes()
				.filter((n) => !query || n.name.toLowerCase().includes(query) || Object.values(n.tabs).some((t) => t?.toLowerCase().includes(query)))
				.sort((a, b) => b.updated - a.updated),
		[ver, query],
	);
	const label = (id: string) => s.tabs.find((t) => t.id === id)?.label ?? id;
	// the old separate plugin is still running and saves the same file from its own copy: deleting here would undo its changes
	const oldOn = blockedByOld('notes');
	return (
		<div>
			{s.formatted && <style>{MD_STYLE}</style>}
			<Field label="Search your notes" description="Matches game names and the text of every note." childrenLayout="below">
				<div style={{ width: '100%' }}>
					<TextField value={q} onChange={(e: any) => setQ(e?.target?.value ?? '')} />
				</div>
			</Field>
			{!store.isLoaded() && <div style={{ ...note, opacity: 1, color: 'var(--sph-bad,#ff7b7b)' }}>Your notes could not be loaded yet, so nothing was changed. Quick Notes keeps trying.</div>}
			{store.isLoaded() && store.restoredThisSession() && <div style={{ ...note, opacity: 1, color: 'var(--sph-mid,#f5c542)' }}>{store.startedFresh() ? 'notes.json was damaged and there was no copy to load, so notes started empty. The old file is kept as notes.unread-….json in the same folder.' : 'notes.json could not be read when Steam started, so your notes were loaded from the last backup. The unread file is kept as notes.unread-….json in the same folder.'}</div>}
			{store.isLoaded() && oldOn && !!list.length && <div style={note}>Turn off the old Quick Notes plugin and restart Steam to delete notes here.</div>}
			{store.isLoaded() && !list.length && <div style={{ ...note, opacity: 0.7 }}>{query ? 'Nothing matches.' : 'No notes yet. Open a game in your Library and write in the Notes panel.'}</div>}
			{list.slice(0, shown).map((n) => {
				const filled = TAB_DEFAULTS.filter((t) => n.tabs[t.id]?.trim());
				const isOpen = open === n.appid;
				return (
					<div key={n.appid} style={{ padding: '8px 0', borderBottom: '1px solid var(--sph-line,#ffffff12)' }}>
						<div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
							<div style={{ flex: 1, minWidth: 0, cursor: 'pointer' }} onClick={() => setOpen(isOpen ? undefined : n.appid)}>
								<div style={{ overflowWrap: 'anywhere', color: 'var(--sph-strong,#fff)' }}>
									<span style={{ display: 'inline-block', width: 12, opacity: 0.6, fontSize: 10 }}>{isOpen ? '▼' : '▶'}</span>
									{n.name}
								</div>
								<div style={{ fontSize: 11, opacity: 0.6, marginLeft: 12 }}>
									{filled.map((t) => label(t.id)).join(' · ')} · {when(n.updated)}
								</div>
							</div>
							<DialogButton style={rowBtn} onClick={() => openGame(n.appid)}>
								Open
							</DialogButton>
							{!store.isLoaded() || oldOn ? null : confirm === n.appid ? (
								<DialogButton
									style={{ ...rowBtn, color: 'var(--sph-bad,#ff7b7b)' }}
									onClick={() => {
										setConfirm(undefined);
										deleteNote(n.appid)
											.catch(() => false)
											.then((ok) => setMsg(ok ? `Deleted the notes for ${n.name}.` : "Couldn't keep a copy of the notes first, so nothing was deleted. Try again in a moment."));
									}}
								>
									Sure?
								</DialogButton>
							) : (
								<DialogButton style={rowBtn} onClick={() => setConfirm(n.appid)}>
									Delete
								</DialogButton>
							)}
						</div>
						{isOpen && (
							<div style={{ margin: '6px 0 2px 12px', fontSize: 12 }}>
								{filled.map((t) => (
									<div key={t.id} style={{ marginBottom: 6 }}>
										<div style={{ opacity: 0.6, textTransform: 'uppercase', fontSize: 10, letterSpacing: 1 }}>{label(t.id)}</div>
										{s.formatted ? <NoteView text={n.tabs[t.id] ?? ''} /> : <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxHeight: 160, overflow: 'auto' }}>{n.tabs[t.id]}</div>}
									</div>
								))}
							</div>
						)}
					</div>
				);
			})}
			{list.length > shown && (
				<DialogButton style={{ width: 'auto', marginTop: 8 }} onClick={() => setShown(shown + PAGE)}>
					Show more ({list.length - shown} left)
				</DialogButton>
			)}
			<div style={{ height: 12 }} />
			<Field label="Maintenance" description="Export saves every note as a plain text file you can keep or share." childrenLayout="below">
				<DialogButton
					style={{ width: 'auto' }}
					disabled={!store.isLoaded()}
					onClick={async () => {
						await flush();
						const path = await mine(() => backend.notesExport(exportText(s))).catch(() => '');
						setMsg(path ? `Saved to ${path}` : 'Could not write the file.');
					}}
				>
					Export to a text file
				</DialogButton>
			</Field>
			<div style={note}>Notes stay on this PC only, in the Steam folder (millennium-quick-notes). The last 3 sessions and the last 5 deleted notes are kept there as backups.</div>
		</div>
	);
};

/** A tab still under its first name shows that as a hint (in Vaporkit's language), not as typed text. */
const first = (id: string) => DEFAULT_SETTINGS.tabs.find((t) => t.id === id)?.label ?? '';
const own = (t: { id: string; label: string }) => (t.label === first(t.id) ? '' : t.label);

const PanelSettings = ({ s, set }: { s: Settings; set: (n: Settings) => void }) => {
	const [labels, setLabels] = useState(s.tabs.map(own));
	return (
		<div>
			<Field label="Where to show the notes" description="On a game's page in the Library. If the right column can't be found, it falls back to a button on the header image." childrenLayout="below">
				<Dropdown rgOptions={PLACEMENTS.map(([id, l]) => opt(id, l))} selectedOption={s.placement} onChange={(o: any) => set({ ...s, placement: o.data })} />
			</Field>
			<Field label="Text box height" childrenLayout="below">
				<Dropdown rgOptions={[3, 5, 8, 12].map((n) => opt(n, `${n} lines`))} selectedOption={s.lines} onChange={(o: any) => set({ ...s, lines: o.data })} />
			</Field>
			<Field label="Fold the panel" description="Show only the Notes title. Same as clicking the panel's title, which is remembered." childrenLayout="inline">
				<Toggle value={s.collapsed} onChange={(v) => set({ ...s, collapsed: v })} />
			</Field>
			<Field label="Show formatting" description="Shows **bold**, *italic*, # headings, - lists, - [ ] checkboxes and links in your notes. Click a note to edit its text; checkboxes tick with a click. Off: plain text box." childrenLayout="inline">
				<Toggle value={s.formatted} onChange={(v) => set({ ...s, formatted: v })} />
			</Field>
			<Field label="Remember the last tab for each game" description="Off: open on the first tab that has text." childrenLayout="inline">
				<Toggle value={s.rememberTab} onChange={(v) => set({ ...s, rememberTab: v })} />
			</Field>
			<Field label="Tabs" description="Turn tabs on or off and rename them (up to 12 letters). Notes in a hidden tab are kept." childrenLayout="below">
				<div>
					{s.tabs.map((t, i) => (
						<div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', borderBottom: '1px solid var(--sph-line,#ffffff12)' }}>
							<Toggle
								value={t.on}
								disabled={t.on && s.tabs.filter((x) => x.on).length === 1}
								onChange={(v) => set({ ...s, tabs: s.tabs.map((x) => (x.id === t.id ? { ...x, on: v } : x)) })}
							/>
							<div style={{ flex: 1, opacity: t.on ? 1 : 0.5 }}>
								<TextField
									value={labels[i]}
									placeholder={first(t.id)}
									label={first(t.id)}
									onChange={(e: any) => {
										const v = String(e?.target?.value ?? '').slice(0, LABEL_MAX);
										const next = [...labels];
										next[i] = v;
										setLabels(next);
										set({ ...s, tabs: s.tabs.map((x) => (x.id === t.id ? { ...x, label: v.trim() ? v : first(t.id) } : x)) });
									}}
								/>
							</div>
						</div>
					))}
				</div>
			</Field>
			<Field label="Maintenance" description="Put these settings back to how they came." childrenLayout="below">
				<ConfirmButton
					style={{ width: 'auto' }}
					onClick={() => {
						set({ ...DEFAULT_SETTINGS, theme: s.theme, matchSph: s.matchSph });
						setLabels(DEFAULT_SETTINGS.tabs.map(own));
					}}
				>
					Reset settings
				</ConfirmButton>
			</Field>
		</div>
	);
};

type Tab = 'notes' | 'panel' | 'look';

const SettingsPage = () => {
	const [s, setS] = useState<Settings>();
	const [tab, setTab] = useState<Tab>('notes');
	const [msg, setMsg] = useState('');
	useEffect(() => {
		// show the page as soon as settings are in; the notes list fills in when the notes load
		Promise.all([loadSettings(), store.loadSph(true)]).then(() => setS(getSettings()));
		// the panel keeps the shared copy fresh while it runs; without it (feature off or waiting) read the file again
		if (panelStarted) loadNotes();
		else reloadNotes();
		// the fold arrow on the panel changes settings too: stay in step with it
		const off = store.onSettingsChange(() => setS(getSettings()));
		const off2 = onNotesChange((src) => src === 'load' && setS(getSettings()));
		return () => {
			off();
			off2();
		};
	}, []);
	if (!s) return <div style={{ opacity: 0.7 }}>Loading…</div>;
	const set = (n: Settings) => {
		setS(n);
		saveSettings(n);
		setMsg(store.settingsLoadedOk() ? 'Saved. The Library updates within a second.' : "The settings file couldn't be read, so this change isn't saved yet. Quick Notes keeps trying.");
	};
	const tabs: [Tab, string][] = [
		['notes', 'Notes'],
		['panel', 'Panel'],
		['look', 'Colours & look'],
	];
	return (
		<div>
			<Tabs tabs={tabs} value={tab} onChange={(id) => { setTab(id); setMsg(''); }} />
			{tab === 'notes' && <NotesList s={s} setMsg={setMsg} />}
			{tab === 'panel' && <PanelSettings s={s} set={set} />}
			{tab === 'look' && <AppearanceSettings s={s} set={set} />}
			<Msg text={msg} />
		</div>
	);
};

/** This feature's settings, shown in the Vaporkit settings window. */
export const Page = SettingsPage;

/** Called once when the feature is on (and its old separate plugin is not). */
export function startFeature() {
	startPanel().catch((e) => console.warn('[Quick Notes] start failed', e));
}
