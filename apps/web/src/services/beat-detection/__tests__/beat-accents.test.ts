import { describe, expect, test } from "bun:test";
import { computeBeatAccents } from "@/services/beat-detection/detect";

/** Envelope with a burst of this height at each frame in `peaks`. */
function envelopeWithPeaks({
	length,
	peaks,
	height = 1,
}: {
	length: number;
	peaks: Array<{ frame: number; height?: number }>;
	height?: number;
}): Float32Array {
	const envelope = new Float32Array(length);
	for (const peak of peaks) {
		envelope[peak.frame] = peak.height ?? height;
	}
	return envelope;
}

describe("computeBeatAccents", () => {
	test("an ordinary beat scores 1 when every beat is equally strong", () => {
		const envelope = envelopeWithPeaks({
			length: 100,
			peaks: [{ frame: 10 }, { frame: 20 }, { frame: 30 }, { frame: 40 }, { frame: 50 }],
		});
		const accents = computeBeatAccents({
			envelope,
			frames: [10, 20, 30, 40, 50],
		});
		expect(accents).toEqual([1, 1, 1, 1, 1]);
	});

	test("a harder beat scores higher, and the rest are relative to the median", () => {
		const envelope = envelopeWithPeaks({
			length: 100,
			peaks: [
				{ frame: 10 },
				{ frame: 20 },
				{ frame: 30, height: 3 },
				{ frame: 40 },
				{ frame: 50 },
			],
		});
		const accents = computeBeatAccents({ envelope, frames: [10, 20, 30, 40, 50] });
		expect(accents[2]).toBe(3);
		expect(accents[0]).toBe(1);
	});

	test("finds the attack when the tracked beat sits a frame or two off the onset", () => {
		const envelope = envelopeWithPeaks({
			length: 100,
			peaks: [{ frame: 12, height: 4 }, { frame: 22 }, { frame: 32 }],
		});
		// The tracker reports 10 for the first beat, 2 frames before its attack.
		const accents = computeBeatAccents({ envelope, frames: [10, 22, 32] });
		expect(accents[0]).toBe(4);
	});

	test("an all-silent envelope gives every beat 1 instead of dividing by zero", () => {
		const envelope = new Float32Array(50);
		const accents = computeBeatAccents({ envelope, frames: [5, 15, 25] });
		expect(accents).toEqual([1, 1, 1]);
	});

	test("a beat at the very start or end of the envelope does not read out of bounds", () => {
		const envelope = envelopeWithPeaks({
			length: 10,
			peaks: [{ frame: 0 }, { frame: 9 }],
		});
		const accents = computeBeatAccents({ envelope, frames: [0, 9] });
		expect(accents).toHaveLength(2);
		expect(accents.every((value) => Number.isFinite(value))).toBe(true);
	});

	test("returns one accent per beat, in the same order", () => {
		const envelope = envelopeWithPeaks({
			length: 200,
			peaks: [
				{ frame: 10, height: 2 },
				{ frame: 40 },
				{ frame: 70, height: 5 },
				{ frame: 100 },
			],
		});
		const frames = [10, 40, 70, 100];
		const accents = computeBeatAccents({ envelope, frames });
		expect(accents).toHaveLength(frames.length);
		expect(accents[2]).toBeGreaterThan(accents[3]);
	});
});
