import { ConfirmButton, DialogButton, Dropdown, Field, Msg, OrderList, TextField, Toggle } from '../../../frontend/suite/ui';
import { useEffect, useState } from 'react';
import { COUNTRIES, DEFAULT_SETTINGS, SECTIONS, Settings } from '../shared/settings';
import { isAlert, loadTargets, loadWishState, setTarget, WishState, WishTargets } from '../shared/wishlist';
import { formatMoney } from '../shared/sources';
import { openInSteam, runWishlistCheck, saveLibrarySnapshot, startBackground, statsUrl } from './background';
export { openInSteam, statsUrl };
import { RatingsSettings } from './ratingsSettings';
import { AppearanceSettings } from './appearanceSettings';
import { RegionSettings } from './regionSettings';
import { setPrice, usePrice } from './store';

// Price History settings pages (shown inside the Vaporkit settings window).
// The boxes live on store pages (webview/); background work is in background.ts.

const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', borderBottom: '1px solid var(--sph-line, #ffffff12)' };
const small: React.CSSProperties = { width: 'auto', minWidth: 0, padding: '2px 10px', height: 26, lineHeight: '22px' };

const SectionList = ({ s, set }: { s: Settings; set: (n: Settings) => void }) => (
	<OrderList
		items={s.sections}
		onChange={(sections) => set({ ...s, sections })}
		name={(it) => {
			const meta = SECTIONS.find((x) => x.id === it.id)!;
			return (
				<>
					{meta.label}
					{meta.needsKey && <span style={{ color: 'var(--sph-muted)', fontSize: 11 }}> (needs API key)</span>}
				</>
			);
		}}
	/>
);

type PageProps = { s: Settings; update: (n: Settings) => void; setMsg: (m: string) => void };

const PricesSettings = ({ s, update, setMsg }: PageProps) => {
	const [hasKey, setHasKey] = useState<boolean>();
	const [key, setKey] = useState('');

	useEffect(() => {
		backend
			.hasItadKey()
			.then((v) => setHasKey(!!v))
			.catch(() => setHasKey(false));
	}, []);

	const saveKey = async () => {
		const ok = await backend.setItadKey(key.trim()).catch(() => false);
		if (ok !== true) return setMsg("Couldn't save the key. Try again in a moment.");
		setHasKey(!!key.trim());
		setKey('');
		setMsg(key.trim() ? 'Key saved. Open any game in the Store to see its price history.' : 'Key removed.');
	};

	return (
		<div>
			<Field label="Country for prices and discounts" description="Automatic uses the country of your Steam account." childrenLayout="below">
				<Dropdown
					rgOptions={[opt('auto', 'Automatic (my Steam account)'), ...COUNTRIES.map(([c, n]) => opt(c, n))]}
					selectedOption={s.country}
					onChange={(o: any) => update({ ...s, country: o.data })}
				/>
			</Field>

			<Field label="What to show, and in what order" description="Turn items on or off and move them with the arrows." childrenLayout="below">
				<SectionList s={s} set={update} />
			</Field>

			<Field label="Where to show the box" childrenLayout="below">
				<Dropdown
					rgOptions={[opt('below', 'Below the Buy box'), opt('above', 'Above the Buy box')]}
					selectedOption={s.position}
					onChange={(o: any) => update({ ...s, position: o.data })}
				/>
			</Field>
			<Field label="Start collapsed" description="Show only a one-line summary until you click it." childrenLayout="below">
				<Toggle value={s.collapsed} onChange={(v) => update({ ...s, collapsed: v })} />
			</Field>
			<Field label="Default chart range" childrenLayout="below">
				<Dropdown
					rgOptions={[opt(90, '3 months'), opt(365, '1 year'), opt(1095, '3 years'), opt(0, 'All time')]}
					selectedOption={s.chartRange}
					onChange={(o: any) => update({ ...s, chartRange: o.data })}
				/>
			</Field>
			<Field label='"Near historical low" badge' description="Shown when the price is within this much of the lowest ever." childrenLayout="below">
				<Dropdown
					rgOptions={[opt(0, 'Off'), opt(5, 'Within 5%'), opt(10, 'Within 10%'), opt(15, 'Within 15%'), opt(20, 'Within 20%')]}
					selectedOption={s.nearLowPercent}
					onChange={(o: any) => update({ ...s, nearLowPercent: o.data })}
				/>
			</Field>
			<Field label="Keep prices for" description="How long prices are cached before they are loaded again." childrenLayout="below">
				<Dropdown
					rgOptions={[opt(1, '1 hour'), opt(6, '6 hours'), opt(24, '1 day')]}
					selectedOption={s.cacheHours}
					onChange={(o: any) => update({ ...s, cacheHours: o.data })}
				/>
			</Field>

			<Field
				label="IsThereAnyDeal API key"
				description={
					hasKey
						? 'A key is saved: the price history chart and sale stats are on.'
						: 'Needed for the price history chart and sale stats. Get a free key at isthereanydeal.com → Settings → API Keys (Register app).'
				}
				childrenLayout="below"
			>
				<div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
					<div style={{ flex: 1 }}>
						<TextField placeholder={hasKey ? 'A key is saved' : 'Paste your key'} label="IsThereAnyDeal API key" value={key} onChange={(e: any) => setKey(e?.target?.value ?? '')} />
					</div>
					<DialogButton onClick={saveKey} style={{ width: 'auto', minWidth: 80 }}>
						{key.trim() || !hasKey ? 'Save' : 'Remove'}
					</DialogButton>
				</div>
			</Field>

			<Field label="Maintenance" description="Load the prices again, or put these settings back to how they came." childrenLayout="below">
				<div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
					<DialogButton style={{ width: 'auto' }} onClick={() => backend.clearPriceCache().then((ok: unknown) => setMsg(ok === false ? "Couldn't clear the cache. Try again in a moment." : 'Cache cleared.'), () => setMsg("Couldn't clear the cache. Try again in a moment."))}>
						Clear cached prices
					</DialogButton>
					<ConfirmButton
						style={{ width: 'auto' }}
						// only what this tab shows: the look, regions and wishlist options are kept
						onClick={() =>
							update({
								...s,
								country: DEFAULT_SETTINGS.country,
								sections: DEFAULT_SETTINGS.sections.map((d) => (d.id === 'regional' ? (s.sections.find((x) => x.id === 'regional') ?? d) : { ...d })),
								position: DEFAULT_SETTINGS.position,
								collapsed: DEFAULT_SETTINGS.collapsed,
								chartRange: DEFAULT_SETTINGS.chartRange,
								nearLowPercent: DEFAULT_SETTINGS.nearLowPercent,
								cacheHours: DEFAULT_SETTINGS.cacheHours,
							})
						}
					>
						Reset settings
					</ConfirmButton>
				</div>
			</Field>
			<div style={{ opacity: 0.6, fontSize: 12, marginTop: 10 }}>
				Prices come from IsThereAnyDeal and Steam. Player counts come from Steam. Nothing is read from SteamDB.
			</div>
		</div>
	);
};

const opt = (data: any, label: string) => ({ data, label });

const StatsSettings = ({ setMsg }: PageProps) => (
	<div>
		<Field
			label="Account stats"
			description="Opens in the Steam store window; nothing runs until you open it."
			childrenLayout="below"
		>
			<div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
				<DialogButton style={{ width: 'auto' }} onClick={() => saveLibrarySnapshot().catch(() => 0).then(() => openInSteam(statsUrl))}>
					Open account stats
				</DialogButton>
				<DialogButton style={{ width: 'auto' }} onClick={() => saveLibrarySnapshot().then((n) => setMsg(n ? `Library data updated (${n} games).` : 'Could not read the library.'), () => setMsg("Couldn't save the library data. Try again in a moment."))}>
					Refresh library data
				</DialogButton>
			</div>
		</Field>
		<div style={{ opacity: 0.6, fontSize: 12, marginTop: 10 }}>
			Playtime comes from your Steam library. Spending is added up from your Steam purchase history (store.steampowered.com/account/history) and is kept for a day.
		</div>
	</div>
);

/** Target prices: changed here or set in the Price history box on a game's store page. */
const TargetList = ({ setMsg }: { setMsg: (m: string) => void }) => {
	const [list, setList] = useState<WishTargets>();
	const [failed, setFailed] = useState(false);
	const [edit, setEdit] = useState<Record<string, string>>({});
	useEffect(() => {
		loadTargets()
			.then(setList)
			.catch(() => setFailed(true));
	}, []);
	if (failed)
		return (
			<Field label="Target prices" description="Couldn't read the saved target prices right now. Nothing was changed; reopen this page to try again." childrenLayout="below">
				{null}
			</Field>
		);
	if (!list) return null;
	const ids = Object.keys(list).sort((a, b) => (list[a].name ?? a).localeCompare(list[b].name ?? b));
	const save = async (id: string) => {
		const typed = String(edit[id] ?? '').trim();
		const v = Number(typed.replace(',', '.'));
		if (!typed || !Number.isFinite(v) || v < 0) return setMsg('Enter a price, for example 20 or 19.99.');
		try {
			// the target keeps the currency it was set in
			setList(await setTarget(Number(id), { ...list[id], price: v }));
			setEdit(({ [id]: _, ...rest }) => rest);
			setMsg('Target saved.');
		} catch (e: any) {
			setMsg(String(e?.message ?? "Couldn't save the target price."));
		}
	};
	const clear = async (id: string) => {
		try {
			setList(await setTarget(Number(id), undefined));
			setMsg('Target removed.');
		} catch (e: any) {
			setMsg(String(e?.message ?? "Couldn't save the target price."));
		}
	};
	return (
		<Field
			label="Target prices"
			description={ids.length ? 'Games with a target alert only when they reach it (any discount, any alert type).' : "None yet. Set one in the Price history box on a game's store page."}
			childrenLayout="below"
		>
			{ids.map((id) => (
				<div key={id} style={{ ...row, fontSize: 13 }}>
					<span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{list[id].name || `App ${id}`}</span>
					{edit[id] !== undefined ? (
						<>
							<div style={{ width: 90 }}>
								<TextField value={edit[id]} onChange={(e: any) => setEdit({ ...edit, [id]: e?.target?.value ?? '' })} />
							</div>
							<span style={{ opacity: 0.7 }}>{list[id].currency}</span>
							<DialogButton style={small} onClick={() => save(id)}>
								Save
							</DialogButton>
						</>
					) : (
						<DialogButton style={small} onClick={() => setEdit({ ...edit, [id]: String(list[id].price) })}>
							{formatMoney(list[id].price, list[id].currency)}
						</DialogButton>
					)}
					<DialogButton style={small} onClick={() => clear(id)}>
						Clear
					</DialogButton>
				</div>
			))}
		</Field>
	);
};

const WishlistSettings = ({ s, update, setMsg }: PageProps) => {
	const [st, setSt] = useState<WishState>();
	const [busy, setBusy] = useState(false);
	useEffect(() => {
		loadWishState().then(setSt).catch(() => {});
	}, []);
	const check = async () => {
		setBusy(true);
		try {
			const r = await runWishlistCheck();
			if (r) setSt(r);
			setMsg(r?.error ? r.error : 'Wishlist checked.');
		} catch (e: any) {
			setMsg('Check failed: ' + String(e?.message ?? e));
		} finally {
			setBusy(false);
		}
	};
	const alerts = (st?.deals ?? []).filter((d) => isAlert(d, s));
	return (
		<div>
			<Field label="Check my wishlist" description="One small request for the wishlist and one for its prices." childrenLayout="below">
				<Dropdown
					rgOptions={[opt(0, 'Only when I press Check now'), opt(3, 'Every 3 hours'), opt(6, 'Every 6 hours'), opt(12, 'Every 12 hours'), opt(24, 'Once a day')]}
					selectedOption={s.wishlistEvery}
					onChange={(o: any) => update({ ...s, wishlistEvery: o.data })}
				/>
			</Field>
			<Field label="Alert me when a game is" childrenLayout="below">
				<Dropdown
					rgOptions={[opt('sale', 'On sale'), opt('nearLow', 'On sale near its lowest price ever'), opt('low', 'At its lowest price ever')]}
					selectedOption={s.wishlistAlert}
					onChange={(o: any) => update({ ...s, wishlistAlert: o.data })}
				/>
			</Field>
			<Field label="Smallest discount" childrenLayout="below">
				<Dropdown
					rgOptions={[0, 10, 20, 30, 50, 75].map((n) => opt(n, n ? `${n}% or more` : 'Any discount'))}
					selectedOption={s.wishlistMinCut}
					onChange={(o: any) => update({ ...s, wishlistMinCut: o.data })}
				/>
			</Field>
			<Field label="Show a notice in the Steam window" childrenLayout="inline">
				<Toggle value={s.wishlistToast} onChange={(v) => update({ ...s, wishlistToast: v })} />
			</Field>
			<Field
				label="Last check"
				description={
					st ? `${new Date(st.at).toLocaleString('en-US', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })} ${st.error ? '' : ` · ${st.total} wishlist games`} · ${alerts.length} match your alert${st.error ? ` · ${st.error}` : ''}` : 'Not checked yet.'
				}
				childrenLayout="below"
			>
				<div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
					<DialogButton style={{ width: 'auto' }} disabled={busy} onClick={check}>
						{busy ? 'Checking…' : 'Check now'}
					</DialogButton>
					<DialogButton style={{ width: 'auto' }} onClick={() => openInSteam('https://store.steampowered.com/account/history/#sph-wishlist')}>
						See all deals
					</DialogButton>
				</div>
			</Field>
			{st?.value && (
				<Field label="What your wishlist costs" description={`${st.value.games} game${st.value.games === 1 ? '' : 's'} with a price${st.value.unpriced ? `, ${st.value.unpriced} without one (not out yet, free, not sold in your country or no price found)` : ''}. Updated with every check.`} childrenLayout="below">
					<div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 8 }}>
						{(
							[
								['Today', st.value.now],
								['At full price', st.value.full],
								['At lowest ever', st.value.low],
							] as [string, number][]
						).map(([k, v]) => (
							<div key={k} style={{ textAlign: 'center', padding: '12px 6px', background: 'var(--sph-panel)', border: 'var(--sph-border)', borderRadius: 'var(--sph-radius)' }}>
								<div style={{ color: 'var(--sph-strong)', fontSize: 17, fontWeight: 600 }}>{formatMoney(v, st.value!.currency)}</div>
								<div style={{ color: 'var(--sph-muted)', fontSize: 11, marginTop: 3 }}>{k}</div>
							</div>
						))}
					</div>
				</Field>
			)}
			{alerts.slice(0, 8).map((d) => (
				<div key={d.appid} style={{ ...row, fontSize: 13 }}>
					<span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.name}</span>
					{d.cut > 0 && <span style={{ color: 'var(--sph-deal,#beee11)' }}>{`-${d.cut}%`}</span>}
					{d.targetUnchecked && <span style={{ opacity: 0.6, fontSize: 11 }}>target not checked</span>}
					{d.targetHit ? <span style={{ color: '#beee11', fontSize: 11 }}>target</span> : d.atLow && <span style={{ color: '#beee11', fontSize: 11 }}>lowest</span>}
				</div>
			))}
			<TargetList setMsg={setMsg} />
			<div style={{ opacity: 0.6, fontSize: 12, marginTop: 10 }}>
				Wishlist from Steam; prices from {st?.localised === 'all' ? 'the Steam store' : st?.source === 'augmented' ? 'Augmented Steam' : 'IsThereAnyDeal'}
				{st?.localised === 'all' ? ` (lowest-ever prices from ${st.source === 'augmented' ? 'Augmented Steam' : 'IsThereAnyDeal'})` : st?.localised === 'some' ? ' and the Steam store' : ''}. "Near" uses the threshold on the Price History page ({s.nearLowPercent || 10}%).
			</div>
		</div>
	);
};

