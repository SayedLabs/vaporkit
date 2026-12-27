// Says in Steam itself when something is wrong with Vaporkit's features, and watches which feature is being used
// (see guard.ts). The settings window shows the same with more words.
import { FeatKey } from './registry';
import { guardUse } from './guard';
import { notice } from './notice';
import { mainWindowDoc, onPulse, onWebPage } from './pulse';
import { pausedFeats } from './state';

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
		told = true;
		const [p] = pausedFeats();
		if (!p) return;
		notice(doc, p.why === 'start' ? "Steam stopped twice while starting, so Vaporkit's features are paused." : `Steam stopped right after ${p.f.name} was used, so it is paused.`, {
			id: 'sls-paused',
			ms: 60000,
			action: { label: 'Show me', run: open },
		});
	});
}
