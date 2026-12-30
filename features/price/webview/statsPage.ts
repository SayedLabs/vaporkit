// "Account stats" page: shown over store.steampowered.com/account/history/ when the address ends in
// #sph-stats (or #sph-wishlist). Nothing is loaded until it is opened.
import { btnCss } from '../../../frontend/suite/btn';
import { asObject, formatMoney } from '../shared/sources';
import { Settings } from '../shared/settings';
import { Deal, isAlert, WishState } from '../shared/wishlist';
import { CurrencySpend, scanSpending, spentOf, Spending } from './spending';
import { be } from '../shared/net';
import { convert, currencyFor, loadRates, Rates } from '../shared/regions';

type LibGame = { a: number; n: string; m: number; l: number; p: number };

const ID = 'sph-stats';
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const hours = (min: number) => (min < 60 ? `${Math.round(min)}m` : `${fmt(min / 60)}h`);
const day = (sec: number) => (sec ? new Date(sec * 1000).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : '');
/** Everything spent, in one currency (the store's), when there is more than one: today's exchange rates. */
interface Total {
	cur: string;
	v: number;
	/** true when some of it was converted from another currency */
	mixed: boolean;
	/** when the rates used were published (ms) */
	at?: number;
}
/** The currencies something was really spent in (an entry with only wallet or market rows, or fully refunded, is left out). */
const spentList = (sp: Spending) => sp.list.filter((c) => Math.abs(spentOf(c)) >= 0.005);
// Steam's purchase history shows symbols (SR, ₴, $…), not currency codes
const SYMBOLS: Record<string, string> = {
	SR: 'SAR', $: 'USD', $USD: 'USD', USD: 'USD', '€': 'EUR', '£': 'GBP', '₺': 'TRY', TL: 'TRY', '₴': 'UAH', '₽': 'RUB', 'pуб.': 'RUB', R$: 'BRL', ARS$: 'ARS',
	CDN$: 'CAD', A$: 'AUD', NZ$: 'NZD', HK$: 'HKD', S$: 'SGD', Mex$: 'MXN', '₹': 'INR', '₩': 'KRW', zł: 'PLN', CHF: 'CHF', AED: 'AED', KD: 'KWD', QR: 'QAR',
	'₸': 'KZT', '₱': 'PHP', Rp: 'IDR', RM: 'MYR', '฿': 'THB', '₫': 'VND', R: 'ZAR', 'S/.': 'PEN', COL$: 'COP', CLP$: 'CLP', '₪': 'ILS', NT$: 'TWD', kr: 'NOK', BD: 'BHD', $U: 'UYU', '₡': 'CRC',
};
/** The currency code of a symbol from the purchase history; ¥ is yen or yuan, so the store's currency decides. */
const isoOf = (sym: string, home?: string) =>
	sym === '¥' ? (home === 'CNY' ? 'CNY' : 'JPY') : SYMBOLS[sym] ?? (/^[A-Z]{3}$/.test(sym) ? sym : undefined);