export type PriceTab = 'prices' | 'regions' | 'ratings' | 'stats' | 'wishlist' | 'look';

/** One Price History settings page; the suite's sidebar picks which. */
export const PriceSettings = ({ tab }: { tab: PriceTab }) => {
	const s = usePrice();
	const [msg, setMsg] = useState('');
	const update = (n: Settings) =>
		setPrice(
			n,
			() => setMsg('Saved. Reopen a store page to see the change.'),
			() => setMsg("Couldn't save the settings file. The change is only kept until Steam restarts."),
		);
	if (!s) return <div style={{ opacity: 0.7 }}>Loading…</div>;
	const props = { s, update, setMsg };
	return (
		<div>
			{tab === 'prices' && <PricesSettings {...props} />}
			{tab === 'regions' && <RegionSettings s={s} update={update} />}
			{tab === 'ratings' && <RatingsSettings />}
			{tab === 'stats' && <StatsSettings {...props} />}
			{tab === 'wishlist' && <WishlistSettings {...props} />}
			{tab === 'look' && <AppearanceSettings s={s} update={update} />}
			<Msg text={msg} />
		</div>
	);
};

/** Background work: wishlist checks, library snapshot, ratings in the Library. */
export function start(opts: { ratings?: boolean } = {}) {
	startBackground(opts);
}
