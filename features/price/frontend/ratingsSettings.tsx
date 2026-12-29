import { ConfirmButton, DialogButton, Dropdown, Field, Msg, OrderList, Tabs, Toggle } from '../../../frontend/suite/ui';
import { useEffect, useRef, useState } from 'react';
import { DEFAULT_SETTINGS, ITEMS, LIB_PLACEMENTS, normalizeSettings, Settings } from '../shared/ratings/settings';
import { clearRatingsMemory } from '../shared/ratings/sources';

// Settings for the Ratings & HLTB card (the card itself lives on store pages, webview/ratingsPanel.ts).

const asObj = (v: unknown) => {
	if (typeof v === 'string') {
		try {
			return v ? JSON.parse(v) : undefined;
		} catch {
			return undefined;
		}
	}
	return v;
};

const UNREAD = "Your Ratings settings couldn't be read just now, so changes here aren't saved. Open this page again in a moment.";

const ItemList = ({ s, set }: { s: { items: Settings['items'] }; set: (n: any) => void }) => (
	<OrderList items={s.items} onChange={(items) => set({ ...s, items })} name={(it) => ITEMS.find((x) => x.id === it.id)!.label} />
);

export const RatingsSettings = () => {
	const [s, setS] = useState<Settings>();
	const [msg, setMsg] = useState('');
	const [where, setWhere] = useState<'store' | 'library'>('store');
	const timer = useRef<any>(undefined);
	/** saving stays off when the saved file couldn't be read (never write defaults over it) */
	const readable = useRef(false);

	useEffect(() => {
		backend
			.getRatingsSettings()
			.then((raw: unknown) => {
				const obj = asObj(raw);
				readable.current = raw === '' || (!!obj && typeof obj === 'object');
				if (!readable.current) setMsg(UNREAD);
				setS(normalizeSettings(obj));
			})
			.catch(() => {
				readable.current = false;
				setMsg(UNREAD);
				setS(normalizeSettings(undefined));
			});
	}, []);

	const update = (n: Settings) => {
		setS(n);
		clearTimeout(timer.current);
		if (!readable.current) return;
		timer.current = setTimeout(() => {
			backend
				.setRatingsSettings(JSON.stringify(normalizeSettings(n)))
				.catch(() => false)
				.then((ok) => {
					if (ok !== true) return setMsg("Couldn't save the Ratings settings file. Try again in a moment.");
					window.dispatchEvent(new Event('sph-settings'));
					setMsg('Saved. Store: reopen the page. Library: applies within a few seconds.');
				});
		}, 400);
	};

	if (!s) return <div style={{ opacity: 0.7 }}>Loading…</div>;
	const opt = (data: any, label: string) => ({ data, label });

	const lib = s.lib;
	const setLib = (n: Partial<Settings['lib']>) => update({ ...s, lib: { ...lib, ...n } });

	return (
		<div>
			<Tabs
				tabs={[
					['store', 'Store page'],
					['library', 'Library game page'],
				]}
				value={where}
				onChange={setWhere}
			/>
			{where === 'store' && (
				<div>
			<Field label="What to show, and in what order" description="Turn items on or off and move them with the arrows. Scores and playtimes keep their own order inside the card." childrenLayout="below">
				<ItemList s={s} set={update} />
			</Field>

			<Field label="Where to show the card" childrenLayout="below">
				<Dropdown
					rgOptions={[opt('sidebar', 'Right sidebar, top'), opt('achievements', 'Right sidebar, under Achievements'), opt('header', 'Under the review summary (top)'), opt('description', 'Above "About this game"'), opt('joinSide', 'Side by side: prices left, ratings right'), opt('joinBottom', 'Connected to the Price history box (one panel, ratings below)'), opt('joinTop', 'Connected to the Price history box (one panel, ratings on top)')]}
					selectedOption={s.placement}
					onChange={(o: any) => update({ ...s, placement: o.data })}
				/>
			</Field>
			<Field label="Look" description="The spot under the review summary is narrow, so it always uses Compact. Connected to the price box: it takes the price box colours; if the price box is off or missing, the card goes to the sidebar." childrenLayout="below">
				<Dropdown rgOptions={[opt('steam', 'Steam style: score rings + time bars'), opt('rings', 'Card: score rings + time bars'), opt('compact', 'Compact pills')]} selectedOption={s.look} onChange={(o: any) => update({ ...s, look: o.data })} />
			</Field>
			<Field label="Colour scores" description="Green 75+, yellow 50 to 74, red below 50." childrenLayout="inline">
				<Toggle value={s.colors} onChange={(v) => update({ ...s, colors: v })} />
			</Field>
			<Field label="Exact playtimes" description='Show "12h 30m" instead of rounding to whole hours.' childrenLayout="inline">
				<Toggle value={s.exactTimes} onChange={(v) => update({ ...s, exactTimes: v })} />
			</Field>
			<Field label="Open the source when clicked" childrenLayout="inline">
				<Toggle value={s.links} onChange={(v) => update({ ...s, links: v })} />
			</Field>
				</div>
			)}
			{where === 'library' && (
				<div>
					<Field label="Where to show it in the Library" description="If the chosen spot can't be found or has no room, the card moves to the right column or the header image." childrenLayout="below">
						<Dropdown rgOptions={LIB_PLACEMENTS.map(([id, label]) => opt(id, label))} selectedOption={lib.placement} onChange={(o: any) => setLib({ placement: o.data })} />
					</Field>
					<Field label="What to show in the Library, and in what order" childrenLayout="below">
						<ItemList s={lib} set={(n) => setLib({ items: n.items })} />
					</Field>
					<Field label="Colour scores" childrenLayout="inline">
						<Toggle value={lib.colors} onChange={(v) => setLib({ colors: v })} />
					</Field>
					<Field label="Exact playtimes" childrenLayout="inline">
						<Toggle value={lib.exactTimes} onChange={(v) => setLib({ exactTimes: v })} />
					</Field>
					<Field label="Open the source when clicked" childrenLayout="inline">
						<Toggle value={lib.links} onChange={(v) => setLib({ links: v })} />
					</Field>
				</div>
			)}
			<Field label="Keep ratings for" description="How long results are cached before they are loaded again." childrenLayout="below">
				<Dropdown
					rgOptions={[opt(6, '6 hours'), opt(24, '1 day'), opt(72, '3 days'), opt(168, '1 week')]}
					selectedOption={s.cacheHours}
					onChange={(o: any) => update({ ...s, cacheHours: o.data })}
				/>
			</Field>

			<Field label="Maintenance" description="Load the ratings again, or put these settings back to how they came." childrenLayout="below">
				<div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
					<DialogButton style={{ width: 'auto' }} onClick={() => backend.clearRatingsCache().then((ok: unknown) => { clearRatingsMemory(); setMsg(ok === false ? "Couldn't clear the cache. Try again in a moment." : 'Cache cleared.'); }, () => setMsg("Couldn't clear the cache. Try again in a moment."))}>
						Clear cached ratings
					</DialogButton>
					<ConfirmButton style={{ width: 'auto' }} onClick={() => update(DEFAULT_SETTINGS)}>
						Reset settings
					</ConfirmButton>
				</div>
			</Field>
			<div style={{ opacity: 0.6, fontSize: 12, marginTop: 10 }}>
				HowLongToBeat, Metacritic user and OpenCritic scores come from the Augmented Steam API. Metacritic critic score and Steam reviews come from Steam.
			</div>
			<Msg text={msg} />
		</div>
	);
};

