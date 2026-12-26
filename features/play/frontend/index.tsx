import { ConfirmButton, DialogButton, Dropdown, Field, Msg, Tabs, Toggle, OrderList } from '../../../frontend/suite/ui';
import { useEffect, useRef, useState } from 'react';
import { CARD_ITEMS, COUNTRIES, shownItems, DEFAULT_SETTINGS, getSettings, onSettings, PLACEMENTS, RANGES, setSettings, Settings } from '../shared/settings';
import { dur, firstDay, longDate, WEEKDAYS } from '../shared/util';
import { period, summarize } from '../shared/stats';
import { getHistory, loadHistory, reconcile, resetHistory, runningNow, startTracker, stopTracker, trackerStatus, onHistory } from './tracker';
import { applyPurchases, forgetPurchases, loadPriceData, openImport, priceInfo, refreshPrices, storeCountry } from './prices';
import { openInsights } from './dashboard';
import { handItems } from './manual';
import { startLibraryCard } from './libraryCard';
import { AppearanceSettings } from './appearanceSettings';

// Settings page (Millennium's plugin panel). Same layout as the other Vaporkit features:
// a row of tabs, then Steam's own fields.

const opt = (data: any, label: string) => ({ data, label });
const auto: React.CSSProperties = { width: 'auto' };
const note: React.CSSProperties = { opacity: 0.6, fontSize: 12, marginTop: 10, marginBottom: 12, lineHeight: 1.5 };

type PageProps = { s: Settings; update: (n: Settings) => void; setMsg: (m: string) => void };

/** Uses the live data, so the numbers move while a game runs. */
function useTick() {
	const [, set] = useState(0);
	useEffect(() => onHistory(() => set((n) => n + 1)) as () => void, []);
}

const Overview = ({ s, setMsg }: PageProps) => {
	useTick();
	const [ready, setReady] = useState(!!getHistory());
	useEffect(() => {
		loadHistory().then(() => setReady(true));
	}, []);
	const h = getHistory();
	const st = trackerStatus();
	// same numbers as the Insights window
	const fd = firstDay(s.weekStart);
	let week = 0;
	let month = 0;
	let games = 0;
	if (h) {
		const live = runningNow();
		const w = summarize(h, period('week', 0, fd, h.since), live, handItems());
		week = w.total;
		games = w.games.length;
		month = summarize(h, period('month', 0, fd, h.since), live, handItems()).total;
	}
	const tile = (v: string, k: string) => (
		<div style={{ flex: 1, background: 'var(--sph-fill,#ffffff0d)', borderRadius: 4, padding: '10px 6px', textAlign: 'center' }}>
			<div style={{ fontSize: 20, fontWeight: 600, color: 'var(--sph-strong,#fff)' }}>{v}</div>
			<div style={{ fontSize: 10, letterSpacing: 0.6, textTransform: 'uppercase', opacity: 0.6, marginTop: 4 }}>{k}</div>
		</div>
	);
	return (
		<div>
			<div style={{ display: 'flex', gap: 8, margin: '4px 0 12px' }}>
				{tile(ready ? dur(week) : '…', 'This week')}
				{tile(ready ? dur(month) : '…', 'This month')}
				{tile(ready ? String(games) : '…', games === 1 ? 'Game played this week' : 'Games played this week')}
			</div>
			<div style={{ display: 'flex', justifyContent: 'center', margin: '6px 0 4px' }}>
				<DialogButton
					style={{ width: 'auto', minWidth: 220 }}
					onClick={() =>
						openInsights()
							.then((ok) => {
								if (!ok) setMsg('Open the main Steam window first.');
							})
							.catch((e) => setMsg(`Couldn’t open Insights: ${e}`))
					}
				>
					Open Playtime Insights
				</DialogButton>
			</div>
			<div style={{ ...note, textAlign: 'center' }}>
				{!s.tracking
					? 'Tracking is off (Tracking tab), so nothing new is recorded.'
					: st.since
						? `Tracking since ${longDate(new Date(st.since))} · ${st.days} day${st.days === 1 ? '' : 's'} recorded · ${st.sessions} session${st.sessions === 1 ? '' : 's'}${st.running ? ' · a game is running' : ''}`
						: 'Starting…'}
				{st.canSave === false && (
					<div style={{ color: '#ff9d4d', marginTop: 6 }}>
						Your playtime file couldn’t be opened. New play is kept and added to it as soon as it opens (tried again every few minutes). Check that the millennium-playtime-insights folder in your Steam folder isn’t locked or read-only.
					</div>
				)}
				<br />
				Steam doesn't keep a day-by-day history, so the charts fill in from the day you turned Playtime Insights on. The Insights window also opens from the "Your playtime" card on a game's page.
			</div>
		</div>
	);
};

