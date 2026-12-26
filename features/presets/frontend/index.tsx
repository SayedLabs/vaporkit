// Profile Presets: its page in the Vaporkit settings window. The presets themselves are used on
// your profile pages (features/presets/webview); nothing of this feature runs in the Steam client itself.
import { DialogButton, Dropdown, Field, Msg, Section, Toggle } from '../../../frontend/suite/ui';
import { useEffect, useState } from 'react';
import { be } from '../../price/shared/net';
import { describe, KEEP_CHOICES, PARTS, PpSettings, Preset } from '../shared/model';
import * as store from '../shared/store';

const W = window as any;
const opt = (data: any, label: string) => ({ data, label });
const note: React.CSSProperties = { opacity: 0.65, fontSize: 12, marginTop: 10, marginBottom: 12, lineHeight: 1.5 };
const ACCENT = 'var(--sph-accent,#1a9fff)';

const openUrl = (url: string) => {
	try {
		W.SteamClient?.URL?.ExecuteSteamURL?.(`steam://openurl/${url}`);
	} catch {}
};

const when = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** The signed-in account: asked from the Steam client itself; only if that fails, the last account that signed in on this PC. */
async function steamId(): Promise<string> {
	try {
		const u = W.App?.m_CurrentUser;
		const live = String(u?.strSteamID || u?.steamid || '');
		if (/^\d{17}$/.test(live)) return live;
	} catch {}
	const r = await be.getSteamId().catch(() => '');
	const s = typeof r === 'string' ? r.replace(/^id:/, '') : '';
	return /^\d{17}$/.test(s) ? s : '';
}

const List = ({ sid }: { sid: string }) => {
	const [all, setAll] = useState<Preset[] | undefined | null>(null);
	const [confirm, setConfirm] = useState('');
	const [err, setErr] = useState('');
	const load = () => store.list(sid).then(setAll);
	useEffect(() => {
		load();
	}, [sid]);
	if (all === null) return <div style={{ opacity: 0.7 }}>Loading…</div>;
	if (!all) return <div style={{ color: 'var(--sph-bad,#ff7b7b)' }}>Your presets could not be read just now.</div>;
	const user = all.filter((p) => p.kind === 'user');
	const autoList = all.filter((p) => p.kind === 'auto');
	const autos = autoList.length;
	return (
		<div>
			<div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
				{[
					[user.length, 'saved presets'],
					[autos, 'automatic backups'],
				].map(([n, l]) => (
					<div key={l as string} style={{ padding: '12px 14px', borderRadius: 8, background: 'var(--sph-panel,rgba(255,255,255,.04))', border: '1px solid var(--sph-line,rgba(255,255,255,.09))' }}>
						<b style={{ display: 'block', fontSize: 22, color: 'var(--sph-strong,#fff)', fontWeight: 600 }}>{n}</b>
						<span style={{ opacity: 0.7 }}>{l}</span>
					</div>
				))}
			</div>
			{user.map((p) => (
				<div key={p.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: 8, alignItems: 'center', padding: '8px 0', borderBottom: '1px solid var(--sph-line,rgba(255,255,255,.08))' }}>
					<div style={{ minWidth: 0 }}>
						<div data-no-i18n="name" style={{ color: 'var(--sph-strong,#fff)', overflowWrap: 'anywhere' }}>
							{p.name}
						</div>
						<div style={{ fontSize: 11, opacity: 0.6 }}>
							{describe(p)} · {when(p.savedAt)}
						</div>
					</div>
					{confirm === p.id ? (
						<DialogButton
							style={{ width: 'auto', minWidth: 70, padding: '2px 10px', color: 'var(--sph-bad,#ff5a5a)' }}
							onClick={async () => {
								const ok = await store.remove(sid, p.id);
								setConfirm('');
								setErr(ok ? '' : `Could not delete “${p.name}”.`);
								load();
							}}
						>
							Sure?
						</DialogButton>
					) : (
						<DialogButton style={{ width: 'auto', minWidth: 70, padding: '2px 10px' }} onClick={() => setConfirm(p.id)}>
							Delete
						</DialogButton>
					)}
				</div>
			))}
			{!user.length && <div style={note}>No presets yet. Open your profile editor and use Profile Presets in its menu.</div>}
			{err && <div style={{ color: 'var(--sph-bad,#ff5a5a)', paddingTop: 8 }}>{err}</div>}
			{autos > 0 && (
				<div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: 8, alignItems: 'center', paddingTop: 12 }}>
					<span style={{ opacity: 0.7 }}>Automatic backups are made each time you apply a preset.</span>
					<DialogButton
						style={{ width: 'auto', minWidth: 70, padding: '2px 10px', color: confirm === '*auto' ? 'var(--sph-bad,#ff5a5a)' : undefined }}
						onClick={async () => {
							if (confirm !== '*auto') return setConfirm('*auto');
							setConfirm('');
							const done = await Promise.all(autoList.map((p) => store.remove(sid, p.id, false)));
							setErr(done.every(Boolean) ? '' : 'Some backups could not be deleted.');
							load();
						}}
					>
						{confirm === '*auto' ? 'Sure?' : 'Clear backups'}
					</DialogButton>
				</div>
			)}
		</div>
	);
};

