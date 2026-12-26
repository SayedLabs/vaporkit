import { ConfirmButton, Dropdown, Field, Msg, Tabs, Toggle } from '../../../frontend/suite/ui';
import { useEffect, useMemo, useRef, useState } from 'react';
import { asObj, DEFAULT_SETTINGS, LOW_SPACE, normalizeSettings, Settings } from '../shared/settings';
import { fmtBytes, Library, size } from '../shared/data';
import { Theme } from '../shared/theme';
import { Cleaner, EMPTY_VIEW, useLibrary, View } from './cleaner';
import { AppearanceSettings } from './appearance';
import { loadSharedTheme, scopedCss } from './look';
import { checkSpace, setAlerts, startAlerts } from './alert';
import { engineActive } from '../../../frontend/suite/state';

const W = window as any;
const opt = (data: any, label: string) => ({ data, label });

const SettingsTab = ({ s, update, lib }: { s: Settings; update: (n: Settings) => void; lib?: Library }) => {
	const name = (id: number) => lib?.games.find((g) => g.appid === id)?.name ?? W.appStore?.GetAppOverviewByAppID?.(id)?.display_name ?? `App ${id}`;
	const sizeOf = (id: number) => {
		const g = lib?.games.find((x) => x.appid === id);
		return !lib ? '…' : g ? fmtBytes(size(g, s)) : 'not installed';
	};
	return (
		<div>
			<Field label="Count DLC and Workshop files" description="Add downloaded DLC, Workshop items and update files to each game's size." childrenLayout="inline">
				<Toggle value={s.extras} onChange={(v) => update({ ...s, extras: v })} />
			</Field>
			<Field
				label="Hide tools and runtimes"
				description="Proton, Steam Linux Runtime, Steamworks Common Redistributables, SteamVR and other tools other games need."
				childrenLayout="inline"
			>
				<Toggle value={s.hideTools} onChange={(v) => update({ ...s, hideTools: v })} />
			</Field>
			<Field
				label="Warn me about low disk space"
				description="Shows a small notice in the Steam window when a Steam drive gets low. Checked at start and every 6 hours."
				childrenLayout="below"
			>
				<Dropdown rgOptions={LOW_SPACE.map(([v, l]) => opt(v, l))} selectedOption={s.lowSpaceGB} onChange={(o: any) => update({ ...s, lowSpaceGB: o.data })} />
			</Field>
			<Field label={`Games you keep (${s.keep.length})`} description='Games you marked "Keep" are never listed. Press "Show again" to list one again.' childrenLayout="below">
				{s.keep.length ? (
					<div className="slc slc-plain">
						<div className="slc-box" style={{ marginTop: 0 }}>
							{s.keep.map((id) => (
								<div key={id} className="slc-keep">
									<span>
										{name(id)} <span style={{ color: 'var(--sph-muted)', fontSize: 12 }}>· {sizeOf(id)}</span>
									</span>
									<button className="slc-btn" title="List this game again" onClick={() => update({ ...s, keep: s.keep.filter((x) => x !== id) })}>
										Show again
									</button>
								</div>
							))}
						</div>
					</div>
				) : (
					<div style={{ opacity: 0.6, fontSize: 12 }}>None yet.</div>
				)}
			</Field>
			<Field label="Maintenance" description="Put these settings back to how they came. Your Keep list is kept." childrenLayout="below">
				<ConfirmButton style={{ width: 'auto' }} onClick={() => update({ ...DEFAULT_SETTINGS, keep: s.keep, theme: s.theme, lookShared: s.lookShared })}>
					Reset settings
				</ConfirmButton>
			</Field>
			<div style={{ opacity: 0.6, fontSize: 12, marginTop: 10 }}>
				Everything is read from Steam on this PC and nothing is sent anywhere. Library Cleaner only does work while this page is open (plus the optional disk check).
			</div>
		</div>
	);
};

type Tab = 'clean' | 'settings' | 'look';

