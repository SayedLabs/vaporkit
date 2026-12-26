// When it is safe to touch Steam's library collections.
//
// Steam's collection lists (collectionStore.userCollections, uncategorizedCollection, ...) are mobx computed values
// with keepAlive. They read a plain map (m_mapCollectionsFromStorage) that Steam only creates once it has logged in
// and loaded the user's collections from cloud storage. Reading one of them before that throws, and because the map
// is not observable the computed depends on nothing: mobx keeps the error and re-throws it for the rest of the
// session. The Library then shows "An error occurred while rendering this content" until Steam restarts.
//
// So no feature may read or write collections until steamCollectionsReady() is true. The check itself reads only
// plain fields, never a computed one, so calling it early is harmless.
const W = window as any;

/** True once Steam has logged in and loaded the user's collections (and the app list). Never throws. */
export function steamCollectionsReady(): boolean {
	try {
		const cs = W.collectionStore;
		const as = W.appStore;
		if (!cs || !as) return false;
		if (!(as.m_mapApps?.size > 0)) return false;
		const m = cs.m_mapCollectionsFromStorage;
		// "favorite" and "hidden" always exist once Steam has loaded them; an unknown layout (Steam renamed the
		// field) stays false, so collection syncs just wait instead of risking the Library
		return !!m && typeof m.get === 'function' && m.size > 0;
	} catch {
		return false;
	}
}

let waiting: Promise<boolean> | undefined;

/** Resolves true once collections are ready, or false after `maxMs` (default 5 minutes). Checks once a second,
 *  and stops checking as soon as it has an answer. All callers share one wait. */
export function whenSteamReady(maxMs = 5 * 60_000): Promise<boolean> {
	if (steamCollectionsReady()) return Promise.resolve(true);
	if (waiting) return waiting;
	const started = Date.now();
	waiting = new Promise<boolean>((resolve) => {
		const tick = () => {
			if (steamCollectionsReady()) return resolve(true);
			if (Date.now() - started >= maxMs) return resolve(false);
			setTimeout(tick, 1000);
		};
		setTimeout(tick, 1000);
	}).finally(() => (waiting = undefined));
	return waiting;
}

/** Steam's own user collections, or [] when not ready or anything goes wrong. */
export function userCollections(): any[] {
	if (!steamCollectionsReady()) return [];
	try {
		const list = W.collectionStore.userCollections;
		return Array.isArray(list) ? list : [];
	} catch {
		return [];
	}
}

/** collectionStore.GetCollection(id), or undefined when not ready or anything goes wrong. */
export function getCollection(id: string): any {
	if (!id || !steamCollectionsReady()) return undefined;
	try {
		return W.collectionStore.GetCollection?.(id);
	} catch {
		return undefined;
	}
}
