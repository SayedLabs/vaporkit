// "Restart Steam", used by the settings window and the Steam menu.
import { guardClear } from './guard';
import { flushAll } from './state';

const W = window as any;

/** The name of a game that is running now (Steam closes it when it restarts), or undefined. */
export function runningGame(): string | undefined {
	try {
		const r = W.SteamUIStore?.RunningApps;
		const a = Array.isArray(r) ? r[0] : undefined;
		return a ? String(a.display_name || 'A game') : undefined;
	} catch {
		return undefined;
	}
}

let busy = false;
/** Saves what is waiting to be saved, then restarts Steam. */
export async function restartSteam(): Promise<void> {
	if (busy) return;
	busy = true;
	setTimeout(() => (busy = false), 15000);
	await Promise.race([flushAll().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
	guardClear();
	try {
		W.SteamClient?.User?.StartRestart?.(false);
	} catch (e) {
		console.error('[Vaporkit] restart failed', e);
	}
}

/** How long a first press waits for the second one. */
export const ARM_MS = 4000;

export function isRunning(appid: number): boolean {
	try {
		return !!W.SteamUIStore?.RunningApps?.some?.((a: any) => Number(a?.appid) === appid);
	} catch {
		return false;
	}
}
