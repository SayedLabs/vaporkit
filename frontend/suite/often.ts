// Two scripts that each put a thing back as they want it go round for ever, and inside a MutationObserver Steam never
// gets a turn: it hangs. Everything Vaporkit writes from an observer that another script could undo asks here first.
const seen = new WeakMap<object, { n: number; at: number }>();

/** true when this was asked more than `max` times for the same thing within `ms`: leave it alone until that time is over. */
export function tooOften(what: object, max: number, ms: number): boolean {
	const now = Date.now();
	const s = seen.get(what);
	if (!s || now - s.at > ms) {
		seen.set(what, { n: 1, at: now });
		return false;
	}
	return ++s.n > max;
}
