// Tiny diagnostics log: the last 60 lines in <Steam>/millennium-backlog-tracker/diag.json
const lines: string[] = [];
let timer: any;
export function diag(msg: string) {
	try {
		lines.push(`${new Date().toISOString()} ${msg}`);
		if (lines.length > 60) lines.splice(0, lines.length - 60);
		clearTimeout(timer);
		timer = setTimeout(() => {
			try {
				backend.blWrite('diag', JSON.stringify(lines)).catch(() => {});
			} catch {}
		}, 1000);
	} catch {}
}
