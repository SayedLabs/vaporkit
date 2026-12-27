// Says in Steam itself when something is wrong with Vaporkit's features, and watches which feature is being used
// (see guard.ts). The settings window shows the same with more words.
import { FeatKey } from './registry';
import { guardUse } from './guard';
import { notice } from './notice';
import { mainWindowDoc, onPulse, onWebPage } from './pulse';
import { blockerName, isOldUnknown, isReady, pausedFeats, waitingFeats } from './state';

/** Whose box was clicked. */
const OWNER: [string, FeatKey][] = [
	['#slb-ctl,#slb-menu', 'backlog'],
	['#sqn-panel,#sqn-pill,#sqn-pop', 'notes'],
	['#sph-lib-card,#sph-lib-card-pick', 'ratings'],
	['#pti-card,#pti-win', 'play'],
	['#sach-card,#sach-all', 'ach'],
	['#sfc-card', 'facts'],
	['#sga-hero-btn,#sga-back', 'grids'],
	['#sld-stat', 'disk'],
	['#slp-stat', 'players'],
	['.sl-lm', 'loadmore'],
	['#gift-history-library-badge', 'gift'],
];

const hooked = new WeakSet<Document>();

/** Which waiting features were already told about: once is enough, the window keeps showing it. */
const TOLD = 'sayedlabs.vaporkit.told';
function newlyWaiting() {
	const list = waitingFeats();
	const id = list.map((f) => f.key).join();
	try {
		if (localStorage.getItem(TOLD) === id || (!id && !localStorage.getItem(TOLD))) return [];
		localStorage.setItem(TOLD, id);
	} catch {}
	return list;
}

export function startProblems(open: () => void) {
	let told = false;
	onPulse(() => {
		const doc = mainWindowDoc();
		if (!doc?.body) return;
		if (!hooked.has(doc)) {
			hooked.add(doc);
			doc.addEventListener(
				'click',
				(e) => {
					const t = e.target as Element | null;
					const own = t?.closest && OWNER.find(([sel]) => t.closest(sel));
					if (own) guardUse(own[1]);
				},
				true,
			);
		}
		if (told || doc.visibilityState !== 'visible' || onWebPage() || doc.getElementById('sls-back')) return;
		const [p] = pausedFeats();
		if (!p && (!isReady() || isOldUnknown())) return; // asked again on the next beat
		told = true;
		if (!p) {
			const [w, ...rest] = newlyWaiting();
			if (w)
				notice(doc, rest.length ? 'Other plugins that do the same as some Vaporkit features are on, so those features wait.' : `Another plugin (${blockerName(w)}) is on and does the same as Vaporkit's ${w.name}, so Vaporkit's waits.`, {
					id: 'sls-waits',
					ms: 30000,
					action: { label: 'Show me', run: open },
				});
			return;
		}
		notice(doc, p.why === 'start' ? "Steam stopped twice while starting, so Vaporkit's features are paused." : `Steam stopped right after ${p.f.name} was used, so it is paused.`, {
			id: 'sls-paused',
			ms: 60000,
			action: { label: 'Show me', run: open },
		});
	});
}
