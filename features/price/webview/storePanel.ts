// The "Price history" box on a game's Steam store page.
import { isOffline, OFFLINE, onBackOnline } from '../../../frontend/suite/online';
import { btnCss } from '../../../frontend/suite/btn';
import { parseMoney } from './spending';
import { asObject, formatMoney, loadPriceData, loadSettings, PriceData, Target } from '../shared/sources';
import { convert, countryForCurrency, currencyFor, loadRates, loadRegionRows, Rates, RegionRow } from '../shared/regions';
import { inCurrency, loadOffers, Offers } from '../shared/offers';
import { loadTargets, setTarget, WishTarget } from '../shared/wishlist';
import { REGION_CSS, regionBlock } from './regionCompare';
import { countryName, SectionId, SECTIONS, Settings } from '../shared/settings';
import { computeStats, PricePoint, windowed } from '../shared/stats';
import { be } from '../shared/net';
import { decimalsOf } from '../../play/shared/util';

const BOX_ID = 'sph-price-box';
const DAY = 86400000;

const CSS = `
#${BOX_ID}{background:var(--sph-panel);border:var(--sph-border);border-radius:var(--sph-radius);padding:14px 16px 12px;margin:16px 0 18px;color:var(--sph-text);font-family:"Motiva Sans",Arial,sans-serif;font-size:13px;position:relative}
#${BOX_ID} .sph-head{display:flex;align-items:center;gap:10px;margin-bottom:10px}
#${BOX_ID} .sph-title{font-size:15px;color:var(--sph-strong);letter-spacing:.3px;text-transform:uppercase}
#${BOX_ID} .sph-badge{background:var(--sph-deal-bg);color:var(--sph-deal);padding:2px 8px;border-radius:2px;font-size:11px;text-transform:uppercase;font-weight:bold}
#${BOX_ID} .sph-badge.sph-near{background:var(--sph-fill);color:var(--sph-mid)}
#${BOX_ID} .sph-links{margin-inline-start:auto;display:flex;gap:10px}
#${BOX_ID} .sph-links a{color:var(--sph-accent);text-decoration:none;font-size:12px}
#${BOX_ID} .sph-links a:hover{color:var(--sph-strong)}
#${BOX_ID} .sph-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;margin-bottom:12px}
#${BOX_ID} .sph-head:last-child{margin-bottom:0}
#${BOX_ID} .sph-tile{background:var(--sph-tile);border-radius:var(--sph-radius-sm);padding:8px 10px}
#${BOX_ID} .sph-k{color:var(--sph-muted);font-size:11px;text-transform:uppercase;letter-spacing:.3px}
#${BOX_ID} .sph-v{color:var(--sph-strong);font-size:17px;margin-top:2px;line-height:1.25;overflow-wrap:anywhere}
#${BOX_ID} .sph-v .sph-cut{color:var(--sph-deal);font-size:13px;margin:0 4px!important;white-space:nowrap;display:inline-block;direction:ltr;unicode-bidi:isolate}
#${BOX_ID} .sph-s{color:var(--sph-muted);font-size:11px;margin-top:2px}
#${BOX_ID} .sph-range{display:flex;gap:4px;margin:0 0 6px}
${btnCss(`#${BOX_ID} .sph-range button`, true)}
#${BOX_ID} .sph-chart{position:relative;height:170px}
#${BOX_ID} .sph-chart svg{width:100%;height:100%;display:block;overflow:visible}
#${BOX_ID} .sph-tip{position:absolute;pointer-events:none;background:var(--sph-bg);border:1px solid var(--sph-line);padding:5px 8px;border-radius:var(--sph-radius-sm);font-size:12px;color:var(--sph-strong);white-space:nowrap;display:none;z-index:2}
#${BOX_ID} .sph-note{color:var(--sph-muted);font-size:12px;margin-top:8px}
#${BOX_ID} .sph-foot{display:flex;gap:10px;color:var(--sph-faint);font-size:11px;margin-top:8px}
#${BOX_ID} .sph-foot a{color:var(--sph-faint);cursor:pointer;text-decoration:underline}
#${BOX_ID} .sph-err{color:var(--sph-bad)}
#${BOX_ID} .sph-toggle{cursor:pointer;user-select:none}
#${BOX_ID} .sph-ed{background:var(--sph-bg);color:var(--sph-text);border:1px solid var(--sph-line);border-radius:var(--sph-radius-sm);padding:3px 6px;font-size:12px;max-width:260px;cursor:pointer}
#${BOX_ID} .sph-mini{color:var(--sph-text);font-size:13px}
#${BOX_ID} .sph-block{margin:0 0 12px}
#${BOX_ID} .sph-sub{color:var(--sph-muted);font-size:11px;text-transform:uppercase;letter-spacing:.3px;margin-bottom:6px}
#${BOX_ID} .sph-st{display:flex;align-items:center;gap:8px;padding:4px 8px;background:var(--sph-tile);border-radius:var(--sph-radius-sm);margin-bottom:3px;color:var(--sph-text);text-decoration:none}
#${BOX_ID} .sph-st:hover{color:var(--sph-strong)}
#${BOX_ID} .sph-st-n{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#${BOX_ID} .sph-st-x{color:var(--sph-muted);font-size:11px;white-space:nowrap}
#${BOX_ID} .sph-st .sph-cut{direction:ltr;unicode-bidi:isolate;color:var(--sph-deal);font-size:12px}
#${BOX_ID} .sph-st-p{color:var(--sph-strong);white-space:nowrap;min-width:64px;text-align:end}
#${BOX_ID} .sph-st-p.sph-good,#${BOX_ID} .sph-good{color:var(--sph-good)}
#${BOX_ID} .sph-target{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:8px;font-size:12px}
#${BOX_ID} .sph-target:empty{display:none}
#${BOX_ID} .sph-target a{color:var(--sph-accent);cursor:pointer}
#${BOX_ID} .sph-target input{width:80px;background:var(--sph-bg);color:var(--sph-text);border:1px solid var(--sph-line);border-radius:var(--sph-radius-sm);padding:2px 6px;font-size:12px}
`;

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const fmtDate = (t?: number) => (t ? new Date(t).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : '—');
const fmtNum = (n?: number) => (n === undefined || !Number.isFinite(Number(n)) ? '—' : Number(n).toLocaleString('en-US'));

function ago(t?: number) {
	if (!t) return '';
	const d = Math.floor((Date.now() - t) / DAY);
	if (d <= 0) return 'today';
	if (d < 60) return `${d} day${d === 1 ? '' : 's'} ago`;
	if (d < 730) return `${Math.round(d / 30)} months ago`;
	return `${(d / 365).toFixed(1)} years ago`;
}

function tile(k: string, v: string, sub = '') {
	return `<div class="sph-tile"><div class="sph-k">${esc(k)}</div><div class="sph-v">${v}</div>${sub ? `<div class="sph-s">${sub}</div>` : ''}</div>`;
}

/** Step chart of price over time, drawn as plain SVG. */
function drawChart(host: HTMLElement, points: PricePoint[], currency: string) {
	const W = 600;
	const H = 170;
	const padL = 44;
	const padR = 6;
	const padT = 14;
	const padB = 20;
	if (points.length < 2) {
		host.innerHTML = `<div class="sph-note">Not enough history in this range.</div>`;
		return;
	}
	const t0 = points[0].t;
	const t1 = points[points.length - 1].t;
	const maxP = Math.max(...points.map((p) => Math.max(p.price, p.regular))) || 1;
	const yMax = maxP * 1.1;
	const x = (t: number) => padL + ((t - t0) / Math.max(1, t1 - t0)) * (W - padL - padR);
	const y = (p: number) => padT + (1 - p / yMax) * (H - padT - padB);

	let d = `M${x(points[0].t).toFixed(1)},${y(points[0].price).toFixed(1)}`;
	for (let i = 1; i < points.length; i++) {
		d += `H${x(points[i].t).toFixed(1)}V${y(points[i].price).toFixed(1)}`;
	}
	const area = `${d}V${y(0)}H${x(t0)}Z`;

	const ticks = [0, 0.5, 1].map((f) => yMax * f / 1.1);
	const grid = ticks
		.map((v) => `<line x1="${padL}" x2="${W - padR}" y1="${y(v)}" y2="${y(v)}" style="stroke:var(--sph-line)"/><text x="${padL - 6}" y="${y(v) + 4}" style="fill:var(--sph-muted)" font-size="10" text-anchor="end">${esc(v === 0 ? '0' : Math.round(v).toLocaleString('en-US'))}</text>`)
		.join('');
	const span = t1 - t0;
	const xt = [0, 0.25, 0.5, 0.75, 1]
		.map((f) => {
			const t = t0 + span * f;
			const label = new Date(t).toLocaleDateString('en-US', span > 120 * DAY ? { year: 'numeric', month: 'short' } : { month: 'short', day: 'numeric' });
			return `<text x="${x(t)}" y="${H - 4}" style="fill:var(--sph-muted)" font-size="10" text-anchor="${f === 0 ? 'start' : f === 1 ? 'end' : 'middle'}">${esc(label)}</text>`;
		})
		.join('');
	const sales = points
		.filter((p, i) => p.cut > 0 && i < points.length - 1)
		.map((p) => `<circle cx="${x(p.t)}" cy="${y(p.price)}" r="2.5" style="fill:var(--sph-deal)"/>`)
		.join('');

	host.innerHTML =
		`<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">` +
		`<defs><linearGradient id="sph-g" x1="0" x2="0" y1="0" y2="1"><stop offset="0" style="stop-color:var(--sph-accent);stop-opacity:.35"/><stop offset="1" style="stop-color:var(--sph-accent);stop-opacity:0"/></linearGradient></defs>` +
		grid +
		`<path d="${area}" fill="url(#sph-g)"/><path d="${d}" fill="none" style="stroke:var(--sph-accent)" stroke-width="1.6" vector-effect="non-scaling-stroke"/>` +
		sales +
		xt +
		`<line class="sph-cross" x1="0" x2="0" y1="${padT}" y2="${H - padB}" stroke-dasharray="3 3" style="display:none;stroke:var(--sph-muted)"/>` +
		`<text x="${padL - 6}" y="${padT - 1}" style="fill:var(--sph-faint)" font-size="9" text-anchor="end">${esc(currency)}</text></svg><div class="sph-tip"></div>`;

	const svg = host.querySelector('svg')!;
	const tip = host.querySelector<HTMLDivElement>('.sph-tip')!;
	const cross = host.querySelector<SVGLineElement>('.sph-cross')!;
	svg.addEventListener('mousemove', (e) => {
		const r = svg.getBoundingClientRect();
		const vx = ((e.clientX - r.left) / r.width) * W;
		const t = t0 + ((vx - padL) / (W - padL - padR)) * (t1 - t0);
		let p = points[0];
		for (const q of points) if (q.t <= t) p = q;
		cross.setAttribute('x1', String(vx));
		cross.setAttribute('x2', String(vx));
		cross.style.display = vx < padL ? 'none' : '';
		tip.style.display = vx < padL ? 'none' : 'block';
		tip.innerHTML = `${esc(fmtDate(Math.min(t, Date.now())))}<br><b>${esc(formatMoney(p.price, currency))}</b>${p.cut ? ` <span style="color:var(--sph-deal)">-${p.cut}%</span>` : ''}`;
		const left = e.clientX - r.left;
		tip.style.left = `${Math.min(left + 12, r.width - tip.offsetWidth - 4)}px`;
		tip.style.top = '6px';
	});
	svg.addEventListener('mouseleave', () => {
		tip.style.display = 'none';
		cross.style.display = 'none';
	});
}

