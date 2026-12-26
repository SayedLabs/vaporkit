import { ColorRow, ConfirmButton, Dropdown, Field, Msg, Section, Tabs, Toggle } from '../../../frontend/suite/ui';
import { useEffect, useRef, useState } from 'react';
import { DEFAULTS, Look, normalize, PresetId, PRESETS, RADII, save, Settings, STEPS } from '../shared/settings';
import { applySettings, barHtml, current, ensureStyle, start, status, stop } from './loadMore';
import { currentPrice } from '../../price/frontend/store';

// Settings page (same layout and controls as the other Vaporkit features: tabs on top, Fields below).

const opt = (data: any, label: string) => ({ data, label });
const note: React.CSSProperties = { opacity: 0.6, fontSize: 12, marginTop: 10, marginBottom: 12 };

type PageProps = { s: Settings; update: (n: Settings) => void };

/** Live preview of the bar, drawn with the very same HTML and CSS as on the game page. */
const Preview = ({ s }: { s: Settings }) => {
	const ref = useRef<HTMLDivElement>(null);
	useEffect(() => {
		ensureStyle(ref.current?.ownerDocument);
	}, [s]);
	return (
		<div style={{ padding: '4px 0 8px', pointerEvents: 'none' }}>
			<div ref={ref} className="sl-lm sph-ui" data-sph-win="loadmore" dangerouslySetInnerHTML={{ __html: barHtml(s, 3, 3 + s.step * 3) }} />
		</div>
	);
};


const GeneralSettings = ({ s, update }: PageProps) => {
	return (
		<div>
			<Field
				label="Activity Load more"
				description="Off = Steam's normal behaviour: the Activity feed keeps loading more by itself while you scroll."
				childrenLayout="inline"
			>
				<Toggle value={s.enabled} onChange={(v) => update({ ...s, enabled: v })} />
			</Field>
			<Field label="Caption under the buttons" description='A small line under the bar, like "Showing 3 of 12 days".' childrenLayout="inline">
				<Toggle value={s.count} disabled={!s.enabled} onChange={(v) => update({ ...s, count: v })} />
			</Field>

			<Section title="Activity feed" />
			<Field label="Each click shows" description="How many more days of activity one click on Load more adds." childrenLayout="below">
				<Dropdown
					rgOptions={STEPS.map(([n, l]) => opt(n, l))}
					selectedOption={s.step}
					disabled={!s.enabled}
					onChange={(o: any) => update({ ...s, step: o.data })}
				/>
			</Field>
			<Field
				label="Line up with the right column"
				description="Shows as many loaded days as fit beside the right column, so the button sits level with its end."
				childrenLayout="inline"
			>
				<Toggle value={s.lineUp} disabled={!s.enabled} onChange={(v) => update({ ...s, lineUp: v })} />
			</Field>
			<Field label='"Show all" button' description="A second button that shows everything Steam has already loaded, in one go." childrenLayout="inline">
				<Toggle value={s.showAll} disabled={!s.enabled} onChange={(v) => update({ ...s, showAll: v })} />
			</Field>
			<Field
				label="Hide Steam's own button"
				description="While this bar is showing, hide Steam's button that loads older activity from the internet. It comes back once everything already loaded is shown."
				childrenLayout="inline"
			>
				<Toggle value={s.tidy} disabled={!s.enabled} onChange={(v) => update({ ...s, tidy: v })} />
			</Field>

			{s.enabled && status.feedMissing && <div className="sls-note warn"><span className="t">Steam changed its Activity feed, so it loads by itself until Vaporkit is updated.</span></div>}
			<div style={note}>
				The bar sits at the end of the Activity feed on a game's page in your Library, so the feed only grows when you ask. The community screenshots, artwork, videos and guides below it load by themselves as Steam does.
			</div>
		</div>
	);
};

const SWATCHES = ['#67c1f5', '#b79cff', '#7ddc8a', '#ff9d4d', '#ff6b81', '#f5c542', '#e8e8e8', '#1a73c8'];
const DARKS = ['#0e1620', '#12101f', '#0f0f10', '#0c1712', '#17100c', '#1b2838', '#000000', '#f1f3f5'];