let queue: Promise<unknown> = Promise.resolve();

const SettingsPage = () => {
	const [s, setS] = useState<PpSettings>();
	const [ok, setOk] = useState(true);
	const [sid, setSid] = useState<string>();
	const [msg, setMsg] = useState('');
	useEffect(() => {
		store.loadSettings().then((r) => {
			setS(r.s);
			setOk(r.ok);
		});
		steamId().then(setSid);
	}, []);
	if (!s) return <div style={{ opacity: 0.7 }}>Loading…</div>;
	// only the changed keys are written on top of the saved file (the profile pages save the sort order)
	const set = async (patch: Partial<PpSettings>) => {
		setS((cur) => (cur ? { ...cur, ...patch } : cur));
		if (!ok) return setMsg("The settings file couldn't be read, so this change isn't saved. Restart Steam to try again.");
		// one save at a time, each on top of the last, so quick clicks never undo each other
		const done = await (queue = queue.then(() => store.patchSettings(patch)).then((r) => !!r, () => false));
		setMsg(done ? 'Saved. Profile pages pick it up the next time they open.' : 'Could not save the settings.');
	};
	const tog = (k: keyof PpSettings) => (v: boolean) => set({ [k]: v } as Partial<PpSettings>);
	return (
		<div>
			<div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 14 }}>
				<DialogButton style={{ width: 'auto' }} onClick={() => openUrl('https://steamcommunity.com/my/edit/info#presets')}>
					Open my presets
				</DialogButton>
				<DialogButton style={{ width: 'auto' }} onClick={() => openUrl('https://steamcommunity.com/my/')}>
					Open my profile
				</DialogButton>
			</div>
			<Field label="Your presets" childrenLayout="below">
				<div style={{ width: '100%' }}>{sid === undefined ? <div style={{ opacity: 0.7 }}>Loading…</div> : sid ? <List sid={sid} /> : <div style={{ opacity: 0.7 }}>Sign in to Steam to see your presets.</div>}</div>
			</Field>
			<Section title="Where it shows" />
			<Field label="In the profile editor" description="A Profile Presets entry in the editor's menu, under Privacy Settings." childrenLayout="inline">
				<Toggle value={s.editMenu} onChange={tog('editMenu')} />
			</Field>
			<Field label="On my profile page" description="A Presets button next to Edit Profile, to switch looks without opening the editor." childrenLayout="inline">
				<Toggle value={s.profileButton} onChange={tog('profileButton')} />
			</Field>
			<Section title="Applying" />
			<Field label="Ask what to apply" description="Show the list of parts first (with what will change). Off: apply the parts ticked below at once." childrenLayout="inline">
				<Toggle value={s.askFirst} onChange={tog('askFirst')} />
			</Field>
			<Field label="Back up my look first" description="Before a preset is applied, your current look is kept under Automatic backups, so you can always go back." childrenLayout="inline">
				<Toggle value={s.autoBackup} onChange={tog('autoBackup')} />
			</Field>
			<Field label="Automatic backups to keep" childrenLayout="inline">
				<Dropdown rgOptions={KEEP_CHOICES.map((n) => opt(n, `${n}`))} selectedOption={s.keepBackups} onChange={(o: any) => set({ keepBackups: o.data })} />
			</Field>
			<Field label="Check afterwards" description="Read your profile again after applying and mark any part Steam didn't change." childrenLayout="inline">
				<Toggle value={s.verify} onChange={tog('verify')} />
			</Field>
			<Field label="Parts ticked by default" description="You can still change them every time you apply." childrenLayout="below">
				<div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 6, width: '100%' }}>
					{PARTS.map((p) => (
						<label key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px', borderRadius: 6, background: 'var(--sph-fill,rgba(255,255,255,.04))', cursor: 'pointer', minWidth: 0 }} title={p.hint}>
							<input
								type="checkbox"
								checked={s.applyParts[p.id]}
								onChange={(e) => set({ applyParts: { ...s.applyParts, [p.id]: e.target.checked } })}
								style={{ accentColor: ACCENT, width: 15, height: 15, margin: 0, flex: 'none' }}
							/>
							<span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.label}</span>
						</label>
					))}
				</div>
			</Field>
			<Section title="Saving" />
			<Field label="Also save name & summary" description="New presets keep your profile name, real name and summary text too. Off by default: most people change only the look." childrenLayout="inline">
				<Toggle value={s.saveText} onChange={tog('saveText')} />
			</Field>
			<Field label="Card size" childrenLayout="inline">
				<Dropdown
					rgOptions={[opt('large', 'Large (2 per row)'), opt('compact', 'Compact (3 per row)')]}
					selectedOption={s.cards}
					onChange={(o: any) => set({ cards: o.data })}
				/>
			</Field>
			<div style={note}>
				Presets are kept on this PC in the Steam folder (millennium-profile-presets), one small file per preset. Deleted presets go to a trash folder there first. Presets from the older Profile Presets plugin
				can be brought in with Import on the Presets page.
			</div>
			<Msg text={msg} />
		</div>
	);
};

/** This feature's settings, shown in the Vaporkit settings window. */
export const Page = SettingsPage;

/** Nothing to start in the Steam client: the feature lives on your profile pages. */
export function startFeature() {}