type Ctx = {
	data: PriceData;
	settings: Settings;
	regions?: { rows?: (RegionRow | undefined)[]; fx?: Rates; ratesPending?: boolean; countries: string[] };
	/** my store country */
	country: string;
	hasKey: boolean;
	/** the box was opened from its collapsed state */
	onExpand?: () => void;
	reload: () => void;
	editions: Edition[];
	selected: string;
	/** edition the price data (data) was loaded for */
	dataKey: string;
	onEdition?: (key: string) => void;
	/** other stores & bundles: undefined = still loading */
	stores?: { data?: Offers; fx?: Rates; failed?: boolean };
	/** the wishlist alerts are on: show the target price row */
	wishOn: boolean;
	target?: WishTarget;
	/** the saved targets couldn't be read: nothing can be saved over them */
	targetFailed?: boolean;
	/** a save that didn't work */
	targetMsg?: string;
	onTarget?: (price: number | undefined) => void;
};

export interface Edition {
	key: string;
	label: string;
	target: Target;
}

/** The purchase options on the page (base game, deluxe/ultimate editions, bundles). */
function scanEditions(appid: number): Edition[] {
	const purchase = document.getElementById('game_area_purchase');
	if (!purchase) return [];
	const dlc = purchase.querySelector('#gameAreaDLCSection, .game_area_dlc_section');
	const boxes = Array.from(purchase.querySelectorAll<HTMLElement>('.game_area_purchase_game')).filter((b) => !(dlc && dlc.contains(b)));
	const out: Edition[] = [];
	const seen = new Set<string>();
	boxes.forEach((b, i) => {
		const title = (b.querySelector('h1, h2')?.textContent ?? '').replace(/\s+/g, ' ').trim().replace(/^Buy\s+/i, '').replace(/^Pre-?Purchase\s+/i, '');
		const sub = Number(b.querySelector<HTMLInputElement>('input[name="subid"]')?.value);
		const bundle = Number(b.querySelector<HTMLInputElement>('input[name="bundleid"]')?.value);
		const priceEl = b.querySelector<HTMLElement>('[data-price-final]');
		const finalCents = Number(priceEl?.dataset.priceFinal);
		const discountEl = b.querySelector<HTMLElement>('[data-discount]');
		const cut = Number(discountEl?.dataset.discount) || 0;
		// the page prints the full price; working it out from the rounded percentage is a few cents off
		const guess = cut ? Math.round(finalCents / (1 - cut / 100)) / 100 : finalCents / 100;
		const printed = cut ? parseMoney(b.querySelector('.discount_original_price')?.textContent ?? '')?.v : undefined;
		const initial = printed && Math.abs(printed / guess - 1) < 0.05 ? printed : guess;
		const price = Number.isFinite(finalCents) && priceEl ? { final: finalCents / 100, initial, cut } : undefined;
		let target: Target | undefined;
		if (i === 0 || (!sub && !bundle)) target = i === 0 ? { kind: 'app', id: appid, price: bundle ? undefined : price } : undefined;
		else if (bundle) target = { kind: 'bundle', id: bundle, price };
		else target = { kind: 'sub', id: sub, price };
		if (!target) return;
		const key = `${target.kind}_${target.id}`;
		if (seen.has(key)) return;
		seen.add(key);
		out.push({ key, label: title || (i === 0 ? 'Base game' : `Edition ${i + 1}`), target });
	});
	return out;
}

