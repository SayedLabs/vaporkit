// The look a feature really uses: its own, or the one from Vaporkit → Colours & look ("same colours as the rest").
import { currentPrice, onPrice } from '../../features/price/frontend/store';
import { DEFAULT_THEME } from '../../features/price/shared/theme';

interface Own {
	/** true = follow Vaporkit → Colours & look */
	suite: boolean;
	same: boolean;
	all: any;
}

export function effectiveLook<T extends Own>(t: T): T {
	if (!t.suite) return t;
	const p = currentPrice()?.theme ?? DEFAULT_THEME;
	return { ...t, same: true, all: p.same === false && p.win?.library ? p.win.library : p.all };
}

/** Calls back when the shared look changed. */
export function onSuiteLook(f: () => void): () => void {
	let last = '';
	return onPrice((s) => {
		const now = JSON.stringify(s.theme);
		if (now === last) return;
		last = now;
		f();
	});
}