const LookSettings = ({ s, update }: PageProps) => {
	const setLook = (l: Partial<Look>) => update(normalize({ ...s, look: { ...s.look, ...l } }));
	const custom = (l: Partial<Look>) => setLook({ ...l, preset: 'custom' });
	// the suite colours are known once its settings are read; until then the bar keeps its own look
	const suite = !!currentPrice()?.theme;
	const following = s.matchSuite && suite;
	return (
		<div>
			<Field
				label="Same colours as the rest of Vaporkit"
				description={
					suite
						? 'Uses the look from Vaporkit → Colours & look, so everything matches. Turn off to pick colours here.'
						: "The Vaporkit colours couldn't be read just now, so the bar uses its own colours below."
				}
				childrenLayout="inline"
			>
				<Toggle value={following} disabled={!suite} onChange={(v) => update({ ...s, matchSuite: v })} />
			</Field>
			<Field label="Preview" childrenLayout="below">
				<Preview s={s} />
			</Field>
			{!following && (
				<>
					<Field label="Colour set" description='Pick a ready-made set, or "Custom colours" to choose your own.' childrenLayout="below">
						<Dropdown
							rgOptions={PRESETS.map((p) => opt(p.id, p.label))}
							selectedOption={s.look.preset}
							onChange={(o: any) => {
								const p = PRESETS.find((x) => x.id === (o.data as PresetId))!;
								setLook({ preset: p.id, ...(p.id === 'custom' ? {} : p.c) });
							}}
						/>
					</Field>
					<ColorRow label="Highlight colour" value={s.look.accent} quick={SWATCHES} onChange={(v) => custom({ accent: v })} />
					<ColorRow label="Background" value={s.look.bg} quick={DARKS} onChange={(v) => custom({ bg: v })} />
					<ColorRow label="Text" value={s.look.text} quick={[]} onChange={(v) => custom({ text: v })} />
					<Field label="Corners" childrenLayout="below">
						<Dropdown rgOptions={RADII.map(([n, l]) => opt(n, l))} selectedOption={s.look.radius} onChange={(o: any) => setLook({ radius: o.data })} />
					</Field>
				</>
			)}
			<Field
				label="Match Steam's own button"
				description="Give Steam's own button that loads older activity this look too, so the buttons match."
				childrenLayout="inline"
			>
				<Toggle value={s.restyle} onChange={(v) => update({ ...s, restyle: v })} />
			</Field>
		</div>
	);
};

type Tab = 'general' | 'look';

const SettingsPage = () => {
	const [s, setS] = useState<Settings>(() => current());
	const [tab, setTab] = useState<Tab>('general');
	const [msg, setMsg] = useState('');

	const update = (n: Settings) => {
		const v = normalize(n);
		setS(v);
		save(v);
		applySettings(v);
		setMsg('Saved. Changes show right away.');
	};

	const tabs: [Tab, string][] = [
		['general', 'General'],
		['look', 'Colours & look'],
	];
	return (
		<div>
			<Tabs tabs={tabs} value={tab} onChange={(id) => { setTab(id); setMsg(''); }} />
			{tab === 'general' && <GeneralSettings s={s} update={update} />}
			{tab === 'look' && <LookSettings s={s} update={update} />}
			<Field label="Maintenance" description="Put every Load More setting back to how it came." childrenLayout="below">
				<ConfirmButton style={{ width: 'auto' }} onClick={() => update({ ...DEFAULTS, look: { ...DEFAULTS.look } })}>
					Reset settings
				</ConfirmButton>
			</Field>
			<Msg text={msg} />
		</div>
	);
};

/** This feature's settings, shown in the Vaporkit settings window. */
export const Page = SettingsPage;

/** Called once when the feature is on (and its old separate plugin is not). */
export function startFeature() {
	try {
		start();
	} catch {}
}

/** Called when the feature is switched off: the bar is gone and Steam loads the feed by itself again, at once. */
export function stopFeature() {
	try {
		stop();
	} catch {}
}
