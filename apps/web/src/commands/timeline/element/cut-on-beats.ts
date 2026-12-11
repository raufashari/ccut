import { BatchCommand } from "@/commands/batch-command";
import { SplitElementsCommand } from "@/commands/timeline/element/split-elements";
import type { BeatGrid } from "@/timeline/beats/grid";
import { getGridCutTimes } from "@/timeline/beats/grid";
import type { TimelineElement } from "@/timeline";
import { addMediaTime, type MediaTime } from "@/wasm";

/**
 * Cuts each clip on a manual tempo grid, in one undo step.
 *
 * Splitting a clip is destructive to identity: the left half keeps the original
 * id, the right half gets a new one. Splitting the same clip again therefore
 * only finds it under its original id while the next cut is still inside the
 * left half. Taking the times largest-first guarantees exactly that, so every
 * split keeps aiming at the original id and nothing but the picked clips is cut.
 */
export function buildBeatCutCommand({
	grid,
	clips,
}: {
	grid: BeatGrid;
	clips: Array<{ trackId: string; element: TimelineElement }>;
}): { command: BatchCommand; cutCount: number } {
	const byTime = new Map<MediaTime, Array<{ trackId: string; elementId: string }>>();
	for (const { trackId, element } of clips) {
		const times = getGridCutTimes({
			grid,
			startTime: element.startTime,
			endTime: addMediaTime({ a: element.startTime, b: element.duration }),
		});
		for (const time of times) {
			byTime.set(time, [...(byTime.get(time) ?? []), { trackId, elementId: element.id }]);
		}
	}

	let cutCount = 0;
	const commands = [...byTime.entries()]
		.sort(([a], [b]) => b - a)
		.map(([splitTime, elements]) => {
			cutCount += elements.length;
			return new SplitElementsCommand({ elements, splitTime });
		});

	return { command: new BatchCommand(commands), cutCount };
}
