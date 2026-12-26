// Tiny diagnostics log: keeps the last lines in <Steam>/millennium-price-history/data/diag_<name>.json
const lines: Record<string, string[]> = {};
const timers: Record<string, any> = {};
export function diag(name: string, msg: string) {
	// store pages never write: a backend call from a page can hold the next page (see net.ts)
	if (typeof location !== 'undefined' && location.hostname !== 'steamloopback.host') return;
	try {
		const l = (lines[name] ??= []);
		l.push(`${new Date().toISOString()} ${typeof location !== 'undefined' ? location.pathname.slice(0, 60) : ''} ${msg}`);
		if (l.length > 80) l.splice(0, l.length - 80);
		clearTimeout(timers[name]);
		timers[name] = setTimeout(() => {
			try {
				(backend as any).dataSet(`diag_${name}`, JSON.stringify(l)).catch(() => {});
			} catch {}
		}, 500);
	} catch {}
}