function totalOf(sp: Spending | undefined, cur: string | undefined, fx: Rates | undefined): Total | undefined {
	if (!sp?.list?.length) return undefined;
	const list = spentList(sp);
	if (list.length <= 1) {
		const c = list[0] ?? sp.list[0];
		return { cur: c.currency, v: spentOf(c), mixed: false };
	}
	const to = cur || isoOf(list[0].currency, cur);
	if (!to) return undefined;
	let v = 0;
	for (const c of list) {
		const from = isoOf(c.currency, cur);
		const x = from ? convert(spentOf(c), from, to, fx) : undefined;
		if (x === undefined) return undefined;
		v += x;
	}
	return { cur: to, v, mixed: true, at: fx?.at };
}
// the store's currency, to tell yen from yuan when the history only says ¥
let homeCur: string | undefined;
/** The currency code for a purchase-history symbol (SR -> SAR); the symbol itself when it isn't known. */
const codeOf = (cur: string) => isoOf(cur, homeCur) ?? cur;
/** An amount written like the wishlist and the price box do it: "SAR 3,372.72", "$743.87", "UAH 72,667.00". */
const amt = (v: number, cur: string) => {
	const iso = isoOf(cur, homeCur);
	if (iso)
		try {
			return new Intl.NumberFormat('en-US', { style: 'currency', currency: iso }).format(v);
		} catch {}
	return `${cur} ${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** Steam's history date ("3 Jun, 2024" or "Jun 3, 2024") written like the other dates on the page; kept as is when it can't be read. */
function historyDate(s: string) {
	const m = s.trim().match(/^(\d{1,2})\s+([A-Za-z]{3})[A-Za-z]*\.?,?\s+(\d{4})$/) ?? s.trim().match(/^([A-Za-z]{3})[A-Za-z]*\.?\s+(\d{1,2}),?\s+(\d{4})$/);
	if (!m) return s;
	const [day, mon] = /^\d/.test(m[1]) ? [Number(m[1]), m[2]] : [Number(m[2]), m[1]];
	const month = MONTHS.indexOf(mon.toLowerCase());
	if (month < 0 || day < 1 || day > 31) return s;
	return new Date(Number(m[3]), month, day).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
}

const CSS = `
#${ID}{position:fixed;inset:0;z-index:9000;overflow-y:auto;background:var(--sph-page);color:var(--sph-text);font-family:"Motiva Sans",Arial,sans-serif;font-size:13px}
#${ID} *{box-sizing:border-box}
#${ID} a{color:var(--sph-accent);text-decoration:none}
#${ID} a:hover{color:var(--sph-strong)}
#${ID} .ss-wrap{max-width:1020px;margin:0 auto;padding:28px 20px 60px}
#${ID} .ss-top{display:flex;align-items:center;gap:12px;margin-bottom:20px}
#${ID} .ss-top h1{font-size:26px;color:var(--sph-strong);font-weight:300;margin:0;letter-spacing:.5px}
#${ID} .ss-top .ss-sub{color:var(--sph-muted);font-size:12px}
#${ID} .ss-x{margin-inline-start:auto;background:var(--sph-hover);border:0;color:var(--sph-strong);border-radius:var(--sph-radius-sm);padding:6px 14px;cursor:pointer;font-size:13px}
#${ID} .ss-x:hover{background:var(--sph-accent);color:var(--sph-accent-ink)}
#${ID} .ss-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin-bottom:18px}
#${ID} .ss-tile{background:var(--sph-tile);border:1px solid var(--sph-line);border-radius:max(var(--sph-radius),2px);padding:12px 14px}
#${ID} .ss-k{color:var(--sph-muted);font-size:11px;text-transform:uppercase;letter-spacing:.6px}
#${ID} .ss-v{color:var(--sph-strong);font-size:24px;margin-top:4px;font-weight:300;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#${ID} .ss-s{color:var(--sph-muted);font-size:11px;margin-top:2px}
#${ID} .ss-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}
#${ID} .ss-card{background:var(--sph-tile);border:1px solid var(--sph-line);border-radius:max(var(--sph-radius),2px);padding:14px 16px;margin-bottom:14px}
#${ID} .ss-card h2{font-size:12px;text-transform:uppercase;letter-spacing:1px;color:var(--sph-accent);margin:0 0 12px;font-weight:bold;display:flex;align-items:center;gap:8px}
#${ID} .ss-card h2 span{margin-inline-start:auto;color:var(--sph-muted);text-transform:none;letter-spacing:0;font-weight:normal}
#${ID} .ss-bar{display:grid;grid-template-columns:120px 1fr 70px;gap:10px;align-items:center;margin:0 0 7px}
#${ID} .ss-bar .ss-n{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#${ID} .ss-bar .ss-t{height:10px;background:var(--sph-fill);border-radius:5px;overflow:hidden}
#${ID} .ss-bar .ss-t i{display:block;height:100%;border-radius:5px;background:var(--sph-accent)}
#${ID} .ss-bar .ss-r{text-align:end;color:var(--sph-strong);white-space:nowrap}
#${ID} .ss-rows div{display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--sph-line)}
#${ID} .ss-rows div b{color:var(--sph-strong);font-weight:normal}
#${ID} .ss-sep{border-top:1px solid var(--sph-line);margin:18px 0 14px}
#${ID} .ss-big{font-size:30px;color:var(--sph-strong);font-weight:300;margin:2px 0 10px}
${btnCss(`#${ID} .ss-btn`)}
#${ID} .ss-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:6px}
#${ID} .ss-wide{grid-template-columns:repeat(auto-fill,minmax(440px,1fr))}
#${ID} .ss-wide .ss-gn{min-width:120px}
#${ID} .ss-g{display:flex;align-items:center;gap:10px;background:var(--sph-fill);border-radius:4px;padding:4px 8px 4px 4px;color:var(--sph-text)}
#${ID} .ss-g:hover{background:var(--sph-hover)}
#${ID} .ss-g img{width:92px;height:34px;object-fit:cover;border-radius:2px;background:#0003;flex:none}
#${ID} .ss-g .ss-gn{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--sph-strong)}
#${ID} .ss-g .ss-gs{color:var(--sph-muted);font-size:11px;white-space:nowrap}
#${ID} .ss-cut{background:var(--sph-deal-bg);color:var(--sph-deal);padding:1px 6px;border-radius:2px;font-size:12px;white-space:nowrap}
#${ID} .ss-low{color:var(--sph-good);font-size:11px;white-space:nowrap}
#${ID} .ss-note{color:var(--sph-muted);font-size:12px}
#${ID} .ss-tools{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px}
@media (max-width:760px){#${ID} .ss-grid{grid-template-columns:1fr}}
`;

const capsule = (a: number) => `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${a}/capsule_184x69.jpg`;

/* Picture fallbacks for a game row: the small capsule, then header.jpg, then (newer games keep their pictures under
   a hashed path, so both fail) the header picture address Steam's own app details give. */
const headerAsk = new Map<number, Promise<string | undefined>>();
const sphImg = (img: HTMLImageElement): void => {
	const a = Number(img.src.match(/\/apps\/(\d+)\//)?.[1] ?? img.dataset.a);
	const step = Number(img.dataset.f ?? 0);
	img.dataset.f = String(step + 1);
	if (step === 0 && /capsule_184x69/.test(img.src)) return void (img.src = img.src.replace(/capsule_184x69\.jpg.*/, 'header.jpg'));
	if (step <= 1 && a && (headerAsk.has(a) || headerAsk.size < 40)) {
		img.dataset.a = String(a);
		if (!headerAsk.has(a))
			headerAsk.set(
				a,
				fetch(`/api/appdetails?appids=${a}&filters=basic`, { credentials: 'omit' })
					.then((r) => r.json())
					.then((j) => j?.[a]?.data?.header_image as string | undefined)
					.catch(() => undefined),
			);
		headerAsk.get(a)!.then((u) => (u && u !== img.src ? (img.src = u) : (img.style.visibility = 'hidden')));
		return;
	}
	img.style.visibility = 'hidden';
};

function barList(items: { name: string; value: number; label: string; href?: string }[]) {
	const max = Math.max(1, ...items.map((i) => i.value));
	return items
		.map(
			(i) =>
				`<div class="ss-bar"><span class="ss-n"${i.href ? ' data-no-i18n="name"' : ''} title="${esc(i.name)}">${i.href ? `<a href="${esc(i.href)}">${esc(i.name)}</a>` : esc(i.name)}</span><div class="ss-t"><i style="width:${Math.max(1.5, (i.value / max) * 100).toFixed(1)}%"></i></div><span class="ss-r">${esc(i.label)}</span></div>`,
		)
		.join('');
}

function spendingCard(sp: Spending | undefined, status: string, total?: Total, failed = false) {
	let h = `<div class="ss-card" id="ss-spend"><h2>Money spent on Steam<span>${sp ? `${fmt(sp.rows)} transactions · ${esc(new Date(sp.at).toLocaleString('en-US', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }))}` : ''}</span></h2>`;
	if (!sp) return h + `<div class="ss-note">${esc(status || 'Adding up your purchase history…')}</div></div>`;
	if (failed) h += `<div class="ss-note" style="color:var(--sph-bad);margin-bottom:8px">${esc(status)}</div>`;
	if (!sp.list.length) return h + `<div class="ss-note">No purchases found in your purchase history.</div></div>`;
	if (total?.mixed)
		h += `<div class="ss-k">Total spent, all currencies</div><div class="ss-big">≈ ${esc(amt(total.v, total.cur))}</div><div class="ss-note" style="margin:2px 0 14px">Converted with exchange rates from ${esc(total.at ? new Date(total.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'today')}. Each currency on its own:</div>`;
	// currencies with only wallet top-ups (gift cards from other regions…) have nothing spent to show
	const spent = spentList(sp);
	const shown = (spent.length ? spent : sp.list).slice(0, 3);
	const walletOnly = sp.list.length - spent.length;
	for (const [i, c] of shown.entries()) {
		const years = Object.entries(c.byYear)
			.filter(([y]) => y !== '?')
			.sort(([a], [b]) => Number(a) - Number(b));
		h +=
			(i ? '<div class="ss-sep"></div>' : '') +
			`<div class="ss-k">Total spent${sp.list.length > 1 ? ` (${esc(codeOf(c.currency))})` : ''}</div><div class="ss-big">${esc(amt(spentOf(c), c.currency))}</div>` +
			`<div class="ss-grid"><div class="ss-rows">` +
			`<div><span>Games &amp; DLC</span><b>${esc(amt(c.purchases, c.currency))}</b></div>` +
			`<div><span>Gifts bought</span><b>${esc(amt(c.gifts, c.currency))}</b></div>` +
			`<div><span>In-game purchases</span><b>${esc(amt(c.ingame, c.currency))}</b></div>` +
			`<div><span>Refunds</span><b>−${esc(amt(c.refunds, c.currency))}</b></div>` +
			`<div><span>Wallet top-ups <em style="opacity:.6;font-style:normal">(not added)</em></span><b>${esc(amt(c.wallet, c.currency))}</b></div>` +
			`<div><span>Community Market (net)</span><b>${c.market >= 0 ? '+' : '−'}${esc(amt(Math.abs(c.market), c.currency))}</b></div>` +
			`</div><div>${years.length ? `<div class="ss-k" style="margin-bottom:8px">Spent per year</div>${barList(years.map(([y, v]) => ({ name: y, value: Math.max(0, v), label: fmt(v) })))}` : ''}</div></div>`;
	}
	const more = spent.length - shown.length;
	if (more > 0) h += `<div class="ss-note" style="margin-top:6px">+ ${more} more ${more === 1 ? 'currency' : 'currencies'}${total?.mixed ? ', included in the total' : ''}.</div>`;
	if (walletOnly > 0 && spent.length) h += `<div class="ss-note" style="margin-top:6px">Nothing spent in ${walletOnly} other ${walletOnly === 1 ? 'currency' : 'currencies'} (only wallet top-ups, market sales or refunds).</div>`;
	return h + `<div class="ss-note" style="margin-top:10px">${sp.oldest ? `Since ${esc(historyDate(sp.oldest))}. ` : ''}From your Steam purchase history; wallet top-ups are not counted twice. <a href="#" data-act="rescan">Recalculate</a></div></div>`;
}

function libraryParts(lib: { at: number; games: LibGame[] } | undefined) {
	if (!lib?.games?.length) return { tiles: '', cards: `<div class="ss-card"><h2>Library</h2><div class="ss-note">No library data yet. Open Vaporkit settings → Account Stats and press "Refresh library data", or restart Steam.</div></div>` };
	const g = lib.games;
	const played = g.filter((x) => x.m > 0);
	const never = g.length - played.length;
	const total = played.reduce((a, x) => a + x.m, 0);
	const last2w = g.filter((x) => x.l && Date.now() / 1000 - x.l < 14 * 86400).length;
	const buckets: [string, (m: number) => boolean][] = [
		['Never played', (m) => m === 0],
		['Under 1 hour', (m) => m > 0 && m < 60],
		['1 – 5 hours', (m) => m >= 60 && m < 300],
		['5 – 20 hours', (m) => m >= 300 && m < 1200],
		['20 – 50 hours', (m) => m >= 1200 && m < 3000],
		['50 – 100 hours', (m) => m >= 3000 && m < 6000],
		['100+ hours', (m) => m >= 6000],
	];
	const dist = buckets.map(([name, f]) => {
		const n = g.filter((x) => f(x.m)).length;
		return { name, value: n, label: `${fmt(n)} · ${Math.round((n / g.length) * 100)}%` };
	});
	const top = [...played].sort((a, b) => b.m - a.m).slice(0, 10);
	const top10share = total ? Math.round((top.reduce((a, x) => a + x.m, 0) / total) * 100) : 0;
	const tiles =
		`<div class="ss-tile"><div class="ss-k">Games</div><div class="ss-v">${fmt(g.length)}</div><div class="ss-s">${fmt(last2w)} played in the last 2 weeks</div></div>` +
		`<div class="ss-tile"><div class="ss-k">Total playtime</div><div class="ss-v">${fmt(total / 60)}h</div><div class="ss-s">≈ ${fmt(total / 60 / 24)} days</div></div>` +
		`<div class="ss-tile"><div class="ss-k">Never played</div><div class="ss-v">${fmt(never)}</div><div class="ss-s">${Math.round((never / g.length) * 100)}% of your library</div></div>` +
		`<div class="ss-tile"><div class="ss-k">Average per played game</div><div class="ss-v">${played.length ? hours(total / played.length) : '—'}</div><div class="ss-s">${fmt(played.length)} games played</div></div>`;
	const cards =
		`<div class="ss-grid"><div class="ss-card"><h2>Playtime split</h2>${barList(dist)}</div>` +
		`<div class="ss-card"><h2>Most played<span>top 10 = ${top10share}% of your time</span></h2>${barList(top.map((x) => ({ name: x.n, value: x.m, label: hours(x.m), href: `https://store.steampowered.com/app/${x.a}/` })))}</div></div>`;
	return { tiles, cards };
}

function backlogCard(lib: { games: LibGame[] } | undefined, opts: { sort: string; barely: boolean; all: boolean }) {
	if (!lib?.games?.length) return '';
	let list = lib.games.filter((x) => (opts.barely ? x.m < 60 : x.m === 0));
	list = list.sort((a, b) => (opts.sort === 'name' ? a.n.localeCompare(b.n) : opts.sort === 'old' ? (a.p || 9e9) - (b.p || 9e9) : b.p - a.p));
	const shown = opts.all ? list : list.slice(0, 40);
	return (
		`<div class="ss-card" id="ss-backlog"><h2>Backlog: games you never played<span>${fmt(list.length)} games</span></h2>` +
		`<div class="ss-tools"><button class="ss-btn ${opts.sort === 'new' ? 'on' : ''}" data-sort="new">Recently added</button><button class="ss-btn ${opts.sort === 'old' ? 'on' : ''}" data-sort="old">Oldest first</button><button class="ss-btn ${opts.sort === 'name' ? 'on' : ''}" data-sort="name">A–Z</button>` +
		`<button class="ss-btn ${opts.barely ? 'on' : ''}" data-act="barely" style="margin-inline-start:auto">Include games played under 1 hour</button></div>` +
		`<div class="ss-list">${shown
			.map(
				(x) =>
					`<a class="ss-g" href="https://store.steampowered.com/app/${x.a}/"><img loading="lazy" src="${capsule(x.a)}"><span class="ss-gn">${esc(x.n)}</span><span class="ss-gs">${x.m ? hours(x.m) : x.p ? esc(day(x.p)) : ''}</span></a>`,
			)
			.join('')}</div>` +
		(list.length > shown.length ? `<div style="margin-top:10px;text-align:center"><button class="ss-btn" data-act="all">Show all ${fmt(list.length)}</button></div>` : '') +
		`</div>`
	);
}

/** The whole wishlist's price: four even tiles. */
function wishValueHtml(v: WishState['value']) {
	if (!v) return '';
	const cut = v.full > 0 ? Math.round((1 - v.now / v.full) * 100) : 0;
	const tile = (k: string, val: string, s: string) => `<div class="ss-tile"><div class="ss-k">${esc(k)}</div><div class="ss-v">${esc(val)}</div><div class="ss-s">${esc(s)}</div></div>`;
	const m = (n: number) => formatMoney(n, v.currency);
	return (
		`<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:14px">` +
		tile('Whole wishlist today', m(v.now), cut > 0 ? `${cut}% off in total` : 'Nothing off') +
		tile('At full price', m(v.full), `${fmt(v.games)} game${v.games === 1 ? '' : 's'} with a price`) +
		tile('At lowest prices ever', m(v.low), v.full > v.low ? `${Math.round((1 - v.low / v.full) * 100)}% off in total` : '') +
		tile('You save today', v.full > v.now ? m(v.full - v.now) : '—', v.unpriced ? `${fmt(v.unpriced)} without a price` : 'Every game counted') +
		`</div>`
	);
}

function wishlistCard(st: WishState | undefined, s: Settings) {
	if (!s.modules.wishlist) return '';
	let h = `<div class="ss-card" id="ss-wishlist"><h2>Wishlist deals<span>${st ? `checked ${esc(new Date(st.at).toLocaleString('en-US', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }))} · ${st.total} games on your wishlist` : ''}</span></h2>`;
	if (!st) return h + `<div class="ss-note">Not checked yet. Open Vaporkit settings → Wishlist Alerts → Check now.</div></div>`;
	if (st.error) h += `<div class="ss-note" style="color:var(--sph-bad);margin-bottom:8px">${esc(st.error)}</div>`;
	h += wishValueHtml(st.value);
	if (!st.total && !st.error) return h + `<div class="ss-note">Your wishlist is empty.</div></div>`;
	if (!st.deals.length) return h + `<div class="ss-note">Nothing on your wishlist is on sale right now.</div></div>`;
	const row = (d: Deal) =>
		`<a class="ss-g" href="https://store.steampowered.com/app/${d.appid}/"><img loading="lazy" src="${capsule(d.appid)}"><span class="ss-gn">${esc(d.name)}</span>` +
		`${d.targetUnchecked ? '<span class="ss-low" style="color:var(--sph-mid)" title="No exchange rates: the usual sale rules were used">Target not checked</span>' : ''}${d.targetHit && d.target !== undefined ? `<span class="ss-low">Target ${esc(formatMoney(d.target, d.targetCurrency || d.currency))}</span>` : d.atLow ? '<span class="ss-low">Lowest ever</span>' : d.nearLow ? '<span class="ss-low" style="color:var(--sph-mid)">Near lowest</span>' : ''}${d.cut > 0 ? `<span class="ss-cut">-${d.cut}%</span>` : ''}<span style="color:var(--sph-strong);white-space:nowrap">${esc(formatMoney(d.price, d.currency))}</span></a>`;
	const alerts = st.deals.filter((d) => isAlert(d, s));
	const rest = st.deals.filter((d) => !isAlert(d, s));
	if (alerts.length) h += `<div class="ss-k" style="margin-bottom:6px">Matches your alert</div><div class="ss-list ss-wide" style="margin-bottom:12px">${alerts.map(row).join('')}</div>`;
	if (rest.length) h += `<div class="ss-k" style="margin-bottom:6px">Other wishlist games on sale</div><div class="ss-list ss-wide">${rest.map(row).join('')}</div>`;
	const src = st.source === 'itad' ? 'IsThereAnyDeal' : 'Augmented Steam';
	const from =
		st.localised === 'all'
			? `Prices from the Steam store (${esc(st.country)}); lowest-ever prices from ${src}`
			: st.localised === 'some'
				? `Prices from ${src}, and from the Steam store (${esc(st.country)}) for games ${src} has no local price for`
				: `Prices from ${src} (${esc(st.country)})`;
	return h + `<div class="ss-note" style="margin-top:10px">${from}.</div></div>`;
}