const Tracking = ({ s, update, setMsg }: PageProps) => {
	const autoDay = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][firstDay(-1)];
	return (
		<div>
			<Field label="Record my playtime" description="Notes when a game starts and stops. While you aren't playing it only checks Steam's totals every 30 minutes." childrenLayout="inline">
				<Toggle value={s.tracking} onChange={(v) => update({ ...s, tracking: v })} />
			</Field>
			<Field label="Count non-Steam games" description="Games you added to the library yourself." childrenLayout="inline">
				<Toggle value={s.nonSteam} onChange={(v) => update({ ...s, nonSteam: v })} />
			</Field>
			<Field label="Count software" description="Editing tools and other apps Steam also counts as playtime. Apps that run all day (like Wallpaper Engine) would fill every day, so this is off by default." childrenLayout="inline">
				<Toggle value={s.software} onChange={(v) => update({ ...s, software: v })} />
			</Field>
			<Field label="Week starts on" childrenLayout="below">
				<Dropdown
					rgOptions={[opt(-1, `Automatic (${autoDay})`), ...[1, 0, 6].map((d) => opt(d, WEEKDAYS[d] === 'Sat' ? 'Saturday' : WEEKDAYS[d] === 'Sun' ? 'Sunday' : 'Monday'))]}
					selectedOption={s.weekStart}
					onChange={(o: any) => update({ ...s, weekStart: o.data })}
				/>
			</Field>
			<Field label="Clock in the “When you play” chart" childrenLayout="below">
				<Dropdown rgOptions={[opt(true, '24-hour (18:00)'), opt(false, '12-hour (6pm)')]} selectedOption={s.clock24} onChange={(o: any) => update({ ...s, clock24: o.data })} />
			</Field>
			<Field label="Insights window opens on" childrenLayout="below">
				<Dropdown rgOptions={RANGES.map(([id, l]) => opt(id, l))} selectedOption={s.range} onChange={(o: any) => update({ ...s, range: o.data })} />
			</Field>
			<Field label="Year in review" description="Highlights of the year in the Insights window’s Year view: most played, busiest day, longest streak and more." childrenLayout="inline">
				<Toggle value={s.recap} onChange={(v) => update({ ...s, recap: v })} />
			</Field>
			<Field label="Maintenance" childrenLayout="below">
				<div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
					<DialogButton style={auto} onClick={() =>
							reconcile()
								.then((r) =>
									setMsg(
										r === 'done'
											? 'Checked Steam’s playtime totals.'
											: r === 'off'
												? 'Tracking is off, so nothing was checked.'
												: r === 'notyet'
													? 'Your playtime file isn’t open yet, so this waits until it is.'
													: 'Steam’s library hasn’t loaded yet. Try again in a moment.',
									),
								)
								.catch(() => setMsg('Couldn’t check. Try again.'))
						}>
						Check Steam totals now
					</DialogButton>
					<ConfirmButton style={auto} ask="Press again to erase" onClick={() => void resetHistory().then(() => setMsg(s.tracking ? 'Recorded history erased. Tracking starts again from now. Time added by hand is kept.' : 'Recorded history erased. Turn on tracking to start recording again. Time added by hand is kept.'))}>
						Erase recorded history
					</ConfirmButton>
				</div>
			</Field>
			<div style={note}>
				Play on other devices (Steam Deck, another PC) is added when Steam’s totals change: on the day Steam says you last played, then the days before it (up to 12 hours a day), without the time of day. Two games running at once count once in the totals. Time added by hand (Insights window, “Added by hand”) is kept in its own file and never changes Steam’s numbers; erasing the recorded history keeps it. Data is saved in the millennium-playtime-insights folder inside your Steam folder, separately for each Steam account; exports go to its exports folder.
			</div>
		</div>
	);
};