/** One builder per section id. Returns a tile (grid) or a block (full width). */
/** The region compare part on its own, so it can be redrawn without touching the rest of the box. */
function regionHtml(ctx: Ctx): string {
	const { data, regions, selected, country, settings } = ctx;
	const cur = data.current;
	// The box's own price is the freshest "my price", but only when it belongs to the edition shown
	// and to my real store (a hand-picked country shows edition prices from the page in my wallet currency).
	const exact = !!cur && selected === ctx.dataKey && (settings.country === 'auto' || selected.startsWith('app_'));
	return regionBlock({
		rows: regions?.rows,
		countries: regions?.countries ?? [],
		fx: regions?.fx,
		ratesPending: regions?.ratesPending,
		selected,
		me: country,
		currency: data.currency,
		myPrice: exact && cur ? { price: cur.price, currency: data.currency, cut: cur.cut } : undefined,
		settings,
	});
}

/** No IsThereAnyDeal key while a part that needs one is on: the box says so once, at the bottom. */
const needsKeyNote = (ctx: Ctx) => !ctx.hasKey && ctx.settings.sections.some((s) => s.on && SECTIONS.find((x) => x.id === s.id)?.needsKey);

/** Other stores (lowest first) and running bundles, in the box's currency where it can be converted. */
function storesHtml(ctx: Ctx): string {
	const head = `<div class="sph-sub">Other stores</div>`;
	const st = ctx.stores;
	if (!st) return head + `<div class="sph-note" style="margin-top:0">Loading other stores…</div>`;
	if (st.failed || !st.data) return head + `<div class="sph-note sph-err" style="margin-top:0">Could not load other stores. Press Refresh to try again.</div>`;
	const c = ctx.data.currency;
	const conv = (v: number, from: string, to: string) => convert(v, from, to, st.fx);
	const offers = inCurrency(st.data.offers, c, conv);
	const now = Date.now();
	const bundles = inCurrency(st.data.bundles.filter((b) => !b.expiry || b.expiry > now), c, conv);
	const steam = ctx.selected.startsWith('app_') ? ctx.data.current : undefined;
	let h = head;
	if (!offers.list.length) h += `<div class="sph-note" style="margin-top:0">${st.data.full ? 'No other store sells it right now.' : 'No deals found outside Steam right now.'}</div>`;
	for (const o of offers.list.slice(0, 8)) {
		const cheaper = steam && o.currency === c && o.price < steam.price - 0.005;
		h +=
			`<a class="sph-st" href="${esc(o.url)}" target="_blank" rel="noopener"><span class="sph-st-n">${esc(o.shop)}</span>` +
			(o.voucher ? `<span class="sph-st-x">code ${esc(o.voucher)}</span>` : '') +
			(o.cut ? `<span class="sph-cut">-${o.cut}%</span>` : '') +
			`<span class="sph-st-p${cheaper ? ' sph-good' : ''}"${cheaper ? ' title="Cheaper than Steam"' : ''}>${o.approx ? '≈' : ''}${esc(formatMoney(o.price, o.currency))}</span></a>`;
	}
	if (offers.list.length > 8 && ctx.data.itadUrl) h += `<div class="sph-note" style="margin-top:2px"><a href="${esc(ctx.data.itadUrl)}" target="_blank" style="color:var(--sph-accent)">+${offers.list.length - 8} more on IsThereAnyDeal ↗</a></div>`;
	if (bundles.list.length) {
		h += `<div class="sph-sub" style="margin-top:8px">Bundles</div>`;
		for (const b of bundles.list.slice(0, 3))
			h +=
				`<a class="sph-st" href="${esc(b.url)}" target="_blank" rel="noopener"><span class="sph-st-n">${esc(b.title)}</span>` +
				`<span class="sph-st-x">${esc(b.store)}${b.expiry ? ` · ends ${esc(fmtDate(b.expiry))}` : ''}</span>` +
				`<span class="sph-st-p">${b.price !== undefined ? (b.approx ? '≈' : '') + esc(formatMoney(b.price, b.currency)) : '—'}</span></a>`;
	}
	const notes: string[] = [];
	// one note about the missing key per box: when the box's own note (render) is shown, this one only says what is listed
	if (st.data.missed) notes.push('Best deal outside Steam only. The full list did not load. Press Refresh to try again.');
	else if (!st.data.full) notes.push(ctx.hasKey || needsKeyNote(ctx) ? 'Best deal outside Steam only.' : 'Best deal outside Steam only. Add an IsThereAnyDeal API key in Vaporkit settings → Price History to see every store.');
	if (offers.converted || bundles.converted) notes.push('≈ converted with daily exchange rates.');
	// each in its own box: the translation knows them one by one, not run together
	if (notes.length) h += `<div class="sph-note" style="margin-top:4px">${notes.map((n) => `<span>${esc(n)}</span>`).join(' ')}</div>`;
	return h;
}

