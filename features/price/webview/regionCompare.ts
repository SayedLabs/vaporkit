// "Region price compare" section of the price box: the same game (or edition) in other Steam regions,
// converted to one currency, with bars that grow left (cheaper than you) or right (pricier) from the middle.
// The layout is mirrored around the bar: country + local price on the left, converted price + difference on the right.
import { countryName, Settings } from '../shared/settings';
import { convert, Rates, RegionRow } from '../shared/regions';

const B = '#sph-price-box';

export const REGION_CSS = `
${B} .sph-rg-head{display:flex;align-items:baseline;gap:10px;margin-bottom:8px}
${B} .sph-rg-head .sph-sub{margin:0}
${B} .sph-rg-sum{margin-inline-start:auto;color:var(--sph-muted);font-size:11px;white-space:nowrap}
${B} .sph-tiles.sph-t3{grid-template-columns:repeat(3,minmax(0,1fr));margin-bottom:10px}
${B} .sph-t3 .sph-tile{text-align:center;min-width:0}
${B} .sph-t3 .sph-v,${B} .sph-t3 .sph-s{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
${B} .sph-rg{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1.25fr) 18% minmax(0,1.25fr) minmax(0,1.1fr);column-gap:10px;font-size:13px;font-variant-numeric:tabular-nums}
${B} .sph-rg.sph-nobar{grid-template-columns:minmax(0,1.1fr) minmax(0,1.25fr) 1px minmax(0,1.25fr) minmax(0,1.1fr)}
${B} .sph-rg-row{display:grid;grid-column:1/-1;grid-template-columns:subgrid;align-items:center;min-height:18px;padding:5px 8px;margin:0 -8px;border-radius:var(--sph-radius-sm);border-bottom:1px solid var(--sph-line)}
${B} .sph-rg-row:last-child{border-bottom:0}
${B} .sph-rg-row:hover{background:var(--sph-fill)}
${B} .sph-rg-row.sph-me{background:var(--sph-accent-soft)}
${B} .sph-rg-row.sph-na,${B} .sph-rg-row.sph-wait{color:var(--sph-faint)}
${B} .sph-rg-cty{display:flex;align-items:center;gap:6px;min-width:0;white-space:nowrap}
${B} .sph-rg-cty span{overflow:hidden;text-overflow:ellipsis}
${B} .sph-rg-cc{flex:none;width:24px;text-align:center;font-size:10px;font-weight:bold;letter-spacing:.4px;color:var(--sph-muted);background:var(--sph-fill);border-radius:var(--sph-radius-sm);padding:1px 0}
${B} .sph-me .sph-rg-cc{color:var(--sph-accent-ink);background:var(--sph-accent)}
${B} .sph-rg-loc,${B} .sph-rg-conv{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
${B} .sph-rg-loc{display:flex;justify-content:flex-end;align-items:center;min-width:0;color:var(--sph-text)}
${B} .sph-rg-loc .sph-rg-p{overflow:hidden;text-overflow:ellipsis}
${B} .sph-na .sph-rg-loc,${B} .sph-wait .sph-rg-loc{color:inherit}
${B} .sph-rg-loc .sph-cut{flex:none;background:var(--sph-deal-bg);color:var(--sph-deal);font-size:10px;padding:0 4px;margin-inline-start:5px!important;border-radius:var(--sph-radius-sm)}
${B} .sph-rg-conv{text-align:start;color:var(--sph-strong)}
${B} .sph-rg-ap{display:inline-block;width:1.1em;color:var(--sph-muted)}
${B} .sph-rg-diff{text-align:end;white-space:nowrap}
${B} .sph-rg-diff.sph-lo{color:var(--sph-good)}
${B} .sph-rg-diff.sph-hi{color:var(--sph-bad)}
${B} .sph-rg-diff.sph-you{color:var(--sph-accent);font-size:11px;text-transform:uppercase;letter-spacing:.3px}
${B} .sph-rg-bar{position:relative;height:8px;align-self:center}
${B} .sph-rg-bar::before{content:"";position:absolute;inset:0;background:var(--sph-fill);border-radius:var(--sph-radius-sm)}
${B} .sph-rg-bar::after{content:"";position:absolute;left:50%;top:-3px;bottom:-3px;width:1px;background:var(--sph-line);transform:translateX(-.5px)}
${B} .sph-nobar .sph-rg-bar{height:auto;align-self:stretch;margin:-5px 0}
${B} .sph-nobar .sph-rg-bar::before{display:none}
${B} .sph-nobar .sph-rg-bar::after{top:0;bottom:0;left:0;transform:none}
${B} .sph-rg-bar i{position:absolute;top:0;bottom:0}
${B} .sph-rg-bar i.sph-l{right:50%;background:var(--sph-good);border-radius:var(--sph-radius-sm) 0 0 var(--sph-radius-sm)}
${B} .sph-rg-bar i.sph-r{left:50%;background:var(--sph-bad);border-radius:0 var(--sph-radius-sm) var(--sph-radius-sm) 0}
${B} .sph-rg-bar i.sph-dot{left:50%;width:8px;margin-left:-4px;background:var(--sph-accent);border-radius:50%;z-index:1}
${B} .sph-rg-foot{color:var(--sph-faint);font-size:11px;margin-top:6px;text-align:center}
`;

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const SHORT: Record<string, string> = {
	US: 'USA', GB: 'UK', AE: 'UAE', DE: 'Germany', FR: 'France', KR: 'South Korea', SA: 'Saudi Arabia', KZ: 'Kazakhstan', ZA: 'South Africa', NZ: 'New Zealand',
};
const nameOf = (cc: string) => SHORT[cc] ?? countryName(cc);
const pct = (d: number) => (Math.abs(d) < 0.005 ? 'Same price' : `${d < 0 ? '−' : '+'}${Math.max(1, Math.abs(Math.round(d * 100)))}%`);

