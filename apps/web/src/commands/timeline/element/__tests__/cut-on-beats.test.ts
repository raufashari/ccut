import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { EditorCore } from "@/core";
import { buildBeatCutCommand } from "@/commands/timeline/element/cut-on-beats";
import type { SceneTracks, TimelineElement, VideoElement } from "@/timeline";
import { addMediaTime, mediaTime, TICKS_PER_SECOND, ZERO_MEDIA_TIME } from "@/wasm";

const seconds = (value: number) => mediaTime({ ticks: Math.round(value * TICKS_PER_SECOND) });

function video(overrides: Partial<VideoElement> = {}): VideoElement {
	return {
		id: "video-1",
		type: "video",
		name: "Video",
		mediaId: "media-1",
		startTime: ZERO_MEDIA_TIME,
		duration: seconds(4),
		trimStart: ZERO_MEDIA_TIME,
		trimEnd: ZERO_MEDIA_TIME,
		params: {},
		...overrides,
	};
}

function buildTracks({ elements }: { elements: VideoElement[] }): SceneTracks {
	return {
		main: { id: "main", name: "Main", type: "video", muted: false, hidden: false, elements },
		overlay: [],
		audio: [],
	};
}

const restores: Array<() => void> = [];
afterEach(() => {
	for (const restore of restores.splice(0)) restore();
});

/**
 * Stands in for the editor singleton. `updateTracks` really replaces the scene's
 * tracks, because each split in the batch re-reads them: a fake that only
 * recorded the calls would hide the id chaining this command depends on. The
 * tracks are read through a getter because undo replaces the whole object.
 */
function runCut({
	tracks,
	bpm,
	pick = (elements) => elements,
}: {
	tracks: SceneTracks;
	bpm: number;
	pick?: (elements: TimelineElement[]) => TimelineElement[];
}) {
	let current = tracks;
	const editor: EditorCore = Object.create(EditorCore.prototype);
	Object.assign(editor, {
		scenes: { getActiveScene: () => ({ tracks: current }) },
		timeline: {
			updateTracks: (next: SceneTracks) => {
				current = next;
			},
		},
	});
	const spy = spyOn(EditorCore, "getInstance").mockReturnValue(editor);
	restores.push(() => spy.mockRestore());

	const { command, cutCount } = buildBeatCutCommand({
		grid: { bpm, offsetSeconds: 0 },
		clips: pick(current.main.elements).map((element) => ({ trackId: "main", element })),
	});
	if (cutCount > 0) command.execute();
	return { cutCount, command, tracks: () => current };
}

describe("cutting a clip on a tempo grid", () => {
	test("cuts a 4 s clip into one piece per beat at 120 BPM", () => {
		const run = runCut({ tracks: buildTracks({ elements: [video()] }), bpm: 120 });
		// Beats at 0.5, 1, 1.5, 2, 2.5, 3, 3.5: seven cuts, eight pieces.
		expect(run.cutCount).toBe(7);
		const pieces = run.tracks().main.elements;
		expect(pieces).toHaveLength(8);
		expect(pieces.map((element) => element.startTime)).toEqual(
			[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map(seconds),
		);
	});

	test("every piece is one beat long and they tile the original without gaps", () => {
		const run = runCut({ tracks: buildTracks({ elements: [video()] }), bpm: 120 });
		const pieces = run.tracks().main.elements;
		for (const piece of pieces) {
			expect(piece.duration).toBe(seconds(0.5));
		}
		for (let index = 1; index < pieces.length; index++) {
			const previous = pieces[index - 1];
			expect(pieces[index].startTime).toBe(
				addMediaTime({ a: previous.startTime, b: previous.duration }),
			);
		}
		const last = pieces[pieces.length - 1];
		expect(addMediaTime({ a: last.startTime, b: last.duration })).toBe(seconds(4));
	});

	test("the source offsets advance with every piece, so no footage repeats", () => {
		const run = runCut({ tracks: buildTracks({ elements: [video()] }), bpm: 120 });
		expect(run.tracks().main.elements.map((element) => element.trimStart)).toEqual(
			[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map(seconds),
		);
	});

	test("a clip that was not picked is left alone, even on the same track", () => {
		const sibling = video({ id: "video-2", startTime: seconds(10), duration: seconds(2) });
		const run = runCut({
			tracks: buildTracks({ elements: [video(), sibling] }),
			bpm: 120,
			pick: (elements) => elements.filter((element) => element.id === "video-1"),
		});
		const elements = run.tracks().main.elements;
		expect(elements.filter((element) => element.id === "video-2")).toHaveLength(1);
		expect(elements.at(-1)?.id).toBe("video-2");
		expect(elements).toHaveLength(9);
	});

	test("a grid coarser than the clip cuts nothing and the command stays unused", () => {
		const run = runCut({
			tracks: buildTracks({ elements: [video({ duration: seconds(1) })] }),
			bpm: 60,
		});
		expect(run.cutCount).toBe(0);
		expect(run.tracks().main.elements).toHaveLength(1);
	});

	test("undo puts the original single clip back in one step", () => {
		const run = runCut({ tracks: buildTracks({ elements: [video()] }), bpm: 120 });
		expect(run.tracks().main.elements).toHaveLength(8);
		run.command.undo();
		const elements = run.tracks().main.elements;
		expect(elements).toHaveLength(1);
		expect(elements[0].id).toBe("video-1");
		expect(elements[0].duration).toBe(seconds(4));
	});
});
