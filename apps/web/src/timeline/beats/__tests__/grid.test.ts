import { describe, expect, test } from "bun:test";
import { getGridCutTimes, MAX_GRID_BPM, MIN_GRID_BPM } from "@/timeline/beats/grid";
import { mediaTime, mediaTimeToSeconds, TICKS_PER_SECOND, type MediaTime } from "@/wasm";

const at = (value: number) => mediaTime({ ticks: Math.round(value * TICKS_PER_SECOND) });

/** The cut times of one grid over `[start, end)`, in seconds. */
const cutSeconds = ({
	bpm,
	offset = 0,
	start,
	end,
}: {
	bpm: number;
	offset?: number;
	start: number;
	end: number;
}) =>
	getGridCutTimes({
		grid: { bpm, offsetSeconds: offset },
		startTime: at(start),
		endTime: at(end),
	}).map((time) => mediaTimeToSeconds({ time }));

describe("getGridCutTimes", () => {
	test("puts a cut every beat of a 120 BPM grid", () => {
		expect(cutSeconds({ bpm: 120, start: 0, end: 2 })).toEqual([0.5, 1, 1.5]);
	});

	test("excludes both edges: a split there would cut nothing", () => {
		// 0.5 is the clip's start and 2 its end, so neither gets a cut.
		expect(cutSeconds({ bpm: 120, start: 0.5, end: 2 })).toEqual([1, 1.5]);
	});

	test("only cuts inside the given clip, not before or after it", () => {
		expect(cutSeconds({ bpm: 120, start: 5.2, end: 6.1 })).toEqual([5.5, 6]);
	});

	test("an offset moves the whole grid", () => {
		expect(cutSeconds({ bpm: 120, offset: 0.25, start: 0, end: 1.3 })).toEqual([0.25, 0.75, 1.25]);
	});

	test("a faster tempo cuts more often", () => {
		expect(cutSeconds({ bpm: 240, start: 0, end: 1 })).toEqual([0.25, 0.5, 0.75]);
	});

	test("a clip shorter than one beat gets no cut", () => {
		expect(cutSeconds({ bpm: 60, start: 0, end: 0.9 })).toEqual([]);
	});

	test("an out-of-range or unusable tempo yields nothing rather than a dense grid", () => {
		const start = at(0);
		const end = at(10);
		for (const bpm of [
			0,
			-120,
			MIN_GRID_BPM - 1,
			MAX_GRID_BPM + 1,
			Number.NaN,
			Number.POSITIVE_INFINITY,
		]) {
			expect(getGridCutTimes({ grid: { bpm, offsetSeconds: 0 }, startTime: start, endTime: end })).toEqual([]);
		}
	});

	test("an empty or reversed range yields nothing", () => {
		expect(getGridCutTimes({ grid: { bpm: 120, offsetSeconds: 0 }, startTime: at(2), endTime: at(2) })).toEqual([]);
		expect(getGridCutTimes({ grid: { bpm: 120, offsetSeconds: 0 }, startTime: at(3), endTime: at(1) })).toEqual([]);
	});

	test("a beat landing exactly on the clip start does not cut there", () => {
		// The grid hits 1.0 and 2.0; the clip starts on the beat at 1.0.
		expect(cutSeconds({ bpm: 60, start: 1, end: 3 })).toEqual([2]);
	});

	test("returns whole ascending ticks", () => {
		const times: MediaTime[] = getGridCutTimes({
			grid: { bpm: 133, offsetSeconds: 0.137 },
			startTime: at(0),
			endTime: at(3),
		});
		expect(times.length).toBeGreaterThan(3);
		expect(times.every((time) => Number.isSafeInteger(time))).toBe(true);
		expect([...times].sort((a, b) => a - b)).toEqual(times);
		expect(new Set(times).size).toBe(times.length);
	});
});
