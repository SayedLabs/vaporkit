// Which achievements the overlay lists, and in what order. Pure: no Steam, no DOM.
import type { Ach } from '../../ach/shared/data';
import type { AchSort } from './settings';

export type Show = 'todo' | 'done';

export function achRows(list: readonly Ach[], show: Show, sort: AchSort): Ach[] {
	const rows = list.filter((a) => a.done === (show === 'done'));
	if (show === 'done') return rows.sort((a, b) => b.at - a.at); // newest unlock first
	if (sort === 'easy') return rows.sort((a, b) => b.global - a.global);
	if (sort === 'rare') return rows.sort((a, b) => a.global - b.global);
	return rows;
}

/** "37 of 100" for achievements that count something; '' for the others. */
export function progressText(a: Ach): string {
	return !a.done && a.max > 1 && a.cur > a.min ? `${Math.floor(a.cur).toLocaleString('en-US')} of ${Math.floor(a.max).toLocaleString('en-US')}` : '';
}
