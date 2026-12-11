import { describe, expect, test } from "bun:test";
import type { FrameRate } from "opencut-wasm";
import { computeGroupSlip } from "@/timeline/group-slip";
import type { GroupResizeMember } from "@/timeline/group-resize";
import { mediaTime, mediaTimeToSeconds, TICKS_PER_SECOND, type MediaTime } from "@/wasm";

const fps: FrameRate = { numerator: 30, denominator: 1 };

const at = (seconds: number) => mediaTime({ ticks: Math.round(seconds * TICKS_PER_SECOND) });
const secs = (time: MediaTime) =>
	Number(mediaTimeToSeconds({ time }).toFixed(3));

/** A clip showing 2 s of a 10 s source, starting 3 s into that source. */
function member(overrides: Partial<GroupResizeMember> = {}): GroupResizeMember {
	return {
		trackId: "track-1",
		elementId: "el-1",
		startTime: at(5),
		duration: at(2),
		trimStart: at(3),
		trimEnd: at(0),
		sourceDuration: at(10),
		leftNeighborBound: null,
		rightNeighborBound: null,
		...overrides,
	};
}

describe("computeGroupSlip", () => {
	test("moving right skips more head and leaves less tail", () => {
		const { deltaTime, updates } = computeGroupSlip({
			members: [member()],
			deltaTime: at(0.5),
			fps,
		});
		expect(secs(deltaTime)).toBe(0.5);
		const [update] = updates;
		expect(secs(update.patch.trimStart)).toBe(3.5);
		expect(secs(update.patch.trimEnd)).toBe(-0.5);
	});

	test("the clip does not move on the timeline and keeps its length", () => {
		const original = member();
		const { updates } = computeGroupSlip({
			members: [original],
			deltaTime: at(1),
			fps,
		});
		expect(updates[0].patch.startTime).toBe(original.startTime);
		expect(updates[0].patch.duration).toBe(original.duration);
	});

	test("moving left reveals earlier footage", () => {
		const { updates } = computeGroupSlip({
			members: [member()],
			deltaTime: at(-1),
			fps,
		});
		expect(secs(updates[0].patch.trimStart)).toBe(2);
		expect(secs(updates[0].patch.trimEnd)).toBe(1);
	});

	test("cannot slip left past the first frame of the source", () => {
		const { deltaTime, updates } = computeGroupSlip({
			members: [member({ trimStart: at(0.4) })],
			deltaTime: at(-5),
			fps,
		});
		expect(secs(deltaTime)).toBe(-0.4);
		expect(secs(updates[0].patch.trimStart)).toBe(0);
	});

	test("cannot slip right past the last frame of the source", () => {
		// 10 s source, 3 s head + 2 s shown + 0 tail = 5 s left to the end.
		const { deltaTime, updates } = computeGroupSlip({
			members: [member()],
			deltaTime: at(99),
			fps,
		});
		expect(secs(deltaTime)).toBe(5);
		expect(secs(updates[0].patch.trimStart)).toBe(8);
		expect(secs(updates[0].patch.trimEnd)).toBe(-5);
	});

	test("a clip with an unknown source length can only reveal its head", () => {
		const { deltaTime } = computeGroupSlip({
			members: [member({ sourceDuration: undefined })],
			deltaTime: at(3),
			fps,
		});
		expect(secs(deltaTime)).toBe(0);
	});

	test("a group slip clamps to the tightest member so both stay in bounds", () => {
		const loose = member();
		const tight = member({
			elementId: "el-2",
			trimStart: at(0.2),
		});
		const { deltaTime, updates } = computeGroupSlip({
			members: [loose, tight],
			deltaTime: at(-5),
			fps,
		});
		// The tight member has only 0.2 s of head, so that is the limit for both.
		expect(secs(deltaTime)).toBe(-0.2);
		expect(secs(updates[0].patch.trimStart)).toBe(2.8);
		expect(secs(updates[1].patch.trimStart)).toBe(0);
	});

	test("a zero or empty request changes nothing", () => {
		expect(computeGroupSlip({ members: [member()], deltaTime: at(0), fps }).updates).toEqual([]);
		expect(computeGroupSlip({ members: [], deltaTime: at(1), fps }).updates).toEqual([]);
	});

	test("the applied delta snaps to a whole frame", () => {
		const { deltaTime } = computeGroupSlip({
			members: [member()],
			deltaTime: mediaTime({ ticks: Math.round(0.017 * TICKS_PER_SECOND) }),
			fps,
		});
		// 30 fps means 1/30 s steps; 0.017 s is closer to 1 frame than 0.
		expect(secs(deltaTime)).toBeCloseTo(1 / 30, 3);
	});
});
