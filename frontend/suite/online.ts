// Is there a network at all? Only a clear "no" from Windows counts: "yes" can still mean a site doesn't answer.
//
// Every feature shares one Lua backend that does one thing at a time. A web request without a connection can hold it
// until its time limit (up to 20 s), and notes, backlog and the rest wait behind it. So nothing is asked while offline.

export const OFFLINE = 'No internet connection.';

export const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

/** Runs `fn` a moment after the connection comes back. Returns what stops it. */
export function onBackOnline(fn: () => void): () => void {
	let timer: any;
	const back = () => {
		clearTimeout(timer);
		timer = setTimeout(() => !isOffline() && fn(), 4000); // the network says yes a little before sites answer
	};
	window.addEventListener('online', back);
	return () => {
		clearTimeout(timer);
		window.removeEventListener('online', back);
	};
}
