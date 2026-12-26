import { ConfirmButton, Field, Msg, Toggle } from '../../../frontend/suite/ui';
import { useEffect, useState } from 'react';
import { isOn } from '../../../frontend/suite/state';
import { current, ITEMS, normalize, onSettings, save, Settings } from '../shared/settings';
import { refreshRow, startRow, stopRow } from './row';

const note: React.CSSProperties = { opacity: 0.6, fontSize: 12, marginTop: 10, marginBottom: 12 };

const SettingsPage = () => {
	const [s, setS] = useState<Settings>(() => current());
	const [msg, setMsg] = useState('');
	useEffect(() => onSettings(() => setS(current())), []);
	const update = (n: Settings) => {
		save(n);
		refreshRow();
		setMsg('Saved. Big Picture shows it right away.');
	};
	return (
		<div>
			{ITEMS.map((i) => {
				const ready = isOn(i.needs);
				return (
					<Field key={i.id} label={i.label} description={ready ? i.help : `Turn on ${i.from} to use this.`} childrenLayout="inline">
						<Toggle value={s.on[i.id]} disabled={!ready} onChange={(v) => update({ ...s, on: { ...s.on, [i.id]: v } })} />
					</Field>
				);
			})}
			<Field label="Maintenance" description="Put these settings back to how they came." childrenLayout="below">
				<ConfirmButton style={{ width: 'auto' }} onClick={() => update(normalize(undefined))}>
					Reset settings
				</ConfirmButton>
			</Field>
			<div style={note}>One row on every game’s page in Big Picture, above the tabs. It is only for reading, so moving around with a controller stays the same. Nothing runs while Big Picture is closed.</div>
			<Msg text={msg} />
		</div>
	);
};

/** This feature's settings, shown in the Vaporkit settings window. */
export const Page = SettingsPage;

export function startFeature() {
	startRow();
}

export function stopFeature() {
	stopRow();
}