/** The store page sells this game for nothing ("Free To Play", "Free"): the first buy box has a price with no digits. */
function freeOnPage(): boolean {
	try {
		const p = document.querySelector('#game_area_purchase .game_area_purchase_game .game_purchase_price')?.textContent?.trim() ?? '';
		return !!p && !/\d/.test(p);
	} catch {
		return false;
	}
}
const isFree = (ctx: Ctx) => !ctx.data.current && ctx.selected.startsWith('app_') && freeOnPage();

/** "Target price" row: the price I want for this game (wishlist alerts). */
function targetHtml(ctx: Ctx, editing: boolean): string {
	if (isFree(ctx)) return '';
	const t = ctx.target;
	const cur = ctx.selected.startsWith('app_') ? ctx.data.current : undefined;
	const msg = ctx.targetMsg ? `<span class="sph-err">${esc(ctx.targetMsg)}</span>` : '';
	if (editing)
		return (
			`<span class="sph-k">Target price</span><input type="number" min="0" step="any" class="sph-tin" value="${t ? esc(t.price) : cur ? esc(cur.price) : ''}">` +
			`<span class="sph-s" style="margin:0">${esc(t?.currency || ctx.data.currency)}</span><a data-t="save">Save</a><a data-t="cancel">Cancel</a>${msg}`
		);
	if (ctx.targetFailed) return `<span class="sph-s" style="margin:0">Target prices can't be read right now.</span>${msg}`;
	if (!t) return msg + `<a data-t="edit">Set a target price</a><span class="sph-s" style="margin:0">Get a wishlist alert when it costs this much or less</span>`;
	const reached = cur && t.currency === ctx.data.currency && cur.price <= t.price + 0.005;
	return (
		`<span class="sph-k">Target price</span><b style="color:var(--sph-strong)">${esc(formatMoney(t.price, t.currency))}</b>` +
		(reached ? `<span class="sph-good">reached</span>` : '') +
		`<a data-t="edit">Change</a><a data-t="clear">Clear</a><span class="sph-s" style="margin:0">Wishlist alert when it costs this much or less</span>` +
		msg
	);
}

function wireTarget(box: HTMLElement, ctx: Ctx, editing = false) {
	const el = box.querySelector<HTMLElement>('.sph-target');
	if (!el) return;
	el.innerHTML = targetHtml(ctx, editing);
	const input = el.querySelector<HTMLInputElement>('.sph-tin');
	const save = () => {
		const v = Number(String(input?.value ?? '').replace(',', '.'));
		if (!input?.value.trim() || !Number.isFinite(v) || v < 0) return input?.focus();
		const f = 10 ** decimalsOf(ctx.target?.currency || ctx.data.currency);
		ctx.onTarget?.(Math.round(v * f) / f);
	};
	input?.focus();
	input?.addEventListener('keydown', (e) => {
		if (e.key === 'Enter') save();
		if (e.key === 'Escape') wireTarget(box, ctx);
	});
	el.querySelectorAll<HTMLElement>('[data-t]').forEach((a) =>
		a.addEventListener('click', () => {
			const what = a.dataset.t;
			if (what === 'edit') wireTarget(box, ctx, true);
			else if (what === 'cancel') wireTarget(box, ctx);
			else if (what === 'save') save();
			else if (what === 'clear') ctx.onTarget?.(undefined);
		}),
	);
}

