import { describe, expect, test } from "bun:test";
import { buildGridBeats } from "@/timeline/arrangement/arrange-to-music";
import { mediaTime, TICKS_PER_SECOND } from "@/wasm";

const at = (seconds: number) => mediaTime({ ticks: Math.round(seconds * TICKS_PER_SECOND) });
const secs = (ticks: number) => Number((ticks / TICKS_PER_SECOND).toFixed(3));

describe("buildGridBeats: grid rata untuk musik tanpa drum", () => {
	test("gives one beat every 60/bpm seconds across the music", () => {
		const beats = buildGridBeats({ durationTicks: at(10), bpm: 120 });
		// 120 BPM = one every 0.5 s, 10 s of music -> 20 beats (0 .. 9.5).
		expect(beats).toHaveLength(20);
		expect(secs(beats[0].time)).toBe(0);
		expect(secs(beats[1].time)).toBe(0.5);
		expect(secs(beats[19].time)).toBe(9.5);
	});

	test("every beat has an equal accent, so no beat is favoured", () => {
		const beats = buildGridBeats({ durationTicks: at(10), bpm: 120 });
		expect(beats.every((beat) => beat.accent === 1)).toBe(true);
	});

	test("stops before the music ends, never past it", () => {
		const beats = buildGridBeats({ durationTicks: at(3), bpm: 120 });
		for (const beat of beats) {
			expect(beat.time).toBeLessThan(at(3));
		}
	});

	test("a slower tempo gives fewer, further apart beats", () => {
		const slow = buildGridBeats({ durationTicks: at(10), bpm: 60 });
		const fast = buildGridBeats({ durationTicks: at(10), bpm: 120 });
		expect(slow.length).toBeLessThan(fast.length);
		expect(secs(slow[1].time)).toBe(1);
	});

	test("no music or an absurd tempo yields nothing instead of looping", () => {
		expect(buildGridBeats({ durationTicks: at(0) })).toEqual([]);
		expect(buildGridBeats({ durationTicks: at(10), bpm: 0 })).toEqual([]);
		expect(buildGridBeats({ durationTicks: at(10), bpm: Number.NaN })).toEqual([]);
	});

	test("defaults to a musical middle tempo when none is given", () => {
		const beats = buildGridBeats({ durationTicks: at(60) });
		const gap = secs(beats[1].time);
		// The default is 110 BPM, so 0.545 s between beats.
		expect(gap).toBeCloseTo(60 / 110, 2);
	});
});
