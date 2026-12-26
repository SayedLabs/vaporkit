// Tiny diagnostics log: keeps the last lines in <Steam>/millennium-achievement-helper/diag_<name>.json
const lines: Record<string, string[]> = {};
const timers: Record<string, any> = {};
export function diag(name: string, msg: string) {
	try {
		const l = (lines[name] ??= []);
		// the same message again (e.g. a repeating error) is not logged twice in a row
		if (l.length && l[l.length - 1].endsWith(` ${msg}`)) return;
		l.push(`${new Date().toISOString()} ${typeof location !== 'undefined' ? location.pathname.slice(0, 60) : ''} ${msg}`);
		if (l.length > 30) l.splice(0, l.length - 30);
		clearTimeout(timers[name]);
		timers[name] = setTimeout(() => {
			try {
				backend.achDataSet(`diag_${name}`, JSON.stringify(l)).catch(() => {});
			} catch {}
		}, 500);
	} catch {}
}
