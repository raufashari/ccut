import { toast } from "sonner";
import type { EditorCore } from "@/core";
import { decodeElementForSeparation } from "@/media/stem-audio";
import { beatDetectionService } from "@/services/beat-detection/service";
import { buildBeatArrangement, type BeatPoint } from "@/timeline/arrangement";
import type { AudioElement, VideoElement } from "@/timeline";
import { roundMediaTime, TICKS_PER_SECOND } from "@/wasm";

/** Two beats is about a second at 120 BPM: the length one clip gets by default. */
const DEFAULT_BEATS_PER_CLIP = 5;

/** Int16 PCM to the float range the detector expects. */
function toFloatSamples(samples: Int16Array): Float32Array {
	const floats = new Float32Array(samples.length);
	for (let i = 0; i < samples.length; i++) {
		floats[i] = samples[i] / 32768;
	}
	return floats;
}

/**
 * The beats of one audio clip, detected from its own sound with accents attached.
 * Returns null when the audio cannot be read or has no beat.
 */
async function detectBeatsOfClip({
	element,
	mediaAsset,
}: {
	element: AudioElement | VideoElement;
	mediaAsset: Parameters<typeof decodeElementForSeparation>[0]["mediaAsset"];
}): Promise<BeatPoint[] | null> {
	const decoded = await decodeElementForSeparation({ element, mediaAsset });
	if (!decoded.ok) {
		toast.error(
			decoded.reason === "too-long"
				? "That track is too long to analyse"
				: "Could not read the audio of that clip",
		);
		return null;
	}
	const result = await beatDetectionService.detect({
		// Separation hands out Int16 PCM; the detector wants floats in [-1, 1].
		samples: toFloatSamples(decoded.samples),
		sampleRate: decoded.sampleRate,
	});
	if (!result.ok) {
		toast.error("No beat found in that track");
		return null;
	}

	// Accents come from the same envelope pass, so pair them by index here rather
	// than storing them on the project (see TAHAP2-AKSEN-SELESAI.md).
	const accents = result.accents ?? result.beatsSec.map(() => 1);
	return result.beatsSec.map((seconds, index) => ({
		time: roundMediaTime({ time: seconds * TICKS_PER_SECOND }),
		accent: accents[index] ?? 1,
	}));
}

/**
 * Finds the music in the selection and the clips to fill it with, then replaces
 * the timeline with an arrangement cut on the music's beats — no BPM typed by
 * hand, which is the whole point.
 *
 * The first audio clip in the selection is the music. Every video/audio clip in
 * the selection is a source of footage; the music clip itself is not used as
 * footage, so the track keeps playing under the cut pieces.
 */
export async function arrangeToMusic({
	editor,
	selectedElements,
	beatsPerClip = DEFAULT_BEATS_PER_CLIP,
	fps,
}: {
	editor: EditorCore;
	selectedElements: Array<{ trackId: string; elementId: string }>;
	/** How many beats one clip stays on screen; more beats, longer pieces. */
	beatsPerClip?: number;
	fps: number;
}): Promise<void> {
	const resolved = editor.timeline.getElementsWithTracks({
		elements: selectedElements,
	});
	const mediaAssets = editor.media.getAssets();

	// The music is taken from the timeline, not from the selection: the user is
	// picking the footage to cut, and asking them to also tick the music (which
	// may be far down another track) is work for no reason. A selected audio
	// clip still wins if there is one.
	const audioInSelection = resolved.filter(
		({ element }) => element.type === "audio" && element.sourceType === "upload",
	);
	const audioOnTimeline = editor.scenes
		.getActiveScene()
		.tracks.audio.flatMap((track) =>
			track.elements
				.filter((element) => element.type === "audio")
				.map((element) => ({ track, element })),
		)
		.filter(({ element }) => element.sourceType === "upload");
	const musicEntry = audioInSelection[0] ?? audioOnTimeline[0];
	if (!musicEntry || musicEntry.element.type !== "audio") {
		toast.error("Add an uploaded audio clip to the timeline as the music first");
		return;
	}
	const music = musicEntry.element;
	if (music.sourceType !== "upload") {
		toast.error("The music must be an uploaded audio file, not a library sound");
		return;
	}
	const musicAsset = mediaAssets.find((asset) => asset.id === music.mediaId) ?? null;

	// A library sound has no asset to decode; anything else is footage.
	const sources = resolved.filter(({ element }) => {
		if (element.id === music.id) return false;
		return element.type === "video" || element.type === "audio";
	});
	if (sources.length === 0) {
		toast.error("Select the clips to cut into pieces as well");
		return;
	}

	const toastId = toast.loading("Listening to the music...");
	try {
		const beats = await detectBeatsOfClip({ element: music, mediaAsset: musicAsset });
		if (!beats) return;

		const arrangement = buildBeatArrangement({
			sources: sources.map(({ element }) => ({
				id: element.id,
				sourceDuration:
					element.type === "video" || element.type === "audio"
						? (element.sourceDuration ?? element.duration)
						: element.duration,
				trimStart: element.trimStart,
			})),
			beats,
			beatsPerClip,
			leadTicks: Math.round((1 / Math.max(1, fps)) * TICKS_PER_SECOND),
		});
		if (arrangement.pieces.length === 0) {
			toast.error("Not enough beats to arrange anything");
			return;
		}

		editor.timeline.trimToBeatArrangement({
			pieces: arrangement.pieces,
			sourceByElementId: new Map(sources.map(({ element }) => [element.id, element])),
		});
		toast.success(
			`Cut into ${arrangement.pieces.length} pieces on the music's beats`,
		);
	} catch (error) {
		console.error("Arranging to the music failed:", error);
		toast.error("Could not arrange to the music");
	} finally {
		toast.dismiss(toastId);
	}
}