function buildSection(id: SectionId, ctx: Ctx, stats: ReturnType<typeof computeStats>): { tile?: string; block?: string } | undefined {
	const { data, settings } = ctx;
	const c = data.currency;
	const cur = data.current;
	const low = data.lowest ?? (stats.lowest ? { price: stats.lowest.price, regular: 0, cut: stats.lowest.cut, t: stats.lowest.t } : undefined);
	const hasHist = data.history.length > 0;
	const p = data.players;
	switch (id) {
		case 'current':
			if (isFree(ctx)) return { tile: tile('Current price', 'Free', 'Free to play') };
			return { tile: tile('Current price', cur ? `${esc(formatMoney(cur.price, c))}${cur.cut ? `<span class="sph-cut">-${cur.cut}%</span>` : ''}` : '—', cur?.cut ? `Regular ${esc(formatMoney(cur.regular, c))}` : '') };
		case 'lowest':
			if (!low && isFree(ctx)) return undefined; // a free game has no lowest price
			return { tile: tile('Lowest ever', low ? `${esc(formatMoney(low.price, c))}${low.cut ? `<span class="sph-cut">-${low.cut}%</span>` : ''}` : '—', low?.t ? `${esc(fmtDate(low.t))}${stats.lowest && stats.lowest.times > 1 ? ` · ${stats.lowest.times}×` : ''}` : '') };
		case 'biggestCut':
			return hasHist ? { tile: tile('Biggest discount', stats.biggestCut ? `-${stats.biggestCut}%` : 'Never', stats.avgCut ? `Avg sale -${stats.avgCut}%` : '') } : undefined;
		case 'lastSale':
			return hasHist
				? { tile: tile('Last discount', stats.onSaleNow ? 'On sale now' : stats.lastSale ? esc(ago(stats.lastSale.end ?? stats.lastSale.start)) : 'Never', stats.lastSale ? `-${stats.lastSale.cut}% · ${esc(fmtDate(stats.lastSale.start))}` : '') }
				: undefined;
		case 'salesCount':
			return hasHist ? { tile: tile('Sales recorded', fmtNum(stats.sales.length), `${stats.salesLastYear} in last 12 months`) } : undefined;
		case 'saleEvery':
			return hasHist ? { tile: tile('Sale every', stats.avgDaysBetweenSales ? `~${stats.avgDaysBetweenSales} days` : '—', stats.first ? `Tracked since ${esc(new Date(stats.first).getFullYear())}` : '') } : undefined;
		case 'chart': {
			if (!hasHist) return undefined;
			const r = settings.chartRange;
			const btn = (v: number, l: string) => `<button data-r="${v}"${v === r ? ' class="on"' : ''}>${l}</button>`;
			return { block: `<div class="sph-range">${btn(90, '3M')}${btn(365, '1Y')}${btn(1095, '3Y')}${btn(0, 'All')}</div><div class="sph-chart"></div>` };
		}
		case 'regional':
			// free / not for sale yet / no countries picked: nothing to compare
			if (!cur || cur.price <= 0 || !settings.regionalCountries.length) return undefined;
			return { block: `<div id="sph-rg">${regionHtml(ctx)}</div>` };
		case 'stores':
			// free games / not for sale: nothing to compare; the offers are for the base game, so only shown with it
			if (!cur || cur.price <= 0 || !ctx.selected.startsWith('app_')) return undefined;
			return { block: `<div id="sph-st">${storesHtml(ctx)}</div>` };
		case 'playersNow':
			return p ? { tile: tile('Players now', fmtNum(p.now), p.peak24h ? `24h peak ${fmtNum(p.peak24h)}` : '') } : undefined;
		case 'peakAll':
			return p?.peakAll ? { tile: tile('All-time peak', fmtNum(p.peakAll)) } : undefined;
		case 'waitlist':
			return data.waitlisted ? { tile: tile('Waitlisted (ITAD)', fmtNum(data.waitlisted), data.collected ? `In ${fmtNum(data.collected)} collections` : '') } : undefined;
	}
}

