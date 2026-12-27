// How much each feature costs, measured once in real Steam by starting it with only that feature on and with every
// feature off. Fixed words on purpose: measuring while you play would cost more than the features do.
//
// December 2026, script memory of Steam's main page (about 80 MB by itself; it differs by 0.45 MB from start to start):
// one feature adds less than that, only Library Load More (0.9 MB) stands out and Profile Presets was unclear (0.4 and
// 1.4 MB); all of them together add 2.6 MB. Opening a game page: Library Load More about 0.13 s, all together 0.35 s.
import { FeatKey } from './registry';

const SMALL = 'Light · less than 1 MB of memory';
const DATA: Partial<Record<FeatKey, string>> = {
	loadmore: 'Light · about 1 MB, game pages open a little slower',
	presets: 'Light · about 1 MB of memory',
};

export const WEIGHT_TIP = 'Measured in Steam while the feature is on. All features together add about 3 MB of memory. A window it opens takes a little more until you close it.';
export const weightText = (k: FeatKey): string => DATA[k] ?? SMALL;
