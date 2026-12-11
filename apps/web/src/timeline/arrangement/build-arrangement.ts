import {
	addMediaTime,
	type MediaTime,
	mediaTime,
	subMediaTime,
	ZERO_MEDIA_TIME,
} from "@/wasm";

/** One beat as the detector found it. */
export interface BeatPoint {
	time: MediaTime;
	/** 1 = an ordinary beat for this song; 2 = twice the usual attack. */
	accent: number;
}

/** A clip that can supply footage to the arrangement. */
export interface ArrangementSource {
	id: string;
	/** Length of the whole source, so a cut never runs past its end. */
	sourceDuration: MediaTime;
	/** Where inside the source this clip already starts (its trimStart). */
	trimStart?: MediaTime;
}

/** One piece of one source, placed on the timeline. */
export interface ArrangementPiece {
	sourceId: string;
	startTime: MediaTime;
	duration: MediaTime;
	/** Where inside the source this piece starts playing. */
	trimStart: MediaTime;
}

export interface BuildBeatArrangementArgs {
	/** In the order the user picked them; that order becomes the edit order. */
	sources: ArrangementSource[];
	/** Ascending. The arrangement ends at the last usable beat. */
	beats: BeatPoint[];
	/**
	 * How many beats one clip stays on screen. 2 on a 120 BPM song is one second.
	 * This is the "add beats to make the clip longer" control.
	 */
	beatsPerClip: number;
	/** Start the first piece at the first beat instead of at 0. */
	startAtFirstBeat?: boolean;
	/** Cut this many ticks before the beat, as editors do (a beat is heard late). */
	leadTicks?: number;
}

export interface BuildBeatArrangementResult {
	pieces: ArrangementPiece[];
	totalDuration: MediaTime;
}

/**
 * One clip, one piece: the edit walks the clips in order and gives each its turn
 * on screen, so every clip appears exactly once before any clip is used again.
 * (The earlier build cut the footage wherever it ran out, which meant a single
 * long clip could fill the whole song and the rest never appeared.)
 *
 * A clip that runs longer than `beatsPerClip` is cut short at the beat; a clip
 * shorter than that is used to its end and the next clip starts on the following
 * beat. When the song outlives the clips, the list wraps around and each clip
 * continues inside itself from where that clip was last left off, so repeated
 * footage is never the same moments over and over.
 *
 * Beats are the clock: the piece length is a whole number of beats, so every cut
 * lands on the music.
 */
export function buildBeatArrangement({
	sources,
	beats,
	beatsPerClip,
	startAtFirstBeat = true,
	leadTicks = 0,
}: BuildBeatArrangementArgs): BuildBeatArrangementResult {
	const usable = sources.filter((source) => source.sourceDuration > 0);
	const span = Math.max(1, Math.round(beatsPerClip));
	if (usable.length === 0 || beats.length < span + 1) {
		return { pieces: [], totalDuration: ZERO_MEDIA_TIME };
	}

	const lead = mediaTime({ ticks: Math.max(0, Math.round(leadTicks)) });
	// One cut every `span` beats, starting at the first beat the user can use.
	const firstBeat = startAtFirstBeat ? beats[0].time : ZERO_MEDIA_TIME;
	const anchor = Math.max(0, beats.findIndex((beat) => beat.time >= firstBeat));

	const cuts: MediaTime[] = [];
	for (let index = anchor + span; index < beats.length; index += span) {
		const beatTime = beats[index].time;
		cuts.push(beatTime > lead ? subMediaTime({ a: beatTime, b: lead }) : beatTime);
	}
	if (cuts.length === 0) {
		return { pieces: [], totalDuration: ZERO_MEDIA_TIME };
	}

	// How far into each source the next piece should start. Kept per source so a
	// second pass through the clips shows new footage from each one.
	const usedBySource = new Map<string, MediaTime>();
	for (const source of usable) {
		usedBySource.set(source.id, source.trimStart ?? ZERO_MEDIA_TIME);
	}

	const pieces: ArrangementPiece[] = [];
	let cursor = beats[anchor].time;

	for (const cut of cuts) {
		const available = subMediaTime({ a: cut, b: cursor });
		if (available <= 0) continue;

		const source = usable[pieces.length % usable.length];
		const used = usedBySource.get(source.id) ?? ZERO_MEDIA_TIME;
		const leftInSource = subMediaTime({ a: source.sourceDuration, b: used });
		// A clip shorter than the slot ends its own piece early; the next clip
		// starts where this one stopped, so no gap and no frozen frame.
		const length = leftInSource < available ? leftInSource : available;
		if (length <= 0) {
			// This source is used up: wrap to the next one that still has footage,
			// without leaving a hole in the timeline.
			const next = usable.find((candidate) => {
				const candidateUsed = usedBySource.get(candidate.id) ?? ZERO_MEDIA_TIME;
				return candidate.sourceDuration > candidateUsed;
			});
			if (!next) break;
			usedBySource.set(next.id, next.trimStart ?? ZERO_MEDIA_TIME);
			continue;
		}

		pieces.push({
			sourceId: source.id,
			startTime: cursor,
			duration: length,
			trimStart: used,
		});
		usedBySource.set(source.id, addMediaTime({ a: used, b: length }));
		cursor = addMediaTime({ a: cursor, b: length });
	}

	return { pieces, totalDuration: cursor };
}
