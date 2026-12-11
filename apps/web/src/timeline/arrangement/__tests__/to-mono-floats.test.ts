import { describe, expect, test } from "bun:test";
import { toMonoFloats } from "@/timeline/arrangement/arrange-to-music";
import { detectBeats } from "@/services/beat-detection/detect";

/** Interleaved stereo Int16 from two mono float arrays. */
function interleave({
	left,
	right,
}: {
	left: Float32Array;
	right: Float32Array;
}): Int16Array {
	const out = new Int16Array(left.length * 2);
	const toInt16 = (value: number) =>
		Math.round(Math.max(-1, Math.min(1, value)) * 32767);
	for (let i = 0; i < left.length; i++) {
		out[i * 2] = toInt16(left[i]);
		out[i * 2 + 1] = toInt16(right[i]);
	}
	return out;
}

/** A 120 BPM click track: a short burst every 0.5 s. */
function clickTrack({
	seconds,
	sampleRate,
	bpm = 120,
}: {
	seconds: number;
	sampleRate: number;
	bpm?: number;
}): Float32Array {
	const samples = new Float32Array(Math.round(seconds * sampleRate));
	const period = Math.round((60 / bpm) * sampleRate);
	const burst = Math.round(0.02 * sampleRate);
	for (let start = 0; start < samples.length; start += period) {
		for (let k = 0; k < burst && start + k < samples.length; k++) {
			samples[start + k] = Math.sin((2 * Math.PI * 90 * k) / sampleRate);
		}
	}
	return samples;
}

describe("toMonoFloats", () => {
	test("averages the two channels instead of alternating between them", () => {
		const left = new Float32Array([0.5, 0.5, 0.5, 0.5]);
		const right = new Float32Array([0.1, 0.1, 0.1, 0.1]);
		const mono = toMonoFloats({
			samples: interleave({ left, right }),
			frames: 4,
		});
		// Every frame is the average; no frame drops to the right channel alone.
		for (const value of mono) {
			expect(value).toBeCloseTo(0.3, 2);
		}
		expect(mono).toHaveLength(4);
	});

	test("a mono buffer is read as mono, not as half-length stereo", () => {
		const monoSource = new Float32Array([0.2, 0.4, 0.6]);
		const mono = toMonoFloats({
			samples: interleave({ left: monoSource, right: monoSource }).subarray(0, 3),
			frames: 3,
		});
		expect(mono).toHaveLength(3);
		for (const value of mono) {
			expect(Number.isFinite(value)).toBe(true);
		}
	});

	test("a silent buffer stays silent", () => {
		const mono = toMonoFloats({ samples: new Int16Array(200), frames: 100 });
		expect(mono.every((value) => value === 0)).toBe(true);
	});
});

describe("beat detection on separated stereo audio", () => {
	test("finds the beat of a click track through the interleaved buffer", () => {
		const sampleRate = 44100;
		const left = clickTrack({ seconds: 20, sampleRate });
		const right = clickTrack({ seconds: 20, sampleRate });
		const mono = toMonoFloats({
			samples: interleave({ left, right }),
			frames: left.length,
		});

		const result = detectBeats({ samples: mono, sampleRate });
		if (!result.ok) throw new Error(`expected a beat, got ${result.reason}`);
		expect(result.bpm).toBeGreaterThan(110);
		expect(result.bpm).toBeLessThan(130);
	});

	test("the raw interleaved buffer would have fed two channels as one", () => {
		// Guards the bug this function exists for: reading the interleaved buffer
		// straight through doubles the apparent sample count and alternates
		// channels, so the detector sees a different, broken signal.
		const left = new Float32Array([0.9, 0.9]);
		const right = new Float32Array([0, 0]);
		const interleaved = interleave({ left, right });
		expect(interleaved).toHaveLength(4);
		const mono = toMonoFloats({ samples: interleaved, frames: 2 });
		expect(mono).toHaveLength(2);
		// Straight-through reading would have produced 0.9, 0, 0.9, 0.
		expect(mono[0]).toBeCloseTo(0.45, 2);
		expect(mono[1]).toBeCloseTo(0.45, 2);
	});
});
