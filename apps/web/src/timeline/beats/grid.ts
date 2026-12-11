import { roundMediaTime, TICKS_PER_SECOND, type MediaTime } from "@/wasm";

/**
 * A manual tempo grid: a beat every `60 / bpm` seconds, the first at
 * `offsetSeconds`. It exists for songs whose beats do not start at 0, and for
 * songs the detector gets wrong.
 */
export interface BeatGrid {
	bpm: number;
	offsetSeconds: number;
}

/** Outside this a "tempo" is a typo, not a tempo. */
export const MIN_GRID_BPM = 20;
export const MAX_GRID_BPM = 400;

/**
 * The beat positions strictly inside `[startTime, endTime)`, in timeline ticks,
 * ascending. Both edges are excluded: a split exactly at an edge cuts nothing
 * (see `SplitElementsCommand`).
 *
 * Anchored to timeline time, not to any clip's source: the music playing on the
 * timeline is what the cuts line up with.
 */
export function getGridCutTimes({
	grid,
	startTime,
	endTime,
}: {
	grid: BeatGrid;
	startTime: MediaTime;
	endTime: MediaTime;
}): MediaTime[] {
	if (!Number.isFinite(grid.bpm) || grid.bpm < MIN_GRID_BPM || grid.bpm > MAX_GRID_BPM) {
		return [];
	}
	if (!(endTime > startTime)) {
		return [];
	}

	const periodTicks = (60 / grid.bpm) * TICKS_PER_SECOND;
	if (!Number.isFinite(periodTicks) || periodTicks < 1) {
		return [];
	}
	const offsetTicks =
		(Number.isFinite(grid.offsetSeconds) ? grid.offsetSeconds : 0) * TICKS_PER_SECOND;

	// Index of the first beat at or after the start; the small epsilon keeps a
	// beat that lands exactly on the start from being skipped by float error.
	const firstIndex = Math.max(0, Math.ceil((startTime - offsetTicks) / periodTicks - 1e-9));
	const times: MediaTime[] = [];
	// 30 min at 400 BPM is 12000 beats; the cap only stops a runaway loop.
	for (let index = firstIndex; times.length < 20000; index++) {
		const time = roundMediaTime({ time: offsetTicks + index * periodTicks });
		if (time >= endTime) {
			break;
		}
		if (time > startTime) {
			times.push(time);
		}
	}
	return times;
}
