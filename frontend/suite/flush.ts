// What still waits to be written when Steam is restarted from here. Each part that saves with a delay adds itself.
const waiting = new Set<() => unknown>();
export const beforeRestart = (save: () => unknown) => void waiting.add(save);
/** Writes all of it now; one that fails never holds up the others. */
export const flushWaiting = () => Promise.all([...waiting].map(async (f) => f()).map((p) => p.catch(() => {})));
