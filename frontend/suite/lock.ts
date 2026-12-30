// Every backend call carries a key that only Vaporkit's own window knows (see backend/guard.lua): scripts on Steam's
// web pages can reach the same functions. Imported first, so no call goes out without it.
const KEY = 'sayedlabs.vaporkit.key';

let own = '';
function ownKey(): string {
	if (own) return own;
	try {
		own = localStorage.getItem(KEY) ?? '';
	} catch {}
	if (!/^[\da-f]{48}$/.test(own)) {
		own = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('');
		try {
			localStorage.setItem(KEY, own);
			// (what the version before this one kept)
			localStorage.removeItem('sayedlabs.libraryTweaks.key');
		} catch {}
	}
	return own;
}

type Call = (...a: unknown[]) => Promise<unknown>;
const why = (e: unknown) => String((e as Error)?.message ?? e);

/** Puts the key in front of every call of `b`. */
export function lock(b: Record<string, Call>) {
	const hello = b.vkGuard;
	let ready: Promise<string> | undefined;
	const shake = async () => {
		try {
			return (await hello(ownKey())) === 'open' ? '' : ownKey();
		} catch (e) {
			// the backend that runs is older than this window (updated, Steam not restarted yet): it knows no key,
			// and would take it for the first value
			if (/function not found/i.test(why(e))) return '';
			throw e;
		}
	};
	for (const name of Object.keys(b)) {
		if (name === 'vkGuard') continue;
		const f = b[name];
		b[name] = async (...a) => {
			for (let again = false; ; again = true) {
				const mine = (ready ??= shake());
				try {
					const k = await mine;
					return await (k ? f(k, ...a) : f(...a));
				} catch (e) {
					const locked = /vaporkit: locked/.test(why(e));
					// no answer to hello, or the backend started again and forgot the key: say hello again
					if (ready === mine && (locked || (await mine.then(() => false, () => true)))) ready = undefined;
					if (again || !locked) throw e;
				}
			}
		};
	}
}

lock(backend as any);