const Page = () => {
	const [s, setS] = useState<Settings>();
	// undefined = not read yet (it always ends up as a look: the suite's, or Steam's own colours)
	const [shared, setShared] = useState<Theme | null>();
	const [tab, setTab] = useState<Tab>('clean');
	const [saveError, setSaveError] = useState('');
	const [view, setView] = useState<View>(EMPTY_VIEW);
	const timer = useRef<any>(undefined);
	const latest = useRef<Settings | undefined>(undefined);
	const readFailed = useRef(false);
	const { lib, error, busy, reload } = useLibrary();

	useEffect(() => {
		// try the read a few times; if it still fails, show defaults but never save them over the real file
		const read = (tries: number): Promise<void> =>
			backend
				.cleanerGetSettings()
				.then((raw: unknown) => {
					const obj = asObj(raw);
					// a damaged file must not be replaced by defaults: treat it like a failed read
					if (obj === undefined && typeof raw === 'string' && raw.trim()) throw new Error('unreadable settings');
					setS(normalizeSettings(obj));
				})
				.catch(() => {
					if (tries > 1) return new Promise<void>((r) => setTimeout(r, 600)).then(() => read(tries - 1));
					readFailed.current = true;
					setS(normalizeSettings(undefined));
					setSaveError("Could not read your saved settings. Defaults are shown and changes won't be saved until you reopen this menu.");
					return undefined;
				});
		read(3);
		// menu closed within the save delay: save right away so nothing is lost
		return () => {
			if (timer.current && latest.current && !readFailed.current) {
				clearTimeout(timer.current);
				backend.cleanerSetSettings(JSON.stringify(normalizeSettings(latest.current))).catch(() => {});
			}
		};
	}, []);

	// the suite's colours: only read when they are used, or when the Colours tab is open
	const wantShared = !!s && (s.lookShared || tab === 'look');
	const sharedReq = useRef<Promise<unknown> | undefined>(undefined);
	useEffect(() => {
		// one read at most, even if tabs are switched while it runs
		if (wantShared && shared === undefined && !sharedReq.current) sharedReq.current = loadSharedTheme().then((t) => setShared(t ?? null));
	}, [wantShared]);
	const theme = s && s.lookShared && shared ? shared : s?.theme;
	const css = useMemo(() => (theme ? scopedCss(theme) : ''), [theme]);

	const update = (n: Settings) => {
		// only while the feature runs; otherwise the choice is just saved and startAlerts() picks it up at the next start
		if (s && n.lowSpaceGB !== s.lowSpaceGB && engineActive('cleaner')) {
			setAlerts(n.lowSpaceGB > 0);
			if (n.lowSpaceGB) checkSpace(n, false).catch(() => {});
		}
		setS(n);
		latest.current = n;
		if (readFailed.current) return;
		clearTimeout(timer.current);
		timer.current = setTimeout(() => {
			timer.current = undefined;
			backend
				.cleanerSetSettings(JSON.stringify(normalizeSettings(n)))
				.then((ok: unknown) => setSaveError(ok === false ? 'Could not save the settings.' : ''))
				.catch(() => setSaveError('Could not save the settings.'));
		}, 400);
	};

	if (!s) return <div style={{ opacity: 0.7 }}>Loading…</div>;
	const tabs: [Tab, string][] = [
		['clean', 'Clean up'],
		['settings', 'Settings'],
		['look', 'Colours & look'],
	];
	return (
		<div className="sph-ui" data-sph-win="cleaner">
			<style>{css}</style>
			<Tabs tabs={tabs} value={tab} onChange={setTab} />
			{tab === 'clean' && (
				<div className="slc">
					<Cleaner s={s} update={update} lib={lib} error={error} busy={busy} reload={reload} view={view} setView={setView} />
				</div>
			)}
			{tab === 'settings' && <SettingsTab s={s} update={update} lib={lib} />}
			{tab === 'look' && <AppearanceSettings s={s} update={update} shared={shared ?? undefined} checking={shared === undefined} />}
			<Msg text={saveError} bad />
		</div>
	);
};

/** This feature's settings, shown in the Vaporkit settings window. */
export { Page };

/** Called once when the feature is on (and its old separate plugin is not). */
export function startFeature() {
	try {
		startAlerts();
	} catch {}
}
