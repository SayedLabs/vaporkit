import { ConfirmButton, DialogButton, Field, Msg, Section, Toggle } from '../../../frontend/suite/ui';
import { useEffect, useState } from 'react';
import { current, DEFAULTS, onSettings, save, Settings } from '../shared/settings';
import { fmtSize, forgetFolders, startStat, stopStat } from './stat';

const note: React.CSSProperties = { opacity: 0.6, fontSize: 12, marginTop: 10, marginBottom: 12 };


/** A copy of the stat as it looks on a game page (drawn with the suite's colours, not Steam's page). */
const Preview = ({ s }: { s: Settings }) => (
	<div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '6px 12px 6px 8px', borderRadius: 'var(--sph-radius-sm,4px)', background: 'var(--sph-fill,rgba(255,255,255,.05))' }}>
		<span
			style={{ display: 'inline-flex', color: 'var(--sph-muted,#8b8b8b)' }}
			dangerouslySetInnerHTML={{
				__html: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 13h18v6a1 1 0 01-1 1H4a1 1 0 01-1-1zM3 13l2.5-7.5A2 2 0 017.4 4h9.2a2 2 0 011.9 1.5L21 13"/><path d="M7 16.5h.01M10.5 16.5h.01" stroke-width="2.2"/></svg>',
			}}
		/>
		<span style={{ display: 'flex', flexDirection: 'column' }}>
			<span style={{ fontSize: 11, letterSpacing: 0.55, textTransform: 'uppercase', color: 'var(--sph-muted,#8b8b8b)' }}>Size on Disk</span>
			<span style={{ fontSize: 13, color: 'var(--sph-strong,#fff)' }}>{fmtSize(s.extras ? 13314398617 : 12348030566)}</span>
		</span>
	</div>
);

const SettingsPage = () => {
	const [s, setS] = useState<Settings>(() => current());
	const [msg, setMsg] = useState('');
	useEffect(() => onSettings(() => setS(current())), []);
	const update = (n: Settings) => {
		save(n);
		setMsg('Saved. Changes show right away.');
	};
	return (
		<div>
			<Field label="Preview" description="Shown on every installed game's Library page, after Achievements and Players. Hover it for the details. Click it for Properties › Installed Files (non-Steam games: their folder opens)." childrenLayout="below">
				<Preview s={s} />
			</Field>

			<Section title="What is counted" />
			<Field
				label="Count DLC, Workshop and shader files"
				description="On: the same number as Steam's Size on disk. Off: only the game itself."
				childrenLayout="inline"
			>
				<Toggle value={s.extras} onChange={(v) => update({ ...s, extras: v })} />
			</Field>
			<Field
				label="Non-Steam games (Windows only)"
				description="Measure the folder of games you added to Steam yourself (their Start in folder). Measured once, then again when files are added or removed at its top levels, or after 3 days. Very big folders are measured in small steps, so Steam never waits."
				childrenLayout="inline"
			>
				<Toggle value={s.shortcuts} onChange={(v) => update({ ...s, shortcuts: v })} />
			</Field>

			<Field label="Maintenance" description="Measure every non-Steam game folder again (if a size looks out of date), or put these settings back to how they came." childrenLayout="below">
				<div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
					<DialogButton
						style={{ width: 'auto' }}
						onClick={() =>
							forgetFolders().then(() => setMsg('Non-Steam game folders will be measured again the next time you open their page.'))
						}
					>
						Measure non-Steam games again
					</DialogButton>
					<ConfirmButton style={{ width: 'auto' }} onClick={() => update({ ...DEFAULTS })}>
						Reset settings
					</ConfirmButton>
				</div>
			</Field>
			<div style={note}>Steam games: the size comes from Steam itself, so it is always the same as in Properties › Installed Files. Games that are not installed show nothing.</div>
			<Msg text={msg} />
		</div>
	);
};

/** This feature's settings, shown in the Vaporkit settings window. */
export const Page = SettingsPage;

/** Called once when the feature is on (and the plugin it replaces is not). */
export function startFeature() {
	try {
		startStat();
	} catch (e) {
		console.warn('[Vaporkit] Size on Disk could not start', e);
	}
}

/** Called when the feature is switched off: the stat is gone at once, no Steam restart needed. */
export function stopFeature() {
	stopStat();
}
