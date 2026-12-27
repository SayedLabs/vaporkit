// How much each feature costs, measured once in Steam (Task Manager's memory of Steam's processes and the time its
// scripts take), with the feature on and off. Fixed numbers on purpose: measuring while you play would cost more
// than most features do.
import { FeatKey } from './registry';

export type Level = 'Light' | 'Medium' | 'Heavy';
export interface Weight {
	level: Level;
	/** memory it adds to Steam while it is on, in MB (0 = less than 1) */
	mb: number;
}

const DATA: Partial<Record<FeatKey, Weight>> = {};

export const WEIGHT_TIP = 'Measured in Steam with this feature on and off. It differs a little from PC to PC.';
export const weightOf = (k: FeatKey): Weight | undefined => DATA[k];
/** "Light · about 2 MB of memory" */
export const weightText = (w: Weight) => (w.mb < 1 ? `${w.level} · less than 1 MB of memory` : `${w.level} · about ${w.mb} MB of memory`);
