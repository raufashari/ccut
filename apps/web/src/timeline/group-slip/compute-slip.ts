import type { FrameRate } from "opencut-wasm";
import { getSourceSpanAtClipTime } from "@/retime";
import {
	addMediaTime,
	type MediaTime,
	mediaTime,
	roundFrameTicks,
	subMediaTime,
	ZERO_MEDIA_TIME,
} from "@/wasm";
import type {
	GroupResizeMember,
	GroupResizeUpdate,
} from "@/timeline/group-resize";

export interface ComputeGroupSlipArgs {
	members: GroupResizeMember[];
	/** Positive moves the footage later in the source; negative, earlier. */
	deltaTime: MediaTime;
	fps: FrameRate;
}

export interface GroupSlipResult {
	/** The delta actually applied: smaller than requested at a source edge. */
	deltaTime: MediaTime;
	updates: GroupResizeUpdate[];
}

/**
 * How far the footage of one clip can move either way without running off the
 * source. Negative = how much head is left to reveal; positive = how much tail
 * the source still has beyond what the clip already shows.
 *
 * The shown span is derived from `duration` and `retime` because a retimed clip
 * consumes more (or less) source than its timeline length suggests; `trimEnd`
 * then says how much tail the clip keeps visible after that span.
 */
function getSlipBounds(member: GroupResizeMember): {
	minimum: MediaTime;
	maximum: MediaTime;
} {	if (member.sourceDuration === undefined) {
		// Without a known source length nothing can be said about the tail; only
		// revealing the head is safe (trimStart can always go back to 0).
		return {
			minimum: mediaTime({ ticks: -member.trimStart }),
			maximum: ZERO_MEDIA_TIME,
		};
	}

	const shownSpan = mediaTime({
		ticks: Math.round(
			getSourceSpanAtClipTime({
				clipTime: member.duration,
				retime: member.retime,
			}),
		),
	});
	const remaining = subMediaTime({
		a: member.sourceDuration,
		b: addMediaTime({
			a: addMediaTime({ a: member.trimStart, b: shownSpan }),
			b: member.trimEnd,
		}),
	});

	return {
		minimum: mediaTime({ ticks: -member.trimStart }),
		// Whatever the source has left beyond the current window, plus the tail
		// the clip already reserves: slipping right spends trimEnd first.
		maximum: addMediaTime({ a: remaining, b: member.trimEnd }),
	};
}

/**
 * Slip: move the footage inside a clip while the clip stays where it is and
 * keeps its length. Only `trimStart` and `trimEnd` change; `startTime` and
 * `duration` are copied through untouched, which is what separates this from a
 * trim (`computeGroupResize`), where an edge moves on the timeline.
 *
 * The same delta is applied to every member and clamped to the tightest bounds
 * in the group, so a group slip never desynchronises its clips and never runs
 * one of them off its source.
 */
export function computeGroupSlip({
	members,
	deltaTime,
	fps,
}: ComputeGroupSlipArgs): GroupSlipResult {
	if (members.length === 0 || deltaTime === 0) {
		return { deltaTime: ZERO_MEDIA_TIME, updates: [] };
	}

	let minimum = mediaTime({ ticks: -Number.MAX_SAFE_INTEGER });
	let maximum = mediaTime({ ticks: Number.MAX_SAFE_INTEGER });
	for (const member of members) {
		const bounds = getSlipBounds(member);
		if (bounds.minimum > minimum) minimum = bounds.minimum;
		if (bounds.maximum < maximum) maximum = bounds.maximum;
	}

	const requested =
		deltaTime < minimum ? minimum : deltaTime > maximum ? maximum : deltaTime;
	// Whole frames, so the first and last frame of a slip stay visible.
	const applied = mediaTime({
		ticks: roundFrameTicks({ ticks: requested, fps }),
	});

	if (applied === 0) {
		return { deltaTime: ZERO_MEDIA_TIME, updates: [] };
	}

	const updates: GroupResizeUpdate[] = members.map((member) => ({
		trackId: member.trackId,
		elementId: member.elementId,
		patch: {
			trimStart: addMediaTime({ a: member.trimStart, b: applied }),
			trimEnd: subMediaTime({ a: member.trimEnd, b: applied }),
			startTime: member.startTime,
			duration: member.duration,
		},
	}));

	return { deltaTime: applied, updates };
}
