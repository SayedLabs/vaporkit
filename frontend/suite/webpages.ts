// Store and community pages on Millennium 3.9.0.
//
// Millennium runs a plugin's page part in a script world of its own on each web page. 3.9.0 looks at a world's
// address before it answers a message, and such a world has none, so nothing is ever answered there: Millennium's
// own loader waits for its first answer for ever, and the plugin's page part never starts. The page's main world,
// where Millennium runs too, is answered as it should be. So, for Vaporkit's own world only, its messages are
// handed to the main world, which makes the same Millennium call and hands the answer back. The page gets nothing
// it didn't have: its main world could always make those calls.
//
// This is done from the client side (nothing of Vaporkit runs in the page yet), with Millennium's own DevTools
// interface for plugins. Older versions name the world differently and need none of this: they are left alone.
import { ChromeDevToolsProtocol } from 'millennium';

const WORLD = /^millennium-webkit-.+-com\.sayedlabs\.suite$/;
const FFI = 'MILLENNIUM_PRIVATE_INTERNAL_FOREIGN_FUNCTION_INTERFACE_DO_NOT_USE';
const BINDING = '__private_millennium_ffi_do_not_use__';
const HOSTS = /^(store\.steampowered|steamcommunity)\.com$/;

/** In Vaporkit's world: messages wait until the main world is ready. True = this page needs the other half. */
const worldSide = (ch: string) => `(() => {
	if (window !== window.top || !${HOSTS}.test(location.hostname) || window.__vaporkitPage) return false;
	window.__vaporkitPage = 1;
	const own = window.${BINDING};
	let wait = [];
	let direct;
	const post = (m) => document.dispatchEvent(new CustomEvent('${ch}-call', { detail: m }));
	const send = (m) => (direct ? direct(m) : wait ? wait.push(m) : post(m));
	const flush = () => { const w = wait; wait = undefined; w?.forEach(send); };
	document.addEventListener('${ch}-ready', () => { direct = undefined; flush(); }, { once: true });
	// the other half never came: back to the world's own line, which may work after all
	setTimeout(() => { if (wait && typeof own === 'function') { direct = own; flush(); } }, 8000);
	document.addEventListener('${ch}-back', (e) => {
		const [id, success, returnJson] = JSON.parse(e.detail);
		const api = window.${FFI};
		if (api?.pendingRequests?.has(id) ?? true) api?.__handleResponse(id, { success, returnJson });
	});
	Object.defineProperty(window, '${BINDING}', { configurable: true, get: () => send, set: () => {} });
	// Millennium's loader may have asked its first question already
	if (window.${FFI}?.pendingRequests?.has(0)) send(JSON.stringify({ id: 0, call_id: 0, data: { pluginName: 'core', methodName: 'Core_GetSystemColors' } }));
	return true;
})()`;

/** In the page's main world: makes the call and hands the answer back. */
const mainSide = (ch: string) => `(() => {
	const back = (r) => document.dispatchEvent(new CustomEvent('${ch}-back', { detail: JSON.stringify(r) }));
	document.addEventListener('${ch}-call', async (e) => {
		const { id, call_id, data } = JSON.parse(e.detail);
		try {
			// Millennium may still be loading into the page
			for (let i = 0; !window.${FFI}?.call; i++) {
				if (i > 400) throw new Error('Millennium is not on this page');
				await new Promise((r) => setTimeout(r, i < 200 ? 10 : 50));
			}
			back([call_id, true, (await window.${FFI}.call(id, data.pluginName, data.methodName, data.argumentList, new Error(), true)) ?? null]);
		} catch (x) {
			back([call_id, false, String(x?.message ?? x).replace(/^Millennium Error: /, '')]);
		}
	});
	document.dispatchEvent(new CustomEvent('${ch}-ready'));
})()`;

const cdp = (method: string, params: object = {}, session?: string): Promise<any> => ChromeDevToolsProtocol.send(method as any, params as any, session);

async function join(context: { id: number; uniqueId?: string }, session: string) {
	const ch = `vk${Math.random().toString(36).slice(2)}`;
	const where = context.uniqueId ? { uniqueContextId: context.uniqueId } : { contextId: context.id };
	const r = await cdp('Runtime.evaluate', { ...where, expression: worldSide(ch), returnByValue: true }, session);
	// (without a context: the main world of the page's top frame)
	if (r?.result?.value === true) await cdp('Runtime.evaluate', { expression: mainSide(ch) }, session);
}

let on = false;
/** joins under way, by session */
const joins = new Map<string, Promise<unknown>[]>();

/** Pages that were open before the plugin started: look at each once. */
const mine = new Set<string>();
async function openPages() {
	const all: any[] = (await cdp('Target.getTargets'))?.targetInfos ?? [];
	for (const t of all) {
		let host = '';
		try {
			host = new URL(t.url).hostname;
		} catch {}
		if (!HOSTS.test(host)) continue;
		let session: string | undefined;
		try {
			session = (await cdp('Target.attachToTarget', { targetId: t.targetId, flatten: true }))?.sessionId;
			if (!session) continue;
			mine.add(session);
			// tells about every world that is there: heard below
			await cdp('Runtime.enable', {}, session);
			// (let go as soon as they are joined: Millennium hears a page twice while two sessions are on it)
			await new Promise((r) => setTimeout(r, 60));
			await Promise.race([Promise.all(joins.get(session) ?? []), new Promise((r) => setTimeout(r, 10000))]);
		} catch {
		} finally {
			joins.delete(session ?? '');
			if (session) cdp('Target.detachFromTarget', { sessionId: session }).catch(() => {});
		}
	}
}

export function startWebPages() {
	if (on || typeof ChromeDevToolsProtocol?.on !== 'function') return;
	on = true;
	ChromeDevToolsProtocol.on('Runtime.executionContextCreated' as any, (p: any) => {
		const c = p?.context;
		if (!c || !p.sessionId || !WORLD.test(String(c.name))) return;
		// a page that is left meanwhile takes its worlds along
		const done = join(c, p.sessionId).catch(() => {});
		if (mine.has(p.sessionId)) joins.set(p.sessionId, [...(joins.get(p.sessionId) ?? []), done]);
	});
	openPages().catch(() => {});
}