/** Money with the currency's own number of decimals (no "¥8,123.47"). */
function money(v: number | undefined, c: string) {
	if (v === undefined || !Number.isFinite(v)) return '—';
	try {
		return new Intl.NumberFormat('en-US', { style: 'currency', currency: c || 'USD' }).format(v);
	} catch {
		return `${v.toFixed(2)} ${c}`;
	}
}

export interface RegionInput {
	/** one entry per country (same order as countries); undefined = still loading */
	rows?: (RegionRow | undefined)[];
	/** countries being compared, my own included */
	countries: string[];
	fx?: Rates;
	/** the exchange rates are still on their way */
	ratesPending?: boolean;
	/** edition key shown in the box ("app_1", "sub_2", ...) */
	selected: string;
	/** my store country */
	me: string;
	/** my current price for the selected edition, from the main box (its currency is the real store currency) */
	myPrice?: { price: number; currency: string; cut: number };
	/** my store currency (from the main box) */
	currency: string;
	settings: Settings;
}

type Line = {
	cc: string;
	row?: RegionRow;
	me: boolean;
	local?: { final: number; cut: number; formatted: string };
	currency: string;
	conv?: number;
	diff?: number;
};

export function regionBlock({ rows, countries, fx, ratesPending, selected, me, myPrice, currency: myCurrency, settings }: RegionInput): string {
	const title = `<div class="sph-sub">Region price compare</div>`;
	if (!rows) return `<div class="sph-rg-head">${title}</div><div class="sph-note">Loading prices in ${countries.length} region${countries.length === 1 ? '' : 's'}…</div>`;

	const lines: Line[] = countries.map((cc, i) => {
		const row = rows[i];
		const isMe = cc === me;
		let currency = row?.currency || (isMe ? myCurrency : '');
		let local: Line['local'] = row?.items[selected] ?? undefined;
		// my own price always matches the box above (my region row may be older than a sale that just started)
		if (isMe && myPrice && myPrice.price > 0 && (!local || currency !== myPrice.currency || Math.abs(local.final - myPrice.price) > 0.005)) {
			local = { final: myPrice.price, cut: myPrice.cut, formatted: money(myPrice.price, myPrice.currency) };
			currency = myPrice.currency;
		}
		return { cc, row, me: isMe, currency, local };
	});
	const myLine = lines.find((l) => l.me);
	const to = settings.regionCurrency === 'store' ? myLine?.currency || myCurrency || 'USD' : settings.regionCurrency;
	// without exchange rates nothing is converted (a few same-currency rows would look like a ranking)
	if (fx) for (const l of lines) if (l.local) l.conv = convert(l.local.final, l.currency, to, fx);
	let ref = myLine?.conv;
	if (ref === undefined && myPrice) ref = convert(myPrice.price, myPrice.currency, to, fx);
	// without exchange rates only same-currency rows could be compared, which would read as a full answer: compare nothing
	if (fx) for (const l of lines) if (l.conv !== undefined && ref) l.diff = l.conv / ref - 1;

	const loading = lines.filter((l) => !l.row && !(l.me && l.local)).length;
	// judged on the other countries only (my own row always has a price from the box)
	const done = lines.filter((l) => l.row && !l.me);
	if (!loading && done.length && !done.some((l) => l.local)) {
		const failed = done.some((l) => l.row?.failed);
		return `<div class="sph-rg-head">${title}</div><div class="sph-note">${failed ? 'Could not load prices for other regions from Steam. Try Refresh in a minute.' : 'This edition is not sold in any of the picked regions.'}</div>`;
	}

	if (settings.regionSort === 'cheap' && fx) {
		// cheapest first, then rows without an exchange rate, then still loading, then not sold / failed
		const key = (l: Line) => l.conv ?? (l.local ? 1e15 : !l.row ? 2e15 : 3e15);
		lines.sort((a, b) => key(a) - key(b));
	} else {
		lines.sort((a, b) => Number(b.me) - Number(a.me));
	}

	const priced = lines.filter((l) => l.conv !== undefined);
	const others = priced.filter((l) => !l.me && l.diff !== undefined);
	const cheaper = others.filter((l) => (l.diff as number) < -0.005).length;
	const sum = loading ? `Loading ${loading} more…` : fx && ref && others.length ? `Cheaper than yours in ${cheaper} of ${others.length}` : '';

	// Bars use log(ratio): half the price and double the price get the same length on each side.
	const mag = (l: Line) => Math.abs(Math.log(Math.max(0.01, 1 + (l.diff as number))));
	const maxMag = Math.max(Math.log(1.25), ...others.map(mag));

	let tiles = '';
	if (settings.regionTiles && fx && ref) {
		// other regions only: "your price" already has its own tile in the middle
		const sorted = [...others].sort((a, b) => (a.conv as number) - (b.conv as number));
		// and only one that really is cheaper or dearer than yours
		const lo = sorted.filter((l) => (l.diff as number) < 0)[0];
		const hi = sorted.filter((l) => (l.diff as number) > 0).pop();
		const where = (l: Line | undefined, none: string) => (l ? `${esc(nameOf(l.cc))}${l.diff !== undefined ? ` · ${pct(l.diff)}` : ''}` : others.length ? none : '&nbsp;');
		const t = (k: string, v: string, sub: string) => `<div class="sph-tile"><div class="sph-k">${esc(k)}</div><div class="sph-v">${v}</div><div class="sph-s">${sub}</div></div>`;
		tiles =
			`<div class="sph-tiles sph-t3">` +
			t('Cheapest', lo ? esc(money(lo.conv, to)) : '—', where(lo, 'Nowhere cheaper')) +
			t('Your price', esc(money(ref, to)), esc(nameOf(me))) +
			t('Most expensive', hi ? esc(money(hi.conv, to)) : '—', where(hi, 'Nowhere dearer')) +
			`</div>`;
	}

	const body = lines
		.map((l) => {
			const name = `<span class="sph-rg-cty" title="${esc(countryName(l.cc))}"><b class="sph-rg-cc">${esc(l.cc)}</b><span>${esc(nameOf(l.cc))}</span></span>`;
			const empty = (cls: string, text: string) =>
				`<div class="sph-rg-row ${cls}${l.me ? ' sph-me' : ''}">${name}<span class="sph-rg-loc">${text}</span><span class="sph-rg-bar"></span><span class="sph-rg-conv"></span><span class="sph-rg-diff"></span></div>`;
			if (!l.local) return !l.row ? empty('sph-wait', 'Loading…') : empty('sph-na', l.row.failed ? 'Could not load' : 'Not sold here');
			// Steam writes "$26.99 USD" in some regions; the $ already says it
			const loc = `<span class="sph-rg-p">${esc((l.local.formatted || money(l.local.final, l.currency)).replace(/^(\$[\d.,]+)\s*USD$/, '$1'))}</span>${l.local.cut ? `<span class="sph-cut">-${l.local.cut}%</span>` : ''}`;
			let bar = '';
			if (settings.regionBars && fx) {
				if (l.me) bar = `<i class="sph-dot"></i>`;
				else if (l.diff !== undefined && Math.abs(l.diff) >= 0.005) {
					const w = Math.min(50, (mag(l) / maxMag) * 50).toFixed(1);
					bar = `<i class="${l.diff < 0 ? 'sph-l' : 'sph-r'}" style="width:${w}%"></i>`;
				}
			}
			const ap = `<span class="sph-rg-ap"${l.currency === to ? ' style="visibility:hidden"' : ''}>≈</span>`;
			const conv = !fx ? '' : l.conv === undefined ? `${ap}<span title="No exchange rate for ${esc(l.currency)}">—</span>` : `${ap}${esc(money(l.conv, to))}`;
			let diff = '';
			if (l.me) diff = `<span class="sph-rg-diff sph-you">You</span>`;
			else if (!fx) diff = `<span class="sph-rg-diff"></span>`;
			else if (l.diff === undefined) diff = `<span class="sph-rg-diff">—</span>`;
			else if (Math.abs(l.diff) < 0.005) diff = `<span class="sph-rg-diff">Same</span>`; // short form of pct()'s "Same price"
			else diff = `<span class="sph-rg-diff ${l.diff < 0 ? 'sph-lo' : 'sph-hi'}">${pct(l.diff)}</span>`;
			return `<div class="sph-rg-row${l.me ? ' sph-me' : ''}">${name}<span class="sph-rg-loc">${loc}</span><span class="sph-rg-bar">${bar}</span><span class="sph-rg-conv">${conv}</span>${diff}</div>`;
		})
		.join('');

	const date = fx ? new Date(fx.at).toLocaleDateString('en-US', { day: 'numeric', month: 'short' }) : '';
	const foot = fx
		? `≈ converted to ${esc(to)} with ${esc(fx.source)} rates from ${esc(date)} · Steam usually only sells in your own region`
		: ratesPending
			? 'Loading exchange rates…'
			: 'Exchange rates could not be loaded, so only local prices are shown';

	return (
		`<div class="sph-rg-head">${title}${sum ? `<span class="sph-rg-sum">${esc(sum)}</span>` : ''}</div>` +
		tiles +
		`<div class="sph-rg${settings.regionBars && fx ? '' : ' sph-nobar'}">${body}</div>` +
		`<div class="sph-rg-foot">${foot}</div>`
	);
}