const Cost = ({ s, update, setMsg }: PageProps) => {
	const [busy, setBusy] = useState('');
	const [cc, setCc] = useState('');
	const [imp, setImp] = useState<{ games: number; purchases: number; at: number }>();
	const live = useRef(true);
	const [, force] = useState(0);
	useEffect(() => {
		loadPriceData().then(() => {
			force((n) => n + 1);
			applyPurchases().then(setImp).catch(() => {});
		});
		storeCountry(s).then(setCc);
		return () => {
			live.current = false;
		};
	}, []);
	const { prices } = priceInfo();
	const startImport = () => {
		setMsg('Reading your purchase history in the Store window… this page updates when it’s done. If the Store window shows an error, close it and try again.');
		openImport()
			.then((r) => {
				if (!live.current) return;
				if (r) {
					setImp(r);
					setMsg(`Purchase history read: ${r.purchases} purchases, prices found for ${r.games} games.`);
				} else setMsg('The purchase history wasn’t read. Try again, and keep the Store window open until it says Done.');
			})
			.catch(() => {});
	};
	const country = s.country === 'auto' ? `Automatic${cc ? ` (${COUNTRIES.find((c) => c[0] === cc)?.[1] ?? cc})` : ''}` : '';
	return (
		<div>
			<Field label="Price used for cost per hour" description="What you paid always comes first (purchase history below, or a price you type in the Insights window)." childrenLayout="below">
				<Dropdown
					rgOptions={[opt('regular', 'Store price without discount'), opt('current', 'Store price today (with sale)'), opt('off', 'Off (hide cost per hour)')]}
					selectedOption={s.basis}
					onChange={(o: any) => update({ ...s, basis: o.data })}
				/>
			</Field>
			{s.basis !== 'off' && (
				<>
					<Field label="Store country" childrenLayout="below">
						<Dropdown
							rgOptions={[opt('auto', country || 'Automatic (my Steam account)'), ...COUNTRIES.map(([c, n]) => opt(c, n))]}
							selectedOption={s.country}
							onChange={(o: any) => update({ ...s, country: o.data })}
						/>
					</Field>
					<Field label="Show cost per hour after" description="Too little play makes the number meaningless." childrenLayout="below">
						<Dropdown
							rgOptions={[0, 1, 2, 5, 10].map((h) => opt(h, h ? `${h} hour${h === 1 ? '' : 's'} played` : 'Any playtime'))}
							selectedOption={s.minHours}
							onChange={(o: any) => update({ ...s, minHours: o.data })}
						/>
					</Field>
					<Field label="Library value" description="Shows in the Insights window what all your games are worth next to what you paid. Also loads the store prices of games you haven’t played." childrenLayout="inline">
						<Toggle value={s.libValue} onChange={(v) => update({ ...s, libValue: v })} />
					</Field>
					<Field label="Update store prices" childrenLayout="below">
						<Dropdown rgOptions={[opt(1, 'Every day'), opt(7, 'Every week'), opt(30, 'Every month')]} selectedOption={s.priceDays} onChange={(o: any) => update({ ...s, priceDays: o.data })} />
					</Field>
					<Field
						label="Store prices"
						description={prices ? `${Object.keys(prices.items).length} games, ${prices.cur || 'unknown currency'}, updated ${longDate(new Date(prices.at))}` : 'Not loaded yet. They load shortly after Steam starts.'}
						childrenLayout="below"
					>
						<DialogButton
							style={auto}
							disabled={!!busy}
							onClick={async () => {
								setBusy('…');
								const r = await refreshPrices(true, (d, t) => setBusy(`${d} / ${t}`)).catch((e) => String(e));
								setBusy('');
								setMsg(r);
							}}
						>
							{busy ? `Updating ${busy}` : 'Update prices now'}
						</DialogButton>
					</Field>
					<Field
						label="What I paid (purchase history)"
						description={
							imp
								? `Read ${longDate(new Date(imp.at))}: ${imp.purchases} purchases, prices for ${imp.games} games. Bundles are split by store price, so those are approximate.`
								: 'Reads store.steampowered.com/account/history in the Store window once, and matches purchases to your games. Gifts you received count as their store price unless you type 0.'
						}
						childrenLayout="below"
					>
						<div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
							<DialogButton style={auto} onClick={startImport}>
								{imp ? 'Read again' : 'Read my purchase history'}
							</DialogButton>
							{imp && (
								<DialogButton
									style={auto}
									onClick={() =>
										forgetPurchases().then(() => {
											setImp(undefined);
											setMsg('Purchase history removed from this PC (prices you typed are kept).');
										})
									}
								>
									Forget these prices
								</DialogButton>
							)}
						</div>
					</Field>
				</>
			)}
			<div style={note}>Store prices come from Steam’s public price API (one request per 100 games). Your purchase history never leaves your PC.</div>
		</div>
	);
};

const CardItems = ({ s, update }: Pick<PageProps, 's' | 'update'>) => {
	const items = s.card.items;
	const set = (list: Settings['card']['items']) => update({ ...s, card: { ...s.card, items: list } });
	return <OrderList items={items} name={(it) => CARD_ITEMS.find((c) => c.id === it.id)!.label} onChange={set} />;
};

