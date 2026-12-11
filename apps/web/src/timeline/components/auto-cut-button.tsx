"use client";

import { useState } from "react";
import { MagicWand01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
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
const BEAT_CHOICES = [2, 3, 4, 5, 6, 8, 10, 12] as const;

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

	const run = async () => {
		setRunning(true);
		try {
			await arrangeToMusic({
				editor,
				selectedElements,
				beatsPerClip,
				fps: fps ? frameRateToFloat(fps) : 30,
			});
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

					<label className="flex flex-col gap-1 text-xs">
						Beats per clip
						<select
							value={beatsPerClip}
							onChange={(event) => setBeatsPerClip(Number(event.target.value))}
							className="bg-muted h-8 rounded-sm px-2 text-sm"
						>
							{BEAT_CHOICES.map((beats) => (
								<option key={beats} value={beats}>
									{beats} ketukan
								</option>
							))}
						</select>
					</label>

					<p className="text-muted-foreground text-xs">
						Setiap klip dapat satu potongan, sepanjang {beatsPerClip} ketukan.
						Musik diambil dari timeline. Undo mengembalikan semuanya.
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
