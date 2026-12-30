/**
 * The rows of a "load more" answer from Steam's purchase history. An answer without rows is the end of the list
 * (as Steam ends it). An answer that isn't an object, or one Steam marks as failed, means the list is cut short:
 * that throws, so a half list is never saved over a whole one.
 */
export function moreRows(json: any): string {
	if (!json || typeof json !== 'object' || json.success === false || json.success === 0 || json.error) throw new Error('Steam stopped answering part-way');
	return typeof json.html === 'string' ? json.html : '';
}
