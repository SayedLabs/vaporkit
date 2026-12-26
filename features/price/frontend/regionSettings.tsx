import { Chip, ConfirmButton, Dropdown, Field, Toggle } from '../../../frontend/suite/ui';
import { currentLang, tr } from '../../../frontend/suite/i18n';
import { COUNTRIES, countryName, DEFAULT_SETTINGS, MAX_REGIONS, Settings } from '../shared/settings';
import { REGION_PRESETS } from '../shared/regions';

// "Region compare" tab: which countries the price box compares, and how.

const opt = (data: any, label: string) => ({ data, label });

type Props = { s: Settings; update: (n: Settings) => void };

export const RegionSettings = ({ s, update }: Props) => {
	const section = s.sections.find((x) => x.id === 'regional');
	const on = !!section?.on;
	const picked = s.regionalCountries;
	const setOn = (v: boolean) => update({ ...s, sections: s.sections.map((x) => (x.id === 'regional' ? { ...x, on: v } : x)) });
	const toggle = (cc: string) => {
		if (picked.includes(cc)) update({ ...s, regionalCountries: picked.filter((c) => c !== cc) });
		else if (picked.length < MAX_REGIONS) update({ ...s, regionalCountries: [...picked, cc] });
	};
	const same = (a: string[], b: string[]) => a.length === b.length && a.every((c, i) => c === b[i]);
	// countries typed in by hand in older versions still get a chip, so they can be removed
	const extra: [string, string][] = picked.filter((c) => !COUNTRIES.some(([x]) => x === c)).map((c) => [c, countryName(c)]);
	const sorted = [...COUNTRIES, ...extra].sort((a, b) => tr(a[1]).localeCompare(tr(b[1]), currentLang()));

	return (
		<div>
			<Field label="Show region price compare" description="Adds a part to the price box: the game's price in other Steam regions, converted to your currency." childrenLayout="inline">
				<Toggle value={on} onChange={setOn} />
			</Field>

			<div style={{ opacity: on ? 1 : 0.45, pointerEvents: on ? 'auto' : 'none' }}>
				<Field label="Quick pick" description="Replaces the list below with a ready-made set of countries." childrenLayout="below">
					<div className="vk-chips three">
						{REGION_PRESETS.map((p) => {
							const cc = p.cc.slice(0, MAX_REGIONS);
							const active = same(picked, cc);
							return (
								<Chip key={p.id} on={active} onClick={() => update({ ...s, regionalCountries: cc })}>
									{p.label}
								</Chip>
							);
						})}
					</div>
				</Field>

				<Field
					label={`Countries (${picked.length} of ${MAX_REGIONS})`}
					description="Click to add or remove. Your own country is always shown, highlighted."
					childrenLayout="below"
				>
					<div className="vk-chips">
						{sorted.map(([cc, name]) => {
							const sel = picked.includes(cc);
							return (
								<Chip key={cc} on={sel} disabled={!sel && picked.length >= MAX_REGIONS} onClick={() => toggle(cc)}>
									<b>{cc}</b>
									{name}
								</Chip>
							);
						})}
					</div>
				</Field>

				<Field label="Compare prices in" childrenLayout="below">
					<Dropdown
						rgOptions={[opt('store', 'My store currency'), opt('USD', 'US dollar (USD)'), opt('EUR', 'Euro (EUR)')]}
						selectedOption={s.regionCurrency}
						onChange={(o: any) => update({ ...s, regionCurrency: o.data })}
					/>
				</Field>
				<Field label="Order" childrenLayout="below">
					<Dropdown
						rgOptions={[opt('cheap', 'Cheapest first'), opt('list', 'The order I picked them in')]}
						selectedOption={s.regionSort}
						onChange={(o: any) => update({ ...s, regionSort: o.data })}
					/>
				</Field>
				<Field label="Bars" description="Green grows left when a region is cheaper than yours, red grows right when it costs more." childrenLayout="inline">
					<Toggle value={s.regionBars} onChange={(v: boolean) => update({ ...s, regionBars: v })} />
				</Field>
				<Field label="Summary tiles" description="Cheapest, your price and most expensive, above the list." childrenLayout="inline">
					<Toggle value={s.regionTiles} onChange={(v: boolean) => update({ ...s, regionTiles: v })} />
				</Field>
				<Field label="Maintenance" description="Put these settings back to how they came." childrenLayout="below">
					<ConfirmButton
						style={{ width: 'auto' }}
						onClick={() =>
							update({
								...s,
								regionalCountries: [...DEFAULT_SETTINGS.regionalCountries],
								regionCurrency: DEFAULT_SETTINGS.regionCurrency,
								regionSort: DEFAULT_SETTINGS.regionSort,
								regionBars: DEFAULT_SETTINGS.regionBars,
								regionTiles: DEFAULT_SETTINGS.regionTiles,
							})
						}
					>
						Reset settings
					</ConfirmButton>
				</Field>
			</div>
			<div style={{ opacity: 0.6, fontSize: 12, marginTop: 10 }}>
				Prices come from Steam itself, one small request per country, kept as long as "Keep prices for" on the Price History page. Exchange rates come from
				ExchangeRate-API (open.er-api.com) and are kept for 12 hours. Converted prices are approximate.
			</div>
		</div>
	);
};
