import { ConfirmButton, Dropdown, Field, Msg, Toggle } from '../../../frontend/suite/ui';
import { useEffect, useState } from 'react';
import { current, DEFAULTS, MINUTES, onSettings, save, Settings } from '../shared/settings';
import { startStat, stopStat } from './stat';

const note: React.CSSProperties = { opacity: 0.6, fontSize: 12, marginTop: 10, marginBottom: 12 };

/** A copy of the stat as it looks on a game page (drawn with the suite's colours, not Steam's page). */
const Preview = () => (
	<div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '6px 12px 6px 8px', borderRadius: 'var(--sph-radius-sm,4px)', background: 'var(--sph-fill,rgba(255,255,255,.05))' }}>
		<span
			style={{ display: 'inline-flex', color: 'var(--sph-muted,#8b8b8b)' }}
			dangerouslySetInnerHTML={{
				__html: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.2"/><path d="M3 19.5c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5"/><path d="M15.5 5.2a3 3 0 010 5.6M17.5 14.4c2.1.6 3.5 2.4 3.5 5.1"/></svg>',
			}}
		/>
		<span style={{ display: 'flex', flexDirection: 'column' }}>
			<span style={{ fontSize: 11, letterSpacing: 0.55, textTransform: 'uppercase', color: 'var(--sph-muted,#8b8b8b)' }}>Players</span>
			<span style={{ fontSize: 13, color: 'var(--sph-strong,#fff)' }}>{(12345).toLocaleString('en-US')}</span>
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
			<Field
				label="Preview"
				description="Shown on a game's Library page, after Achievements. Hover it to see when it was last updated. Games Steam has no count for, and games you added to Steam yourself, show nothing."
				childrenLayout="below"
			>
				<Preview />
			</Field>
			<Field label="Update every" description="Steam is asked again this often while a game's page stays open. Only the open game is ever asked." childrenLayout="below">
				<Dropdown
					rgOptions={MINUTES.map((m) => ({ data: m, label: `${m} minute${m === 1 ? '' : 's'}${m === DEFAULTS.minutes ? ' (default)' : ''}` }))}
					selectedOption={s.minutes}
					onChange={(o: any) => update({ ...s, minutes: o.data })}
				/>
			</Field>
			<Field label="Click opens the player chart" description="On: clicking the number opens the game's player chart on SteamDB in your web browser." childrenLayout="inline">
				<Toggle value={s.chart} onChange={(v) => update({ ...s, chart: v })} />
			</Field>
			<Field label="Maintenance" description="Put these settings back to how they came." childrenLayout="below">
				<ConfirmButton style={{ width: 'auto' }} onClick={() => update({ ...DEFAULTS })}>
					Reset settings
				</ConfirmButton>
			</Field>
			<div style={note}>The number comes from Steam's own public player count (the same one SteamDB shows). No account or key is needed.</div>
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
		console.warn('[Vaporkit] Player Count could not start', e);
	}
}

/** Called when the feature is switched off: the stat is gone at once, no Steam restart needed. */
export function stopFeature() {
	stopStat();
}
