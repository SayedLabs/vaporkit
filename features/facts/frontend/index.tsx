import { ConfirmButton, Dropdown, Field, Msg, Toggle } from '../../../frontend/suite/ui';
import { useEffect, useState } from 'react';
import { current, DEFAULTS, FACTS, normalize, onSettings, save, Settings } from '../shared/settings';
import { gridHtml, tileCss, tiles } from '../shared/view';
import type { Facts } from '../shared/data';
import { startCard, stopCard } from './card';

const note: React.CSSProperties = { opacity: 0.6, fontSize: 12, marginTop: 10, marginBottom: 12 };

/** Made-up numbers, only to show how the card looks. */
const sample = (): Facts => ({
	appid: 620,
	at: 0,
	reviews: { up: 940, down: 60 },
	proton: { tier: 'platinum', total: 812 },
	updated: Math.floor(Date.now() / 1000) - 12 * 86400,
	errors: [],
});

const Preview = ({ s }: { s: Settings }) => {
	const list = tiles(sample(), s, 620, Math.floor(Date.now() / 1000) - 800 * 86400);
	return (
		<div className="sfc-prev" style={{ maxWidth: 320 }}>
			<style>{tileCss('.sfc-prev')}</style>
			{list.length ? (
				<div
					style={{ background: 'var(--sph-panel)', border: 'var(--sph-border)', borderRadius: 'var(--sph-radius)', padding: 12 }}
					dangerouslySetInnerHTML={{ __html: gridHtml(list, false) }}
				/>
			) : (
				<div style={{ opacity: 0.7 }}>Every fact is off, so no card is shown.</div>
			)}
		</div>
	);
};

const SettingsPage = () => {
	const [s, setS] = useState<Settings>(() => current());
	const [msg, setMsg] = useState('');
	useEffect(() => onSettings(() => setS(current())), []);
	const update = (n: Settings) => {
		save(n);
		setMsg('Saved. The Library shows it right away, store pages when you open the next one.');
	};
	return (
		<div>
			<Field label="Preview" description="An example with made-up numbers. Hover a fact on a real page for the details." childrenLayout="below">
				<Preview s={s} />
			</Field>
			{FACTS.map((f) => (
				<Field key={f.id} label={f.label} description={f.help} childrenLayout="inline">
					<Toggle value={s.on[f.id]} onChange={(v) => update({ ...s, on: { ...s.on, [f.id]: v } })} />
				</Field>
			))}
			<Field label="Place in the Library" childrenLayout="below">
				<Dropdown
					rgOptions={[
						{ data: 'sideBottom', label: 'Right column, bottom (default)' },
						{ data: 'sideTop', label: 'Right column, top' },
						{ data: 'off', label: "Don't show in the Library" },
					]}
					selectedOption={s.place}
					onChange={(o: any) => update({ ...s, place: o.data })}
				/>
			</Field>
			<Field label="Show on store pages" description="A row with the same facts in the right column of a game's store page." childrenLayout="inline">
				<Toggle value={s.store} onChange={(v) => update({ ...s, store: v })} />
			</Field>
			<Field label="Click opens the page behind a fact" description="Reviews and news open in Steam, ProtonDB in your web browser." childrenLayout="inline">
				<Toggle value={s.links} onChange={(v) => update({ ...s, links: v })} />
			</Field>
			<Field label="Maintenance" description="Put these settings back to how they came." childrenLayout="below">
				<ConfirmButton style={{ width: 'auto' }} onClick={() => update(normalize(DEFAULTS))}>
					Reset settings
				</ConfirmButton>
			</Field>
			<div style={note}>Each game is asked about at most twice a day, and only when you open its page. "Added on" is read from Steam on this PC.</div>
			<Msg text={msg} />
		</div>
	);
};

/** This feature's settings, shown in the Vaporkit settings window. */
export const Page = SettingsPage;

export function startFeature() {
	startCard();
}

export function stopFeature() {
	stopCard();
}
