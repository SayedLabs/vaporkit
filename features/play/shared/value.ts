// What your library is worth next to what you paid. Only one currency is added up (the store's).

export interface LibValue {
	cur: string;
	/** games with a store price in the library */
	priced: number;
	full: number;
	today: number;
	/** games whose real price is known (purchase history or typed), in the store's currency */
	paidGames: number;
	paid: number;
	/** full price of those same games that still have a store price, and what was paid for exactly those */
	paidFull: number;
	paidForThose: number;
	/** games whose store price was not asked for yet */
	waiting: number;
	/** paid prices in another currency (left out) */
	other: number;
}

export function libraryValue(
	ids: Iterable<number>,
	prices: { cur: string; items: Record<string, [number, number] | 0>; miss?: number[] } | undefined,
	paid: Record<string, { v: number; cur: string }>,
): LibValue | undefined {
	if (!prices?.cur) return undefined;
	const r: LibValue = { cur: prices.cur, priced: 0, full: 0, today: 0, paidGames: 0, paid: 0, paidFull: 0, paidForThose: 0, waiting: 0, other: 0 };
	const miss = new Set(prices.miss ?? []);
	for (const id of new Set(ids)) {
		const it = prices.items[id];
		if (it === undefined && !miss.has(id)) r.waiting++;
		if (it) {
			r.priced++;
			r.full += it[0] / 100;
			r.today += it[1] / 100;
		}
		const p = paid[id];
		if (!p) continue;
		if (p.cur !== prices.cur) {
			r.other++;
			continue;
		}
		r.paidGames++;
		r.paid += p.v;
		if (it) {
			r.paidFull += it[0] / 100;
			r.paidForThose += p.v;
		}
	}
	return r.priced || r.paidGames ? r : undefined;
}
