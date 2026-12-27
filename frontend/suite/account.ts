// Notes, the backlog, gifts and achievement points belong to one Steam account (backend/account.lua). Everything
// that reads or writes them goes through `mine`, which first tells the backend whose files to use.

let current = '';
let asking: Promise<void> | undefined;
/** How long a page waits for that before it says so (ms). */
const WAIT = 20000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** SteamID of the account signed in to Steam ('' while Steam can't say). */
function signedIn(): string {
	const id = String((window as any).App?.m_CurrentUser?.strSteamID ?? '');
	return /^7656119\d{10}$/.test(id) ? id : '';
}

async function choose() {
	let missing = 0;
	for (let i = 0; !current; i++) {
		const id = signedIn();
		// a call that isn't there: this file is newer than the running backend (updated, Steam not restarted yet).
		// That backend only knows one set of files, so go on with it.
		let ok: unknown = false;
		try {
			if (id) ok = await (backend as any).vkAccount(`id:${id}`);
			missing = 0;
		} catch {
			ok = ++missing > 2;
		}
		if (ok === true) current = id;
		else await sleep(i < 60 ? 500 : 5000);
	}
}

/** SteamID of the account whose files are in use ('' until `mine` has run once). */
export const accountInUse = () => current;

/** Settles once the account is known, however long that takes (Steam can wait at its sign-in screen for minutes). */
export const whenAccount = (): Promise<void> => (current ? Promise.resolve() : (asking ??= choose()));

/** Runs a backend call on the signed-in account's files. Waits until Steam knows who that is. */
export async function mine<T>(call: () => Promise<T>): Promise<T> {
	if (!current) {
		asking ??= choose(); // (goes on asking after the time limit, so a later call can still work)
		let timer: any;
		const late = new Promise<never>((_, no) => (timer = setTimeout(() => no(new Error("Steam hasn't said which account is signed in. Try again in a moment.")), WAIT)));
		await Promise.race([asking, late]).finally(() => clearTimeout(timer));
	}
	const now = signedIn();
	// what is in memory belongs to the account before: never mix the two
	if (now && now !== current) throw new Error('Another account signed in. Restart Steam to use its data.');
	return call();
}
