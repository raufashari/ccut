import { describe, expect, test } from "bun:test";
import { buildBeatArrangement, type BeatPoint } from "@/timeline/arrangement";
import {
	addMediaTime,
	mediaTime,
	subMediaTime,
	TICKS_PER_SECOND,
} from "@/wasm";

const at = (seconds: number) => mediaTime({ ticks: Math.round(seconds * TICKS_PER_SECOND) });
const secs = (time: number) => Number((time / TICKS_PER_SECOND).toFixed(3));

/** A steady grid of 0.5 s beats (120 BPM). */
function grid({ count, stepSeconds = 0.5 }: { count: number; stepSeconds?: number }): BeatPoint[] {
	return Array.from({ length: count }, (_, index) => ({
		time: at(index * stepSeconds),
		accent: 1,
	}));
}

const clips = ({ count, secondsEach }: { count: number; secondsEach: number }) =>
	Array.from({ length: count }, (_, index) => ({
		id: `clip-${index + 1}`,
		sourceDuration: at(secondsEach),
	}));

describe("buildBeatArrangement: one clip, one piece", () => {
	test("every clip appears exactly once before any is reused", () => {
		const sources = clips({ count: 30, secondsEach: 60 });
		const { pieces } = buildBeatArrangement({
			sources,
			beats: grid({ count: 361 }),
			beatsPerClip: 5,
		});
		// The first 30 pieces walk the clips in order.
		expect(pieces.slice(0, 30).map((piece) => piece.sourceId)).toEqual(
			sources.map((source) => source.id),
		);
	});

	test("30 one-minute clips no longer collapse into the first few", () => {
		const { pieces } = buildBeatArrangement({
			sources: clips({ count: 30, secondsEach: 60 }),
			beats: grid({ count: 361 }),
			beatsPerClip: 5,
		});
		const distinct = new Set(pieces.map((piece) => piece.sourceId));
		expect(distinct.size).toBe(30);
	});

	test("pieces are as long as the beat count asks for", () => {
		const { pieces } = buildBeatArrangement({
			sources: clips({ count: 4, secondsEach: 60 }),
			beats: grid({ count: 41 }),
			beatsPerClip: 5,
		});
		// 5 beats of 0.5 s = 2.5 s.
		for (const piece of pieces.slice(0, 3)) {
			expect(secs(piece.duration)).toBe(2.5);
		}
	});

	test("more beats per clip gives longer pieces, fewer gives shorter", () => {
		const long = buildBeatArrangement({
			sources: clips({ count: 4, secondsEach: 60 }),
			beats: grid({ count: 81 }),
			beatsPerClip: 10,
		});
		const short = buildBeatArrangement({
			sources: clips({ count: 4, secondsEach: 60 }),
			beats: grid({ count: 81 }),
			beatsPerClip: 2,
		});
		expect(secs(long.pieces[0].duration)).toBe(5);
		expect(secs(short.pieces[0].duration)).toBe(1);
	});

	test("the first piece starts on the first beat", () => {
		const { pieces } = buildBeatArrangement({
			sources: clips({ count: 3, secondsEach: 60 }),
			beats: [
				{ time: at(1.5), accent: 1 },
				...grid({ count: 40 }).map((beat) => ({
					time: addMediaTime({ a: beat.time, b: at(1.5) }),
					accent: 1,
				})),
			],
			beatsPerClip: 4,
		});
		expect(secs(pieces[0].startTime)).toBe(1.5);
	});

	test("pieces tile the timeline with no gaps and no overlaps", () => {
		const { pieces } = buildBeatArrangement({
			sources: clips({ count: 6, secondsEach: 60 }),
			beats: grid({ count: 61 }),
			beatsPerClip: 4,
		});
		for (let index = 1; index < pieces.length; index++) {
			const previous = pieces[index - 1];
			expect(pieces[index].startTime).toBe(
				addMediaTime({ a: previous.startTime, b: previous.duration }),
			);
		}
	});

	test("a clip shorter than its slot ends early and the next clip follows", () => {
		const { pieces } = buildBeatArrangement({
			sources: [
				{ id: "tiny", sourceDuration: at(1) },
				{ id: "normal", sourceDuration: at(60) },
			],
			beats: grid({ count: 41 }),
			beatsPerClip: 5,
		});
		// "tiny" can only give 1 s of its 2.5 s slot.
		expect(pieces[0].sourceId).toBe("tiny");
		expect(secs(pieces[0].duration)).toBe(1);
		expect(pieces[1].sourceId).toBe("normal");
		expect(secs(pieces[1].startTime)).toBe(1);
	});

	test("a second pass through the clips shows new footage from each", () => {
		const { pieces } = buildBeatArrangement({
			sources: clips({ count: 2, secondsEach: 60 }),
			beats: grid({ count: 41 }),
			beatsPerClip: 2,
		});
		// clip-1, clip-2, clip-1, clip-2 ... and the second clip-1 continues
		// inside the source instead of replaying its first second.
		expect(pieces[0].sourceId).toBe("clip-1");
		expect(pieces[1].sourceId).toBe("clip-2");
		expect(pieces[2].sourceId).toBe("clip-1");
		expect(secs(pieces[2].trimStart)).toBe(1);
	});

	test("a trimStart already on a clip is respected, not ignored", () => {
		const { pieces } = buildBeatArrangement({
			sources: [{ id: "a", sourceDuration: at(60), trimStart: at(10) }],
			beats: grid({ count: 21 }),
			beatsPerClip: 2,
		});
		expect(secs(pieces[0].trimStart)).toBe(10);
	});

	test("nothing is arranged without enough beats or without clips", () => {
		expect(
			buildBeatArrangement({ sources: clips({ count: 2, secondsEach: 60 }), beats: [], beatsPerClip: 4 }).pieces,
		).toEqual([]);
		expect(
			buildBeatArrangement({ sources: [], beats: grid({ count: 40 }), beatsPerClip: 4 }).pieces,
		).toEqual([]);
		// 4 beats per clip needs at least 5 beats (one full slot plus a cut).
		expect(
			buildBeatArrangement({
				sources: clips({ count: 2, secondsEach: 60 }),
				beats: grid({ count: 4 }),
				beatsPerClip: 4,
			}).pieces,
		).toEqual([]);
	});

	test("clips whose footage all runs out stop the arrangement instead of looping silence", () => {
		const { pieces } = buildBeatArrangement({
			sources: [{ id: "a", sourceDuration: at(1) }],
			beats: grid({ count: 81 }),
			beatsPerClip: 2,
		});
		// One second of footage, 0.5 s slots: at most two pieces, then it stops.
		expect(pieces.length).toBeLessThanOrEqual(2);
		const total = pieces.reduce((sum, piece) => sum + piece.duration, 0);
		expect(total).toBeLessThanOrEqual(at(1));
	});

	test("totalDuration equals the end of the last piece", () => {
		const { pieces, totalDuration } = buildBeatArrangement({
			sources: clips({ count: 5, secondsEach: 60 }),
			beats: grid({ count: 41 }),
			beatsPerClip: 3,
		});
		const last = pieces[pieces.length - 1];
		expect(totalDuration).toBe(addMediaTime({ a: last.startTime, b: last.duration }));
		expect(subMediaTime({ a: totalDuration, b: last.startTime })).toBe(last.duration);
	});
});
