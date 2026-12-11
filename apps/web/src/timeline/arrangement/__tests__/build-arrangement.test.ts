import { describe, expect, test } from "bun:test";
import {
	buildBeatArrangement,
	type BeatPoint,
} from "@/timeline/arrangement";
import { addMediaTime, mediaTime, subMediaTime, TICKS_PER_SECOND } from "@/wasm";

const at = (seconds: number) => mediaTime({ ticks: Math.round(seconds * TICKS_PER_SECOND) });
const secs = (time: number) => Number((time / TICKS_PER_SECOND).toFixed(3));

/** A steady grid: beats every 0.5 s starting at 0, optional accents. */
function grid({
	count,
	stepSeconds = 0.5,
	startSeconds = 0,
	accents = {},
}: {
	count: number;
	stepSeconds?: number;
	startSeconds?: number;
	accents?: Record<number, number>;
}): BeatPoint[] {
	return Array.from({ length: count }, (_, index) => ({
		time: at(startSeconds + index * stepSeconds),
		accent: accents[index] ?? 1,
	}));
}

const oneSource = [{ id: "a", sourceDuration: at(60) }];

describe("buildBeatArrangement", () => {
	test("cuts land on beats and the pieces tile the music without gaps", () => {
		const { pieces, totalDuration } = buildBeatArrangement({
			sources: oneSource,
			beats: grid({ count: 20 }),
			targetSeconds: 2,
		});
		expect(pieces.length).toBeGreaterThan(3);
		for (let i = 1; i < pieces.length; i++) {
			const previous = pieces[i - 1];
			expect(pieces[i].startTime).toBe(
				addMediaTime({ a: previous.startTime, b: previous.duration }),
			);
		}
		expect(totalDuration).toBeGreaterThan(0);
	});

	test("the first piece starts on the first beat, not at zero", () => {
		const { pieces } = buildBeatArrangement({
			sources: oneSource,
			beats: grid({ count: 12, startSeconds: 1.25 }),
			targetSeconds: 2,
		});
		expect(secs(pieces[0].startTime)).toBe(1.25);
	});

	test("a target of about 2 s against 0.5 s beats gives pieces of 2 s", () => {
		const { pieces } = buildBeatArrangement({
			sources: oneSource,
			beats: grid({ count: 20 }),
			targetSeconds: 2,
			accentWindow: 0,
		});
		// Every piece is 4 beats of 0.5 s.
		for (const piece of pieces) {
			expect(secs(piece.duration)).toBe(2);
		}
	});

	test("picks the strongest beat nearby instead of the nearest one", () => {
		// 8 beats of 0.5 s; beat 6 (3.0 s) is a downbeat. Target 2 s from 0 wants
		// the beat at 2.0 s (index 4); index 5 (2.5 s) is inside a window of 1.
		const beats = grid({ count: 12, accents: { 5: 2.5 } });
		const { pieces } = buildBeatArrangement({
			sources: oneSource,
			beats,
			targetSeconds: 2,
			accentWindow: 1,
		});
		// The first cut goes to the accented beat at index 5 (2.5 s), not index 4.
		expect(secs(pieces[0].duration)).toBe(2.5);
	});

	test("with no accent window the nearest beat always wins", () => {
		const beats = grid({ count: 12, accents: { 5: 5 } });
		const { pieces } = buildBeatArrangement({
			sources: oneSource,
			beats,
			targetSeconds: 2,
			accentWindow: 0,
		});
		expect(secs(pieces[0].duration)).toBe(2);
	});

	test("lead cuts the piece a little before the beat", () => {
		const lead = Math.round(0.033 * TICKS_PER_SECOND);
		const { pieces } = buildBeatArrangement({
			sources: oneSource,
			beats: grid({ count: 12 }),
			targetSeconds: 2,
			accentWindow: 0,
			leadTicks: lead,
		});
		expect(pieces[0].duration).toBe(subMediaTime({ a: at(2), b: mediaTime({ ticks: lead }) }));
	});

	test("footage comes from the sources in order and continues inside each", () => {
		const { pieces } = buildBeatArrangement({
			sources: [
				{ id: "a", sourceDuration: at(60) },
				{ id: "b", sourceDuration: at(60) },
			],
			beats: grid({ count: 40 }),
			targetSeconds: 2,
			accentWindow: 0,
		});
		expect(pieces[0].sourceId).toBe("a");
		expect(secs(pieces[0].trimStart)).toBe(0);
		expect(secs(pieces[1].trimStart)).toBe(2);
	});

	test("moves to the next source when the current one runs out, and wraps around", () => {
		const { pieces } = buildBeatArrangement({
			sources: [
				{ id: "a", sourceDuration: at(3) },
				{ id: "b", sourceDuration: at(60) },
			],
			beats: grid({ count: 20 }),
			targetSeconds: 2,
			accentWindow: 0,
		});
		expect(pieces[0].sourceId).toBe("a");
		// The next 2 s piece does not fit in the 1 s left of "a".
		expect(pieces[1].sourceId).toBe("b");
		expect(secs(pieces[1].trimStart)).toBe(0);
	});

	test("a source too short for one piece still gets used from its start", () => {
		const { pieces } = buildBeatArrangement({
			sources: [{ id: "tiny", sourceDuration: at(0.5) }],
			beats: grid({ count: 10 }),
			targetSeconds: 2,
			accentWindow: 0,
		});
		expect(pieces.length).toBeGreaterThan(0);
		expect(secs(pieces[0].trimStart)).toBe(0);
	});

	test("nothing is arranged without beats or without sources", () => {
		const empty = buildBeatArrangement({ sources: oneSource, beats: [], targetSeconds: 2 });
		expect(empty.pieces).toEqual([]);
		const noSources = buildBeatArrangement({
			sources: [],
			beats: grid({ count: 10 }),
			targetSeconds: 2,
		});
		expect(noSources.pieces).toEqual([]);
		const oneBeat = buildBeatArrangement({
			sources: oneSource,
			beats: grid({ count: 1 }),
			targetSeconds: 2,
		});
		expect(oneBeat.pieces).toEqual([]);
	});

	test("a zero source length is skipped rather than looped forever", () => {
		const { pieces } = buildBeatArrangement({
			sources: [{ id: "zero", sourceDuration: at(0) }],
			beats: grid({ count: 10 }),
			targetSeconds: 2,
		});
		expect(pieces).toEqual([]);
	});
});