function render(box: HTMLElement, ctx: Ctx, reload: () => void) {
	const { data, settings } = ctx;
	const c = data.currency;
	const stats = computeStats(data.history);
	const cur = data.current;
	const low = data.lowest ?? (stats.lowest ? { price: stats.lowest.price, cut: stats.lowest.cut } : undefined);

	let badge = '';
	if (cur && low && cur.price > 0) {
		if (cur.price <= low.price) badge = `<span class="sph-badge">Historical low</span>`;
		else if (settings.nearLowPercent > 0 && cur.price <= low.price * (1 + settings.nearLowPercent / 100)) badge = `<span class="sph-badge sph-near">Near historical low</span>`;
	}

	// Sections in the user's order; consecutive tiles share one grid.
	let body = '';
	let tiles = '';
	const flush = () => {
		if (tiles) body += `<div class="sph-tiles">${tiles}</div>`;
		tiles = '';
	};
	for (const s of settings.sections) {
		if (!s.on) continue;
		const out = buildSection(s.id, ctx, stats);
		if (!out) continue;
		if (out.tile) tiles += out.tile;
		if (out.block) {
			flush();
			body += `<div class="sph-block">${out.block}</div>`;
		}
	}
	flush();

	const keyNote = needsKeyNote(ctx);
	const links = [
		`<a href="https://steamdb.info/app/${data.appid}/" target="_blank">SteamDB ↗</a>`,
		data.itadUrl ? `<a href="${esc(data.itadUrl)}" target="_blank">IsThereAnyDeal ↗</a>` : '',
	].join('');
	const collapsed = box.dataset.collapsed === '1';
	const updated = ago(data.fetchedAt) === 'today' ? new Date(data.fetchedAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : ago(data.fetchedAt);

	box.innerHTML =
		`<div class="sph-head"><span class="sph-title sph-toggle" title="Show / hide">${collapsed ? '▸' : '▾'} Price history</span>` +
		(ctx.editions.length > 1
			? `<select class="sph-ed" title="Edition">${ctx.editions.map((e) => `<option value="${esc(e.key)}"${e.key === ctx.selected ? ' selected' : ''}>${esc(e.label)}</option>`).join('')}</select>`
			: '') +
		badge +
		(collapsed && cur ? `<span class="sph-mini">${esc(formatMoney(cur.price, c))}${low ? ` · lowest ${esc(formatMoney(low.price, c))}` : ''}</span>` : '') +
		`<span class="sph-links">${links}</span></div>` +
		(collapsed
			? ''
			: body +
				(data.storePriceMissing ? `<div class="sph-note">Steam didn't send the price for your country this time. Press Refresh to try again.</div>` : '') +
				(keyNote ? `<div class="sph-note">Add a free IsThereAnyDeal API key in Vaporkit settings → Price History to see the price history chart, sale stats and every store's price.</div>` : '') +
				(ctx.wishOn ? `<div class="sph-target"></div>` : '') +
				`<div class="sph-foot"><span>Data: ${data.source === 'itad' ? 'IsThereAnyDeal' : 'Augmented Steam (IsThereAnyDeal)'} · Steam · ${esc(countryName(data.country))} · updated ${esc(updated)}${data.convertedFrom ? ` · ${data.history.length ? 'history' : 'lowest price'} converted from ${esc(data.convertedFrom)} (approx.)` : ''}</span><a class="sph-reload">Refresh</a></div>`);

	box.querySelector<HTMLSelectElement>('.sph-ed')?.addEventListener('change', (e) => ctx.onEdition?.((e.target as HTMLSelectElement).value));
	box.querySelector('.sph-toggle')?.addEventListener('click', () => {
		box.dataset.collapsed = collapsed ? '0' : '1';
		render(box, ctx, reload);
		if (collapsed) ctx.onExpand?.();
	});
	box.querySelector('.sph-reload')?.addEventListener('click', reload);
	wireTarget(box, ctx);
	const chart = box.querySelector<HTMLElement>('.sph-chart');
	if (chart) {
		const show = (days: number) => {
			const from = days ? Date.now() - days * DAY : (stats.first ?? Date.now());
			drawChart(chart, windowed(data.history, from), c);
		};
		box.querySelectorAll<HTMLButtonElement>('.sph-range button').forEach((b) =>
			b.addEventListener('click', () => {
				box.querySelectorAll('.sph-range button').forEach((o) => o.classList.remove('on'));
				b.classList.add('on');
				show(Number(b.dataset.r));
			}),
		);
		show(settings.chartRange);
	}
}

/** The country code on the page itself, if Steam has put it there yet. */
function pageCountry(): string | undefined {
	try {
		const cfg = document.getElementById('application_config')?.getAttribute('data-config');
		const cc = cfg ? JSON.parse(cfg)?.COUNTRY : undefined;
		if (typeof cc === 'string' && /^[A-Z]{2}$/.test(cc)) return cc;
	} catch {}
	const g = (window as any).g_strCountryCode;
	if (typeof g === 'string' && /^[A-Z]{2}$/i.test(g)) return g.toUpperCase();
	return undefined;
}

/**
 * My store country. Read from the page; when the page doesn't say (yet), wait a moment, then use the
 * last country seen on a store page. Never guesses "US" while a better answer exists.
 */
async function storeCountry(): Promise<string> {
	let cc = pageCountry();
	for (let i = 0; !cc && i < 10; i++) {
		await new Promise((r) => setTimeout(r, 150));
		cc = pageCountry();
	}
	const saved = asObject<{ cc: string }>(await be.dataGet('store_country').catch(() => ''))?.cc;
	if (cc) {
		if (saved !== cc) be.dataSet('store_country', JSON.stringify({ cc })).catch(() => {});
		return cc;
	}
	// the page's currency still tells the country when only one country uses it (e.g. SAR = Saudi Arabia)
	const fromCur = countryForCurrency(pageCurrency());
	const savedOk = typeof saved === 'string' && /^[A-Z]{2}$/.test(saved) ? saved : undefined;
	const savedFits = savedOk && (!pageCurrency() || !currencyFor(savedOk) || currencyFor(savedOk) === pageCurrency()) ? savedOk : undefined;
	const pick = fromCur ?? savedFits ?? 'US';
	console.debug('[sph]', `store country not on page: currency ${pageCurrency() ?? '?'}, saved ${saved ?? 'none'}, using ${pick}`);
	return pick;
}

/** Currency the page's own prices are in (Steam puts it in the page's product data). */
function pageCurrency(): string | undefined {
	const c = document.querySelector<HTMLMetaElement>('#game_area_purchase meta[itemprop="priceCurrency"], meta[itemprop="priceCurrency"]')?.content;
	return c && /^[A-Z]{3}$/.test(c) ? c : undefined;
}

function anchor(position: Settings['position']): { parent: Element; before: Element | null } | undefined {
	const purchase = document.getElementById('game_area_purchase');
	if (purchase?.parentElement) {
		const buys = purchase.querySelectorAll('.game_area_purchase_game_wrapper, .game_area_purchase_game');
		const firstBuy = buys[0]?.closest('.game_area_purchase_game_wrapper') ?? buys[0];
		if (position === 'above') {
			if (firstBuy?.parentElement) return { parent: firstBuy.parentElement, before: firstBuy };
			return { parent: purchase.parentElement, before: purchase };
		}
		// "below": right after the buy options, before the DLC list / anything else in the purchase area
		const dlc = purchase.querySelector('#gameAreaDLCSection, .game_area_dlc_section');
		if (dlc?.parentElement) return { parent: dlc.parentElement, before: dlc };
		const lastBuy = buys[buys.length - 1];
		const lastWrap = lastBuy?.closest('.game_area_purchase_game_wrapper') ?? lastBuy;
		if (lastWrap?.parentElement) return { parent: lastWrap.parentElement, before: lastWrap.nextElementSibling };
		return { parent: purchase.parentElement, before: purchase.nextElementSibling };
	}
	const left = document.querySelector('.leftcol.game_description_column, .page_content .leftcol');
	if (left) return { parent: left, before: left.firstElementChild };
	return undefined;
}

export async function mountStorePanel(appid: number) {
	if (document.getElementById(BOX_ID)) return;
	const settings = await loadSettings();
	const where = anchor(settings.position);
	if (!where || document.getElementById(BOX_ID)) return;
	if (!document.getElementById('sph-style')) {
		const st = document.createElement('style');
		st.id = 'sph-style';
		// the region compare styles are only added when that part is on
		st.textContent = settings.sections.some((x) => x.id === 'regional' && x.on) ? CSS + REGION_CSS : CSS;
		document.head.appendChild(st);
	}
	const box = document.createElement('div');
	box.id = BOX_ID;
	box.classList.add('sph-ui');
	box.dataset.sphWin = 'price';
	box.dataset.collapsed = settings.collapsed ? '1' : '0';
	box.innerHTML = `<div class="sph-head"><span class="sph-title">Price history</span></div><div class="sph-note">Loading price history…</div>`;
	where.parent.insertBefore(box, where.before);

	const auto = settings.country === 'auto';
	const country = auto ? await storeCountry() : settings.country;
	// the page shows my wallet's store; it only matches the box when the country is "auto"
	const pageCur = auto ? pageCurrency() : undefined;
	const expectedCur = pageCur ?? currencyFor(country);
	const wantRegional = settings.sections.some((s) => s.id === 'regional' && s.on) && settings.regionalCountries.length > 0;
	const editions = scanEditions(appid);
	let selected = editions[0]?.key ?? `app_${appid}`;
	/** counts load() calls: only the newest one may draw the box */
	let loadGen = 0;
	// Region prices are loaded once for the game and every edition, so switching editions is instant.
	// Nothing is loaded while the box is collapsed, for free games or for games with no price yet.
	// Each load has a number; an older load that finishes late is ignored (so Refresh always wins).
	const regionCountries = [country, ...settings.regionalCountries.filter((c) => c !== country)];
	let regions: Ctx['regions'];
	let regionGen = 0;
	let pendingForce = false;
	let inflight = false;
	let inflightForced = false;
	let current: Ctx | undefined;
	// Other stores & bundles: loaded once the box is open, after the main data; kept across edition switches
	const wantStores = settings.sections.some((s) => s.id === 'stores' && s.on);
	let stores: Ctx['stores'];
	let storesGen = 0;
	let storesLoading = false;
	const showStores = () => {
		if (!current || !box.isConnected || box.dataset.failed === '1') return;
		current.stores = stores;
		const el = box.querySelector('#sph-st');
		if (el) el.innerHTML = storesHtml(current);
	};
	// a Refresh while the list isn't loaded yet: the next load skips the cache
	let storesForce = false;
	const loadStores = async (force: boolean) => {
		if (!wantStores || !current || box.dataset.collapsed === '1' || !box.querySelector('#sph-st')) return;
		force ||= storesForce;
		storesForce = false;
		const cur = current.data.current;
		if (!cur || cur.price <= 0 || (storesLoading && !force) || (stores && !force)) return;
		const gen = ++storesGen;
		storesLoading = true;
		const myCurrency = current.data.currency;
		try {
			const data = await loadOffers(appid, country, settings.cacheHours, force, current.hasKey);
			// rates only when some price is in another currency (IsThereAnyDeal has no SAR, for example)
			const needFx = [...data.offers, ...data.bundles].some((o) => o.currency && o.currency !== myCurrency);
			const fx = needFx ? await loadRates(false) : undefined;
			if (gen === storesGen) stores = { data, fx };
		} catch {
			if (gen === storesGen) stores = { failed: true };
		} finally {
			if (gen === storesGen) storesLoading = false;
		}
		if (gen === storesGen) showStores();
	};
	// Loaded only once the "Other stores" part is really on screen (nothing for a page where it isn't seen).
	// The part is drawn again on every redraw of the box, so each new copy is watched.
	let storesSeen: IntersectionObserver | undefined;
	const watchStores = () => {
		storesSeen?.disconnect();
		const el = box.querySelector('#sph-st');
		if (!el || stores || storesLoading || typeof IntersectionObserver === 'undefined') return;
		storesSeen = new IntersectionObserver((entries) => {
			if (!entries.some((e) => e.isIntersecting)) return;
			storesSeen?.disconnect();
			loadStores(false);
		});
		storesSeen.observe(el);
	};
	// my target price for this game (wishlist alerts); read once, alongside the first price load
	const wishOn = settings.modules.wishlist;
	let target: WishTarget | undefined;
	let targetFailed = false;
	let targetRead: Promise<void> | undefined = wishOn
		? loadTargets()
				.then((all) => {
					target = all[String(appid)];
				})
				.catch(() => {
					targetFailed = true;
				})
		: undefined;
	const gameName = () => (document.querySelector('#appHubAppName, .apphub_AppName')?.textContent ?? '').trim() || undefined;
	const loadRegions = async (force: boolean) => {
		if (!wantRegional || !current) return;
		const cur = current.data.current;
		if (!cur || cur.price <= 0) return;
		if (box.dataset.collapsed === '1') {
			// put off until the box is opened; a put-off Refresh also cancels any older load
			if (force) {
				pendingForce = true;
				regionGen++;
				inflight = false;
			}
			return;
		}
		force ||= pendingForce;
		pendingForce = false;
		// one load at a time; a Refresh replaces a normal load, a second Refresh while one runs is ignored
		if (inflight && (!force || inflightForced)) return;
		const gen = ++regionGen;
		inflight = true;
		inflightForced = force;
		let finished = false;
		const show = (r: Ctx['regions']) => {
			if (gen !== regionGen) return;
			regions = r;
			if (current && box.isConnected && box.dataset.failed !== '1') {
				current.regions = r;
				// redraw only the region part: the chart range, the edition picker and "Refreshing…" stay as they are
				const el = box.querySelector('#sph-rg');
				if (el) el.innerHTML = regionHtml(current);
			}
		};
		const targets: Target[] = editions.length ? editions.map((e) => e.target) : [{ kind: 'app', id: appid }];
		// Rows are drawn as they arrive (at most about 3 times a second, the latest state always drawn);
		// the exchange rates fill in the converted prices whenever they come, without holding the rows back.
		let rowsNow: (RegionRow | undefined)[] | undefined;
		let fxNow: Rates | undefined;
		let ratesDone = false;
		// the first drawing waits up to 250 ms for the rates, so a cached page is drawn once, not twice
		let hold = true;
		setTimeout(() => {
			hold = false;
			draw();
		}, 250);
		const draw = () => rowsNow && (!hold || ratesDone) && show({ rows: rowsNow, fx: fxNow, ratesPending: !ratesDone, countries: regionCountries });
		loadRates(force).then((fx) => {
			fxNow = fx;
			ratesDone = true;
			draw();
		});
		let last = 0;
		let timer: any;
		const flush = () => {
			timer = undefined;
			last = Date.now();
			draw();
		};
		try {
			const rows = await loadRegionRows(
				appid,
				targets,
				regionCountries,
				settings.cacheHours,
				force,
				(partial) => {
					if (finished) return;
					rowsNow = partial;
					if (!timer) timer = setTimeout(flush, Math.max(0, 300 - (Date.now() - last)));
				},
				() => gen !== regionGen,
			);
			finished = true;
			clearTimeout(timer);
			rowsNow = rows;
			draw();
		} catch {
			finished = true;
			clearTimeout(timer);
			show({ rows: regionCountries.map((cc) => ({ country: cc, currency: '', items: {}, failed: true })), countries: regionCountries });
		} finally {
			if (gen === regionGen) inflight = false;
		}
	};
	/** the last load was without a connection: what it shows can be old or have gaps */
	let missed = false;
	const load = async (force: boolean) => {
		missed = isOffline();
		if (force && missed && current) {
			// keep what is on screen: nothing newer can be loaded now
			const f = box.querySelector('.sph-foot span');
			if (f) f.textContent = OFFLINE;
			return;
		}
		const key = selected;
		const gen = ++loadGen;
		try {
			const ed = editions.find((e) => e.key === key);
			const [data, hasKey] = await Promise.all([loadPriceData(appid, country, force, settings.cacheHours, ed?.target, auto ? { currency: pageCur } : undefined, expectedCur), be.hasItadKey().catch(() => false)]);
			if (targetRead) await targetRead;
			targetRead = undefined;
			// the user picked another edition or pressed Refresh while this one loaded: that newer load will draw the box
			if (gen !== loadGen) return;
			const ctx: Ctx = {
				data,
				settings,
				regions: force ? { countries: regionCountries } : regions ?? { countries: regionCountries },
				country,
				reload: () => {},
				onExpand: () => {
					if (!regions?.rows?.every(Boolean) || pendingForce) loadRegions(false);
					watchStores();
				},
				stores: force ? undefined : stores,
				wishOn,
				target,
				targetFailed,
				onTarget: async (price) => {
					// a changed target keeps the currency it was set in (that is what the edit field shows)
					const c = target?.currency || current?.data.currency || currencyFor(country) || '';
					const t = price === undefined ? undefined : { price, currency: c, name: gameName() || target?.name };
					let msg = '';
					try {
						await setTarget(appid, t);
						target = t;
					} catch (e: any) {
						msg = String(e?.message ?? "Couldn't save the target price.");
					}
					if (current) {
						current.target = target;
						current.targetMsg = msg || undefined;
						wireTarget(box, current, !!msg && price !== undefined);
					}
				},
				hasKey: !!hasKey,
				editions,
				selected,
				dataKey: key,
				onEdition: (key) => {
					selected = key;
					// the region list already has every edition: switch it right away
					if (current) {
						current.selected = key;
						const el = box.querySelector('#sph-rg');
						if (el) el.innerHTML = regionHtml(current);
					}
					const f = box.querySelector('.sph-foot');
					if (f) f.innerHTML = '<span>Loading…</span>';
					load(false);
				},
			};
			const reload = () => {
				const f = box.querySelector('.sph-foot');
				// (without a connection the line stays, with its Refresh)
				if (f && !isOffline()) f.innerHTML = '<span>Refreshing…</span>';
				load(true);
			};
			ctx.reload = reload;
			current = ctx;
			box.dataset.failed = '0';
			render(box, ctx, reload);
			if (force) regions = undefined;
			if (!regions) loadRegions(force);
			if (force) {
				// a Refresh drops an older load still running and skips the cache next time
				stores = undefined;
				storesForce = true;
				storesGen++;
				storesLoading = false;
			}
			watchStores();
		} catch (e: any) {
			// a newer load (another edition, Refresh) is running or has drawn the box: leave it alone
			if (gen !== loadGen) return;
			box.dataset.failed = '1';
			box.innerHTML =
				`<div class="sph-head"><span class="sph-title">Price history</span>` +
				(editions.length > 1 ? `<select class="sph-ed" title="Edition">${editions.map((ed) => `<option value="${esc(ed.key)}"${ed.key === key ? ' selected' : ''}>${esc(ed.label)}</option>`).join('')}</select>` : '') +
				`<span class="sph-links"><a href="https://steamdb.info/app/${appid}/" target="_blank">SteamDB ↗</a></span></div>` +
				`<div class="sph-note sph-err">Could not load price data: ${esc(e?.message ?? e)}</div>` +
				`<div class="sph-foot"><span></span><a class="sph-reload">Try again</a></div>`;
			// one failed request must not leave the box dead: another edition or a new try from here
			const again = (text: string, force: boolean) => {
				const f = box.querySelector('.sph-foot');
				if (f && !(force && isOffline())) f.innerHTML = `<span>${text}</span>`;
				load(force);
			};
			box.querySelector<HTMLSelectElement>('.sph-ed')?.addEventListener('change', (ev) => {
				selected = (ev.target as HTMLSelectElement).value;
				again('Loading…', false);
			});
			box.querySelector('.sph-reload')?.addEventListener('click', () => again('Trying again…', true));
		}
	};
	load(false);
	// opened (or refreshed) without a connection: load again when it is back
	const stop = onBackOnline(() => {
		if (!box.isConnected) return stop();
		if (box.dataset.failed === '1') load(false);
		else if (missed) load(true);
	});
}
