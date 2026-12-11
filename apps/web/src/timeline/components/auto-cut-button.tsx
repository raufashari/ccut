"use client";

import { useCallback } from "react";
import { MagicWand01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEditor } from "@/editor/use-editor";
import { useElementSelection } from "@/timeline/hooks/element/use-element-selection";
import { arrangeToMusic } from "@/timeline/arrangement/arrange-to-music";
import { frameRateToFloat } from "@/fps/utils";
import { ToolbarButton } from "./toolbar-button";

/**
 * Auto cut: listens to the selected music and cuts the selected clips on its
 * beats, in one undo step. No tempo to type — the detector supplies the beats,
 * and their accents decide which beat each cut lands on.
 */
export function AutoCutButton() {
	const editor = useEditor();
	const { selectedElements } = useElementSelection();
	const fps = useEditor((current) => current.project.getActive()?.settings.fps);

	const run = useCallback(() => {
		void arrangeToMusic({
			editor,
			selectedElements,
			fps: fps ? frameRateToFloat(fps) : 30,
		});
	}, [editor, selectedElements, fps]);

	return (
		<ToolbarButton
			icon={<HugeiconsIcon icon={MagicWand01Icon} />}
			tooltip={
				selectedElements.length === 0
					? "Select the music and the clips to cut on its beats"
					: "Auto cut: cut the selected clips on the music's beats (listens to the audio, no BPM to type)"
			}
			disabled={selectedElements.length === 0}
			onClick={run}
		/>
	);
}
