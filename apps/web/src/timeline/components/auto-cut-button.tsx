"use client";

import { useState } from "react";
import { MagicWand01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";
import { useEditor } from "@/editor/use-editor";
import { useElementSelection } from "@/timeline/hooks/element/use-element-selection";
import { arrangeToMusic } from "@/timeline/arrangement/arrange-to-music";
import { frameRateToFloat } from "@/fps/utils";
import { ToolbarButton } from "./toolbar-button";

/**
 * How many beats one clip stays on screen. Bigger number, longer pieces, so
 * fewer clips fit into the song; smaller number, faster cutting. This is the
 * "add beats to make it longer" control from the Vortex workflow.
 */
const MIN_BEATS_PER_CLIP = 1;
const MAX_BEATS_PER_CLIP = 24;

/**
 * Auto cut: listens to the music on the timeline, then gives every selected clip
 * one piece on screen, each as long as the chosen number of beats.
 */
export function AutoCutButton() {
	const editor = useEditor();
	const { selectedElements } = useElementSelection();
	const fps = useEditor((current) => current.project.getActive()?.settings.fps);
	const [open, setOpen] = useState(false);
	const [beatsPerClip, setBeatsPerClip] = useState<number>(5);
	const [running, setRunning] = useState(false);
	// Shown next to the slider so "5 ketukan" has a meaning in seconds. Zero when
	// nothing is known yet, which hides the seconds instead of printing nonsense.
	const [bpm, setBpm] = useState(0);

	const run = async () => {
		setRunning(true);
		try {
			const result = await arrangeToMusic({
				editor,
				selectedElements,
				beatsPerClip,
				fps: fps ? frameRateToFloat(fps) : 30,
			});
			if (result) setBpm(result.bpm);
			setOpen(false);
		} finally {
			setRunning(false);
		}
	};

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger asChild>
				<span className="inline-flex">
					<ToolbarButton
						icon={<HugeiconsIcon icon={MagicWand01Icon} />}
						tooltip={
							selectedElements.length === 0
								? "Select the clips to cut first"
								: "Auto cut: one piece per clip, cut on the music's beats"
						}
						disabled={selectedElements.length === 0}
						busy={running}
						onClick={() => setOpen(true)}
					/>
				</span>
			</PopoverTrigger>
			<PopoverContent align="start" className="w-72 p-3">
				<div className="flex flex-col gap-3">
					<div className="text-sm font-medium">Auto cut</div>

					<div className="flex flex-col gap-2">
						<div className="flex items-center justify-between text-xs">
							<span>Panjang potongan</span>
							<span className="text-muted-foreground font-mono">
								{beatsPerClip} ketukan
								{bpm > 0
									? ` · ${(beatsPerClip * (60 / bpm)).toFixed(1)} dtk`
									: ""}
							</span>
						</div>
						<Slider
							min={MIN_BEATS_PER_CLIP}
							max={MAX_BEATS_PER_CLIP}
							step={1}
							value={[beatsPerClip]}
							onValueChange={([value]) => setBeatsPerClip(value ?? 5)}
						/>
						<div className="text-muted-foreground flex justify-between text-[10px]">
							<span>pendek · cepat</span>
							<span>panjang · tenang</span>
						</div>
					</div>

					<p className="text-muted-foreground text-xs">
						Setiap klip dapat satu potongan. Musik diambil dari timeline.
						Undo mengembalikan semuanya.
					</p>

					<div
						role="button"
						tabIndex={0}
						onClick={running ? undefined : () => void run()}
						onKeyDown={(event) => {
							if (!running && (event.key === "Enter" || event.key === " ")) {
								void run();
							}
						}}
						className="cursor-pointer rounded-sm border border-[color:var(--secondary-border)] bg-[color:var(--secondary)] py-2 text-center text-sm text-[color:var(--secondary-foreground)]"
					>
						{running ? "Memproses..." : "Auto cut"}
					</div>
				</div>
			</PopoverContent>
		</Popover>
	);
}