export async function mountStatsPage(settings: Settings) {
	// a button on the purchase history page itself
	const head = document.querySelector('.page_content h2.pageheader, .page_content .pageheader, h2.pageheader');
	if (settings.modules.stats && head && !document.getElementById('sph-stats-btn')) {
		const b = document.createElement('a');
		b.id = 'sph-stats-btn';
		b.classList.add('sph-ui');
		b.dataset.sphWin = 'stats';
		b.href = '#sph-stats';
		b.textContent = '📊 Account stats';
		b.style.cssText = 'float:inline-end;font-size:14px;background:var(--sph-accent-soft);color:var(--sph-accent);padding:6px 14px;border-radius:var(--sph-radius-sm);text-decoration:none;margin-top:4px';
		head.appendChild(b);
	}
	const route = () => {
		if (/^#sph-(stats|wishlist)/.test(location.hash)) open(settings).catch((e) => console.error('[Account stats]', e));
		else {
			const el = document.getElementById(ID);
			if (el) {
				el.remove();
				document.documentElement.style.overflow = ''; // open() locked the page's scrolling
			}
		}
	};
	window.addEventListener('hashchange', route);
	route();
}

// One purchase-history crawl at a time, shared by every opening of the page (closing the page doesn't stop
// it, and opening it again joins the one that is running). Progress goes to the page that is open now.
let scanning: Promise<Spending> | undefined;
let scanStatus = '';
let onScanProgress: ((m: string) => void) | undefined;
const sharedScan = () =>
	(scanning ??= scanSpending((m) => {
		scanStatus = m;
		onScanProgress?.(m);
	})
		.then((r) => {
			be.dataSet('spending', JSON.stringify(r)).catch(() => {});
			return r;
		})
		.finally(() => {
			scanning = undefined;
			scanStatus = '';
			onScanProgress = undefined;
		}));

async function open(settings: Settings) {
	if (document.getElementById(ID)) {
		// already open (e.g. on the stats part) and "See all deals" was pressed: go to the deals
		if (location.hash.startsWith('#sph-wishlist')) document.getElementById('ss-wishlist')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
		return;
	}
	if (!document.getElementById(`${ID}-css`)) {
		const st = document.createElement('style');
		st.id = `${ID}-css`;
		st.textContent = CSS;
		document.head.appendChild(st);
	}
	const root = document.createElement('div');
	root.id = ID;
	root.classList.add('sph-ui');
	root.dataset.sphWin = 'stats';
	document.body.appendChild(root);
	root.addEventListener('error', (e) => (e.target as HTMLElement)?.tagName === 'IMG' && sphImg(e.target as HTMLImageElement), true);
	document.documentElement.style.overflow = 'hidden';
	const wantWish = location.hash.startsWith('#sph-wishlist');

	const showStats = settings.modules.stats;
	let lib: { at: number; games: LibGame[] } | undefined;
	let wish: WishState | undefined;
	let sp: Spending | undefined;
	// the store's currency and today's rates, for one total when purchases were made in several currencies
	let storeCur: string | undefined;
	let fx: Rates | undefined;
	let loaded = false;
	let status = '';
	/** the last count failed */
	let failed = false;
	const opts = { sort: 'new', barely: false, all: false };

	const render = () => {
		if (!root.isConnected) return;
		if (!loaded) {
			// the saved data is still being read: the title and Close are there from the first moment
			root.innerHTML = `<div class="ss-wrap"><div class="ss-top"><div><h1>${showStats ? 'Your Steam account' : 'Wishlist deals'}</h1><div class="ss-sub">Vaporkit · only you can see this</div></div><button class="ss-x" data-act="close">Close ✕</button></div><div class="ss-note">Loading…</div></div>`;
			return;
		}
		homeCur = storeCur;
		const libP = showStats ? libraryParts(lib) : { tiles: '', cards: '' };
		const main = sp?.list?.[0] as CurrencySpend | undefined;
		const total = totalOf(sp, storeCur, fx);
		const several = sp ? spentList(sp) : [];
		const count = total?.mixed ? several.reduce((n, c) => n + c.count, 0) : (main?.count ?? 0);
		// (no line break inside an amount: "UAH" on one line and "72,667.00" on the next)
		const parts = several.length > 1 ? several.map((c) => amt(spentOf(c), c.currency).replace(/ /g, '\u00a0')).join(' + ') : '';
		const big = total ? `${total.mixed ? '≈ ' : ''}${amt(total.v, total.cur)}` : main ? amt(spentOf(main), main.currency) : '…';
		const sub = main ? `${fmt(count)} purchases${parts ? ` · ${parts}` : ''}` : status || 'calculating';
		const spendTile = showStats
			? `<div class="ss-tile" style="grid-column:span 2"><div class="ss-k">Spent on Steam</div><div class="ss-v">${esc(big)}</div><div class="ss-s" title="${esc(sub)}">${esc(sub)}</div></div>`
			: '';
		const scroll = root.scrollTop;
		root.innerHTML =
			`<div class="ss-wrap"><div class="ss-top"><div><h1>${showStats ? 'Your Steam account' : 'Wishlist deals'}</h1><div class="ss-sub">Vaporkit · only you can see this</div></div><button class="ss-x" data-act="close">Close ✕</button></div>` +
			(showStats ? `<div class="ss-tiles">${spendTile}${libP.tiles}</div>` : '') +
			(wantWish ? wishlistCard(wish, settings) : '') +
			(showStats ? spendingCard(sp, status, totalOf(sp, storeCur, fx), failed) + libP.cards + backlogCard(lib, opts) : '') +
			(!wantWish ? wishlistCard(wish, settings) : '') +
			(showStats && lib ? `<div class="ss-note">Library data from ${esc(new Date(lib.at).toLocaleString('en-US', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }))}.</div>` : '') +
			`</div>`;
		root.scrollTop = scroll;
	};

	root.addEventListener('click', (e) => {
		const t = (e.target as HTMLElement).closest('[data-act],[data-sort]') as HTMLElement | null;
		if (!t) return;
		e.preventDefault();
		const act = t.dataset.act;
		if (t.dataset.sort) opts.sort = t.dataset.sort;
		else if (act === 'barely') opts.barely = !opts.barely;
		else if (act === 'all') opts.all = true;
		else if (act === 'close') {
			root.remove();
			document.documentElement.style.overflow = '';
			history.replaceState(null, '', location.pathname + location.search);
			return;
		} else if (act === 'rescan') {
			const was = sp;
			sp = undefined;
			scan(was);
		}
		render();
	});

	/** `was`: the figures shown until now, back again (with the reason) when the new count fails */
	const scan = async (was?: Spending) => {
		try {
			// a crawl that is already running (started by an earlier opening of this page) is joined, not doubled
			failed = false;
			status = (scanning && scanStatus) || 'Adding up your purchase history…';
			const job = sharedScan();
			onScanProgress = (m) => {
				status = m;
				const el = root.querySelector('#ss-spend .ss-note');
				if (el) el.textContent = m;
			};
			render();
			sp = await job;
		} catch (e: any) {
			status = `Could not read the purchase history: ${e?.message ?? e}`;
			sp ??= was;
			failed = true;
		}
		render();
	};

	render();
	const [libRaw, wishRaw, spRaw] = await Promise.all([
		showStats ? be.dataGet('library').catch(() => '') : '',
		be.dataGet('wishlist_state').catch(() => ''),
		showStats ? be.dataGet('spending').catch(() => '') : '',
	]);
	lib = asObject<{ at: number; games: LibGame[] }>(libRaw);
	wish = asObject<WishState>(wishRaw);
	sp = asObject<Spending>(spRaw);
	loaded = true;
	if (showStats) {
		(async () => {
			const saved = asObject<{ cc: string }>(await be.dataGet('store_country').catch(() => ''))?.cc;
			const cc = settings.country !== 'auto' ? settings.country : saved;
			storeCur = cc ? currencyFor(cc) : undefined;
			fx = await loadRates().catch(() => undefined);
			// only an account with purchases in several currencies shows anything new
			if (root.isConnected && sp && spentList(sp).length > 1) render();
		})();
	}
	// closed while the data was read: nothing to draw, and no purchase-history crawl for a page nobody sees
	if (!root.isConnected) return;
	render();
	if (wantWish) root.querySelector('#ss-wishlist')?.scrollIntoView();
	if (showStats && (scanning || !sp || Date.now() - sp.at > 24 * 3600 * 1000)) scan();
}