const Library = ({ s, update }: PageProps) => {
	const on = shownItems(s).length;
	return (
		<div>
			<Field label="Where to show “Your playtime”" description="On a game’s page in the Library." childrenLayout="below">
				<Dropdown rgOptions={PLACEMENTS.map(([id, l]) => opt(id, l))} selectedOption={s.card.placement} onChange={(o: any) => update({ ...s, card: { ...s.card, placement: o.data } })} />
			</Field>
			{s.card.placement !== 'off' && (
				<>
					<Field label="What to show, and in what order" description={!on ? (!s.card.items.some((i) => i.on)
										? 'Nothing selected, so the card is hidden.'
										: [s.card.placement === 'playbar' && s.card.items.some((i) => i.on && i.id === 'total') ? 'Total is left out in the play bar' : '', s.basis === 'off' && s.card.items.some((i) => i.on && i.id === 'cph') ? 'cost per hour is turned off (Cost per hour tab)' : '']
												.filter(Boolean)
												.join(' and ')
												.replace(/^./, (c) => c.toUpperCase()) + ', so the card is hidden.') : s.card.placement === 'playbar' ? `${on} shown. In the play bar, Total is left out (Steam shows it already).` : `${on} shown.`} childrenLayout="below">
						<CardItems s={s} update={update} />
					</Field>
					<Field label="“Insights” link on the card" childrenLayout="inline">
						<Toggle value={s.card.link} onChange={(v) => update({ ...s, card: { ...s.card, link: v } })} />
					</Field>
				</>
			)}
			<div style={note}>Changes show on the library page right away.</div>
		</div>
	);
};

type Tab = 'overview' | 'tracking' | 'cost' | 'library' | 'look';
const TABS: [Tab, string][] = [
	['overview', 'Overview'],
	['tracking', 'Tracking'],
	['cost', 'Cost'],
	['library', 'Library card'],
	['look', 'Colours & look'],
];

function resetTab(s: Settings, tab: Tab): Settings {
	const d = DEFAULT_SETTINGS;
	if (tab === 'tracking') return { ...s, tracking: d.tracking, nonSteam: d.nonSteam, software: d.software, weekStart: d.weekStart, clock24: d.clock24, range: d.range, recap: d.recap };
	if (tab === 'cost') return { ...s, basis: d.basis, country: d.country, minHours: d.minHours, priceDays: d.priceDays, libValue: d.libValue };
	if (tab === 'library') return { ...s, card: { ...d.card, items: d.card.items.map((i) => ({ ...i })) } };
	if (tab === 'look') return { ...s, theme: d.theme };
	return s;
}

const SettingsPage = () => {
	const [s, setS] = useState<Settings>();
	const [tab, setTab] = useState<Tab>('overview');
	const [msg, setMsg] = useState('');
	useEffect(() => {
		getSettings().then(setS);
		return onSettings(setS) as () => void;
	}, []);
	if (!s) return <div style={{ opacity: 0.7 }}>Loading…</div>;
	const update = (n: Settings) => {
		const was = s;
		setSettings(n);
		if (n.tracking !== was.tracking) (n.tracking ? startTracker() : stopTracker()).catch(() => {});
		if (n.country !== was.country || (n.basis !== was.basis && was.basis === 'off') || (n.libValue && !was.libValue)) setTimeout(() => refreshPrices(false).catch(() => {}), 600);
	};
	const props = { s, update, setMsg };
	return (
		<div>
			{/* all five tabs on one row, the same width */}
			<Tabs tabs={TABS} value={tab} onChange={(id) => { setTab(id); setMsg(''); }} />
			{tab === 'overview' && <Overview {...props} />}
			{tab === 'tracking' && <Tracking {...props} />}
			{tab === 'cost' && <Cost {...props} />}
			{tab === 'library' && <Library {...props} />}
			{tab === 'look' && <AppearanceSettings s={s} update={update} />}
			{tab !== 'overview' && tab !== 'look' && (
				<Field label="Maintenance" description="Put the settings on this tab back to how they came." childrenLayout="below">
					<ConfirmButton onClick={() => update(resetTab(s, tab))}>Reset this tab</ConfirmButton>
				</Field>
			)}
			<Msg text={msg} />
		</div>
	);
};

function start() {
	// well after Steam's and Millennium's own startup
	setTimeout(() => startTracker().catch(() => {}), 10000);
	setTimeout(() => startLibraryCard().catch(() => {}), 9000);
	setTimeout(() => refreshPrices(false).catch(() => {}), 90000);
	// a purchase-history read finished in the store window: use it (a file read, nothing more)
	setTimeout(() => applyPurchases().catch(() => {}), 60000);
}

/** This feature's settings, shown in the Vaporkit settings window. */
export const Page = SettingsPage;

/** Called once when the feature is on (and its old separate plugin is not). */
export function startFeature() {
	try {
		start();
	} catch {}
}
