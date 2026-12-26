// Pure price-history maths. No Steam / DOM access here, so it can be tested
// on its own and reused by other plugins.

export interface PricePoint {
	/** time in ms */
	t: number;
	price: number;
	regular: number;
	/** discount percent, 0-100 */
	cut: number;
}

export interface Sale {
	start: number;
	/** undefined while the sale is still running */
	end?: number;
	cut: number;
	price: number;
}

export interface PriceStats {
	first?: number;
	lowest?: { price: number; cut: number; t: number; times: number };
	highestRegular?: number;
	sales: Sale[];
	salesLastYear: number;
	biggestCut: number;
	avgCut: number;
	lastSale?: Sale;
	daysSinceLastSale?: number;
	avgDaysBetweenSales?: number;
	onSaleNow: boolean;
}

const DAY = 86400000;

/** Sort, drop bad rows and merge points that don't change anything. */
export function cleanHistory(points: PricePoint[]): PricePoint[] {
	const sorted = points
		.filter((p) => Number.isFinite(p.t) && Number.isFinite(p.price) && p.price >= 0)
		.sort((a, b) => a.t - b.t);
	const out: PricePoint[] = [];
	for (const p of sorted) {
		const last = out[out.length - 1];
		if (last && last.price === p.price && last.cut === p.cut) continue;
		if (last && last.t === p.t) out[out.length - 1] = p;
		else out.push(p);
	}
	return out;
}

export function computeStats(raw: PricePoint[], now = Date.now()): PriceStats {
	const h = cleanHistory(raw);
	const stats: PriceStats = { sales: [], salesLastYear: 0, biggestCut: 0, avgCut: 0, onSaleNow: false };
	if (!h.length) return stats;
	stats.first = h[0].t;

	let lowest: PriceStats['lowest'];
	let open: Sale | undefined;
	for (const p of h) {
		if (p.price > 0 || p.regular > 0) {
			if (!lowest || p.price < lowest.price) lowest = { price: p.price, cut: p.cut, t: p.t, times: 1 };
		}
		stats.highestRegular = Math.max(stats.highestRegular ?? 0, p.regular);
		if (p.cut > 0) {
			if (!open) {
				open = { start: p.t, cut: p.cut, price: p.price };
				stats.sales.push(open);
			} else {
				open.cut = Math.max(open.cut, p.cut);
				open.price = Math.min(open.price, p.price);
			}
		} else if (open) {
			open.end = p.t;
			open = undefined;
		}
	}
	if (lowest) lowest.times = Math.max(1, stats.sales.filter((s) => s.price === lowest!.price).length);
	stats.lowest = lowest;
	stats.onSaleNow = !!open;

	const sales = stats.sales;
	if (sales.length) {
		stats.biggestCut = Math.max(...sales.map((s) => s.cut));
		stats.avgCut = Math.round(sales.reduce((a, s) => a + s.cut, 0) / sales.length);
		stats.salesLastYear = sales.filter((s) => s.start >= now - 365 * DAY).length;
		stats.lastSale = sales[sales.length - 1];
		const lastEnd = stats.lastSale.end;
		stats.daysSinceLastSale = lastEnd === undefined ? 0 : Math.max(0, Math.floor((now - lastEnd) / DAY));
		if (sales.length > 1) {
			const gaps: number[] = [];
			for (let i = 1; i < sales.length; i++) gaps.push((sales[i].start - sales[i - 1].start) / DAY);
			stats.avgDaysBetweenSales = Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length);
		}
	}
	return stats;
}

/** Points to draw for a time window, with a point carried in from before the window. */
export function windowed(points: PricePoint[], from: number, now = Date.now()): PricePoint[] {
	const h = cleanHistory(points);
	const inside = h.filter((p) => p.t >= from);
	const before = h.filter((p) => p.t < from).pop();
	const out = before ? [{ ...before, t: from }, ...inside] : inside;
	if (out.length) out.push({ ...out[out.length - 1], t: now });
	return out;
}
