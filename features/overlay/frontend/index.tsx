import { ConfirmButton, Dropdown, Field, Msg, Toggle } from '../../../frontend/suite/ui';
import { useEffect, useState } from 'react';
import { isOn } from '../../../frontend/suite/state';
import { ACH_SORTS, current, DEFAULTS, normalize, onSettings, save, Settings } from '../shared/settings';
import { startOverlay, stopOverlay, usable } from './panel';

const note: React.CSSProperties = { opacity: 0.6, fontSize: 12, marginTop: 10, marginBottom: 12 };

const WAITS = 'Waiting for the old separate plugin to be turned off.';

const SettingsPage = () => {
	const [s, setS] = useState<Settings>(() => current());
	const [msg, setMsg] = useState('');
	useEffect(() => onSettings(() => setS(current())), []);
	const update = (n: Settings) => {
		save(n);
		setMsg('Saved. The next time you open the overlay it is used.');
	};
	return (
		<div>
			<Field label="Notes" description={usable('notes') ? 'The same notes as on the game’s Library page. What you type is saved right away.' : isOn('notes') ? WAITS : 'Turn on Game Quick Notes to use this.'} childrenLayout="inline">
				<Toggle value={s.notes} disabled={!usable('notes')} onChange={(v) => update({ ...s, notes: v })} />
			</Field>
			<Field label="Achievements" description={usable('ach') ? 'What is left, how many players have it, and what you unlocked.' : isOn('ach') ? WAITS : 'Turn on Achievement Helper to use this.'} childrenLayout="inline">
				<Toggle value={s.ach} disabled={!usable('ach')} onChange={(v) => update({ ...s, ach: v })} />
			</Field>
			<Field label="Order of achievements still to get" childrenLayout="below">
				<Dropdown rgOptions={ACH_SORTS.map((x) => ({ data: x.id, label: x.label }))} selectedOption={s.sort} onChange={(o: any) => update({ ...s, sort: o.data })} />
			</Field>
			<Field label="Side of the screen" childrenLayout="below">
				<Dropdown
					rgOptions={[
						{ data: 'right', label: 'Right side (default)' },
						{ data: 'left', label: 'Left side' },
					]}
					selectedOption={s.side}
					onChange={(o: any) => update({ ...s, side: o.data })}
				/>
			</Field>
			<Field label="Open by itself" description="Show the panel every time you open the overlay. Off: click its button in the overlay’s toolbar." childrenLayout="inline">
				<Toggle value={s.open} onChange={(v) => update({ ...s, open: v })} />
			</Field>
			<Field label="Maintenance" description="Put these settings back to how they came." childrenLayout="below">
				<ConfirmButton style={{ width: 'auto' }} onClick={() => update(normalize(DEFAULTS))}>
					Reset settings
				</ConfirmButton>
			</Field>
			<div style={note}>Open Steam’s overlay in a game (Shift+Tab) and click the Vaporkit button in its toolbar. Nothing runs while you play: the panel only wakes when the overlay opens. The overlay used in Big Picture isn’t supported.</div>
			<Msg text={msg} />
		</div>
	);
};

/** This feature's settings, shown in the Vaporkit settings window. */
export const Page = SettingsPage;

export function startFeature() {
	startOverlay();
}

export function stopFeature() {
	stopOverlay();
}
