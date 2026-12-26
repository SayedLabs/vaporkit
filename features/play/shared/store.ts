// Safe reading and writing of the plugin's data files.
// A file that can't be read is never overwritten with empty data: we fall back to the backup
// copy, keep the bad file aside, and (if it simply couldn't be opened) don't save at all.
import { asObj } from './util';

const W = window as any;
const READ_ERROR = '!ERR';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const setAside = new Set<string>();

export interface ReadResult<T> {
	data?: T;
	/** false = the file exists but couldn't be read: don't write over it this session */
	canSave: boolean;
}

export async function readJson<T>(name: string, valid: (d: any) => boolean = (d) => !!d && typeof d === 'object'): Promise<ReadResult<T>> {
	let raw: unknown = READ_ERROR;
	for (let attempt = 0; attempt < 3; attempt++) {
		raw = await backend.ptiRead(name).catch(() => READ_ERROR);
		if (raw !== READ_ERROR) break;
		await sleep(1500); // locked for a moment (antivirus, cloud sync): try again
	}
	if (raw === '' || raw === undefined || raw === null) {
		// no file: a new start, unless a backup exists (main file lost by cloud sync / antivirus)
		const bak = await backend.ptiReadBackup(name).catch(() => READ_ERROR);
		if (bak === READ_ERROR) return { canSave: false };
		const b = bak ? asObj<T>(bak) : undefined;
		if (b !== undefined && valid(b)) {
			await writeJson(name, b, true);
			return { data: b, canSave: true };
		}
		return { canSave: true };
	}
	if (raw !== READ_ERROR) {
		const d = asObj<T>(raw);
		if (d !== undefined && valid(d)) return { data: d, canSave: true };
		// broken file: keep one copy of it (once per session), then use the backup
		if (!setAside.has(name)) {
			setAside.add(name);
			await backend.ptiSetAside(name).catch(() => false);
		}
	}
	const bak = await backend.ptiReadBackup(name).catch(() => READ_ERROR);
	const b = bak && bak !== READ_ERROR ? asObj<T>(bak) : undefined;
	const usable = b !== undefined && valid(b);
	// main file can't be opened, or it's broken and the backup can't be opened: don't write over either
	if (raw === READ_ERROR || bak === READ_ERROR) return { data: usable ? b : undefined, canSave: false };
	if (usable) await writeJson(name, b, true); // put the recovered copy back (keeping the backup as it is)
	return { data: usable ? b : undefined, canSave: true };
}

export async function writeJson(name: string, data: unknown, keepBak = false): Promise<boolean> {
	try {
		return (await backend.ptiWrite(name, JSON.stringify(data), keepBak)) === true;
	} catch {
		return false;
	}
}

// ---- one folder per Steam account (named by a salted hash, so the account id isn't in the name) ----

let accountReady: Promise<void> | undefined;

function fnv(s: string, seed: number) {
	let h = seed >>> 0;
	for (let i = 0; i < s.length; i++) {
		h ^= s.charCodeAt(i);
		h = Math.imul(h, 0x01000193) >>> 0;
	}
	return h.toString(16).padStart(8, '0');
}

/**
 * Point the backend at this account's folder. Waits for Steam to say who's signed in
 * (data is never read or written before that, so accounts can't mix).
 */
export function ensureAccount(): Promise<void> {
	if (!accountReady)
		accountReady = (async () => {
			let id = '';
			for (let i = 0; !id; i++) {
				try {
					id = String(W.App?.m_CurrentUser?.strSteamID ?? '');
				} catch {}
				if (!/^\d{5,}$/.test(id)) {
					id = '';
					await sleep(i < 60 ? 500 : 5000);
				}
			}
			// the salt file may be locked for a moment: wait for it (a new salt would mean a new folder)
			let salt = '';
			for (let i = 0; !salt; i++) {
				salt = String((await backend.ptiSalt().catch(() => '')) || '');
				if (!salt) await sleep(i < 10 ? 1000 : 5000);
			}
			const key = `u${fnv(salt + id, 0x811c9dc5)}${fnv(id + salt, 0x9e3779b9)}`;
			for (let i = 0; i < 5 && !(await backend.ptiSetAccount(key).catch(() => false)); i++) await sleep(1000);
		})();
	return accountReady;
}
