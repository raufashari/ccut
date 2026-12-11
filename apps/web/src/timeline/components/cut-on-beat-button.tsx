"use client";

import { useCallback, useState } from "react";
import { ScissorIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { buildBeatCutCommand } from "@/commands/timeline/element/cut-on-beats";
import { useEditor } from "@/editor/use-editor";
import { useElementSelection } from "@/timeline/hooks/element/use-element-selection";
import { MAX_GRID_BPM, MIN_GRID_BPM } from "@/timeline/beats/grid";
import { ToolbarButton } from "./toolbar-button";

const DEFAULT_BPM = 120;

/** The clips that a beat cut can split: video and audio, not titles or graphics. */
const isCuttable = (type: string) => type === "video" || type === "audio";

/**
 * Cut on beat: splits the selected clips at a manual tempo grid, one beat apart.
 * The BPM is typed in, so it works on any song without waiting for a detection
 * run, and the offset moves the whole grid for a song that does not start on 1.
 */
export function CutOnBeatButton() {
	const editor = useEditor();
	const { selectedElements } = useElementSelection();
	const [open, setOpen] = useState(false);
	const [bpm, setBpm] = useState(String(DEFAULT_BPM));
	const [offset, setOffset] = useState("0");
	// Focus the tempo field when the menu opens, without the autoFocus prop: the
	// popover mounts its content only once open, so the ref runs exactly then.
	const bpmInput = useCallback((node: HTMLInputElement | null) => {
		node?.focus();
	}, []);

	const clips = editor.timeline
		.getElementsWithTracks({ elements: selectedElements })
		.filter(({ element }) => isCuttable(element.type))
		.map(({ track, element }) => ({ trackId: track.id, element }));
	const disabled = clips.length === 0;

	const cut = () => {
		const parsedBpm = Number.parseFloat(bpm);
		if (!Number.isFinite(parsedBpm)) {
			toast.error("Enter a tempo in BPM");
			return;
		}
		const parsedOffset = Number.parseFloat(offset);
		const { command, cutCount } = buildBeatCutCommand({
			grid: { bpm: parsedBpm, offsetSeconds: Number.isFinite(parsedOffset) ? parsedOffset : 0 },
			clips,
		});
		if (cutCount === 0) {
			toast.error(
				`Nothing to cut: the selected ${clips.length === 1 ? "clip is" : "clips are"} shorter than one beat at ${parsedBpm} BPM.`,
			);
			return;
		}
		editor.command.execute({ command });
		toast.success(`Cut into ${cutCount + clips.length} pieces on ${parsedBpm} BPM`);
		setOpen(false);
	};

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger asChild>
				<span className="inline-flex">
					<ToolbarButton
						icon={<HugeiconsIcon icon={ScissorIcon} />}
						tooltip={
							disabled
								? "Select a video or audio clip to cut on beat"
								: "Cut on beat: split the selected clips on a tempo grid"
						}
						disabled={disabled}
						onClick={() => setOpen(true)}
					/>
				</span>
			</PopoverTrigger>
			<PopoverContent align="start" className="w-72 p-3">
				<div className="flex flex-col gap-3">
					<div className="text-sm font-medium">Cut on beat</div>
					<label className="flex flex-col gap-1 text-xs">
						Tempo (BPM)
						<input
							type="number"
							min={MIN_GRID_BPM}
							max={MAX_GRID_BPM}
							step={0.1}
							value={bpm}
							onChange={(event) => setBpm(event.target.value)}
							className="bg-muted h-8 rounded-sm px-2 text-sm"
							ref={bpmInput}
						/>
					</label>
					<label className="flex flex-col gap-1 text-xs">
						Offset (seconds)
						<input
							type="number"
							step={0.01}
							value={offset}
							onChange={(event) => setOffset(event.target.value)}
							className="bg-muted h-8 rounded-sm px-2 text-sm"
						/>
					</label>
					<p className="text-muted-foreground text-xs">
						Splits {clips.length === 1 ? "the clip" : `${clips.length} clips`} every{" "}
						{Number.isFinite(Number.parseFloat(bpm)) && Number.parseFloat(bpm) > 0
							? (60 / Number.parseFloat(bpm)).toFixed(3)
							: "?"}{" "}
						s. Undo restores it in one step.
					</p>
					<Button variant="secondary" size="sm" onClick={cut}>
						Cut
					</Button>
				</div>
			</PopoverContent>
		</Popover>
	);
}
