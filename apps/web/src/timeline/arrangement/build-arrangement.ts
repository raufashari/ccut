import {
	addMediaTime,
	type MediaTime,
	mediaTime,
	subMediaTime,
	TICKS_PER_SECOND,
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
	sources: ArrangementSource[];
	/** Ascending. The arrangement ends at the last usable beat. */
	beats: BeatPoint[];
	/** Wanted length of one piece, before snapping to a beat. */
	targetSeconds: number;
	/**
	 * Look at this many beats either side of the wanted length and take the one
	 * with the strongest accent. 0 keeps every cut on the beat nearest the wanted
	 * length, which is steadier but ignores downbeats.
	 */
	accentWindow?: number;
	/** Cut this many ticks before the beat, as editors do (a beat is heard late). */
	leadTicks?: number;
}

export interface BuildBeatArrangementResult {
	pieces: ArrangementPiece[];
	/** The piece count and total length, for a message to the user. */
	totalDuration: MediaTime;
}

/**
 * Lays a set of clips out so every cut lands on a musical beat.
 *
 * The music is the clock: pieces are laid end to end from beat to beat, starting
 * at the first beat, until the beats run out. Footage is taken from the sources
 * in order, each source split into as many pieces as needed, and the pieces
 * restart from the beginning of a source once its end is reached (`loop`), the
 * way a short clip is reused under a long track.
 *
 * With `accentWindow` the cut is not simply the beat nearest the wanted length:
 * the strongest beat within that many beats wins. That is what puts cuts on
 * downbeats when the song has them, which is what makes a cut feel deliberate
 * rather than merely on time.
 */
export function buildBeatArrangement({
	sources,
	beats,
	targetSeconds,
	accentWindow = 1,
	leadTicks = 0,
}: BuildBeatArrangementArgs): BuildBeatArrangementResult {
	const usable = sources.filter((source) => source.sourceDuration > 0);
	if (usable.length === 0 || beats.length < 2) {
		return { pieces: [], totalDuration: ZERO_MEDIA_TIME };
	}

	const targetTicks = Math.max(1, Math.round(targetSeconds * TICKS_PER_SECOND));
	const lead = mediaTime({ ticks: Math.max(0, Math.round(leadTicks)) });

	// Each cut point is one beat; the accent window decides which of the nearby
	// beats it actually lands on.
	const cutPoints: MediaTime[] = [];
	let index = 1;
	while (index < beats.length) {
		const lastCut = cutPoints.length === 0 ? beats[0].time : cutPoints[cutPoints.length - 1];
		const wanted = addMediaTime({ a: lastCut, b: mediaTime({ ticks: targetTicks }) });

		// The music is only as long as its last beat: a cut beyond it would leave
		// a stub of a piece hanging past the music.
		const ceiling = beats[beats.length - 1].time;
		if (wanted >= ceiling) break;

		const nearest = nearestBeatIndex({ beats, time: wanted, from: index });
		const chosen = accentWindow > 0
			? strongestBeatNear({ beats, centre: nearest, radius: accentWindow, from: index })
			: nearest;
		const beatTime = beats[chosen].time;
		cutPoints.push(
			beatTime > lead ? subMediaTime({ a: beatTime, b: lead }) : beatTime,
		);
		index = chosen + 1;
	}
	if (cutPoints.length === 0) {
		return { pieces: [], totalDuration: ZERO_MEDIA_TIME };
	}

	const pieces: ArrangementPiece[] = [];
	let cursor = beats[0].time;
	let sourceIndex = 0;
	let sourceUsed = ZERO_MEDIA_TIME;

	for (const cut of cutPoints) {
		const duration = subMediaTime({ a: cut, b: cursor });
		if (duration <= 0) continue;

		// Take the piece from the current source; when it runs out, move on and
		// come back to it from its start next time round.
		let source = usable[sourceIndex % usable.length];
		let trimStart = sourceUsed;
		if (addMediaTime({ a: trimStart, b: duration }) > source.sourceDuration) {
			sourceIndex++;
			source = usable[sourceIndex % usable.length];
			trimStart = ZERO_MEDIA_TIME;
			sourceUsed = ZERO_MEDIA_TIME;
		}

		pieces.push({
			sourceId: source.id,
			startTime: cursor,
			duration,
			trimStart,
		});
		sourceUsed = addMediaTime({ a: trimStart, b: duration });
		cursor = cut;
	}

	return { pieces, totalDuration: cursor };
}

function nearestBeatIndex({
	beats,
	time,
	from,
}: {
	beats: BeatPoint[];
	time: MediaTime;
	from: number;
}): number {
	let best = from;
	let bestDistance = Number.POSITIVE_INFINITY;
	for (let i = from; i < beats.length; i++) {
		const distance = Math.abs(beats[i].time - time);
		if (distance < bestDistance) {
			bestDistance = distance;
			best = i;
		}
		if (beats[i].time > time && distance > bestDistance) break;
	}
	return best;
}

function strongestBeatNear({
	beats,
	centre,
	radius,
	from,
}: {
	beats: BeatPoint[];
	centre: number;
	radius: number;
	from: number;
}): number {
	let best = centre;
	let bestScore = -Number.POSITIVE_INFINITY;
	for (let i = Math.max(from, centre - radius); i <= Math.min(beats.length - 1, centre + radius); i++) {
		// Accent first, closeness to the centre as the tie-break.
		const score = beats[i].accent - 0.01 * Math.abs(i - centre);
		if (score > bestScore) {
			bestScore = score;
			best = i;
		}
	}
	return best;
}
