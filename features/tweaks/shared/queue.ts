// Are the downloads done? Kept apart from Steam's window so it can be tested on its own.
// It needs proof: every app that was downloading or queued must be listed as completed. Anything unclear
// (paused, failed, taken off the list, no list from Steam) counts as not done, so nothing happens by mistake.

/** Steam also reports the downloads of your other PCs that are signed in: this PC is client "0" (older clients give no id). */
export const here = (x: any) => x?.remote_client_id === undefined || String(x.remote_client_id) === '0';

/** This PC's list, in either shape: one entry per app, or (newer clients) an entry per PC holding its apps in item_data. */
export function flat(items: any[] | undefined): any[] {
	const out: any[] = [];
	for (const i of items ?? []) {
		if (!here(i)) continue;
		if (Array.isArray(i?.item_data)) for (const d of i.item_data) out.push({ ...i, ...d, item_data: undefined });
		else if (i) out.push(i);
	}
	return out;
}

/** In the queue or being worked on. Updates Steam only planned for later (queue_index -1) are not. */
export const waiting = (i: any) => !i.completed && (!!i.active || (typeof i.queue_index === 'number' ? i.queue_index >= 0 : !(Number(i.deferred_time) > 0)));

/** The app Steam is downloading now (0 = none). Shaders, Workshop items and uploads to other PCs are not downloads you wait for. */
export function working(o: any): number {
	const id = Number(o?.update_appid) || 0;
	if (id <= 0 || !o.update_state || o.update_state === 'None') return 0;
	return o.update_is_shader || o.update_is_workshop || o.update_is_upload ? 0 : id;
}

/** Every app with a download that is running or queued. */
export function pending(o: any, items: any[] | undefined): number[] {
	const ids = flat(items).filter(waiting).map((i) => Number(i.appid) || 0);
	return [...new Set([working(o), ...ids])].filter((id) => id > 0);
}

/** Apps Steam lists as completed. */
export function completed(items: any[] | undefined): number[] {
	const list = flat(items);
	return [...new Set(list.map((i) => Number(i.appid) || 0))].filter((id) => id > 0 && list.every((i) => Number(i.appid) !== id || i.completed));
}

/** All apps in `wanted` were seen completed, nothing else waits and downloads are not paused. */
export function done(o: any, items: any[] | undefined, wanted: Iterable<number>, seen: Iterable<number> = completed(items)): boolean {
	const want = [...wanted];
	if (!want.length || !items || !o || o.paused || pending(o, items).length) return false;
	const ok = new Set(seen);
	return want.every((id) => ok.has(id));
}
