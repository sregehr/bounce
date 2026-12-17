// Where a selected section's edges may sit. With a tempo they sit on beats, counted from the start
// of the beat in 4/4 as everywhere else (see barSeconds), and a new section starts on a bar line.
// Without one (a voice-only session, or a beat whose tempo was not found) they move in half seconds.

export type Range = [number, number];

/** Rounding slack, so a time that is on a beat still counts as on it after floating-point sums. */
const EPS = 1e-6;
/** A section without a tempo is at least this long, and one with a tempo is the fewest beats that reach it. */
const MIN_SEC = 1;
const FREE_STEP = 0.5;
const FREE_LENGTH = 10;
const BARS = 4;

const beatOf = (bpm: number | null) => (bpm && bpm > 0 ? 60 / bpm : null);

/** The shortest a section may be: about a second, in whole beats when there is a tempo, and never more than the track. */
export function leastSection(duration: number, bpm: number | null) {
  const beat = beatOf(bpm);
  return Math.min(duration, beat ? Math.ceil(MIN_SEC / beat - EPS) * beat : MIN_SEC);
}

/** The section offered at the playhead: four bars from the start of the bar it is in, or ten seconds without a tempo. */
export function sectionAt(position: number, duration: number, bpm: number | null): Range {
  const beat = beatOf(bpm);
  const least = leastSection(duration, bpm);
  if (!beat) {
    const start = Math.max(0, Math.min(duration - least, position));
    return [start, Math.min(duration, start + FREE_LENGTH)];
  }
  const bar = beat * 4;
  let start = Math.floor(Math.max(0, position) / bar + EPS) * bar;
  // In the last bar of a track there may be no room for a section, so it starts a bar sooner.
  while (start > 0 && duration - start < least - EPS) start -= bar;
  start = Math.max(0, start);
  return [start, Math.min(duration, start + BARS * bar)];
}

/** The latest beat a section may start on, and the earliest it may end on, given its other edge. */
function limits([start, end]: Range, duration: number, beat: number, least: number) {
  return {
    latestStart: Math.max(0, Math.floor((end - least) / beat + EPS) * beat),
    earliestEnd: Math.min(duration, Math.ceil((start + least) / beat - EPS) * beat),
  };
}

/** Moves one edge (0 the start, 1 the end) to the next beat that way. The end may also rest on the end of the track. */
export function nudgeSection(range: Range, index: 0 | 1, dir: 1 | -1, duration: number, bpm: number | null): Range {
  const [start, end] = range;
  const beat = beatOf(bpm);
  const least = leastSection(duration, bpm);
  if (!beat) {
    return index
      ? [start, Math.min(duration, Math.max(start + least, end + dir * FREE_STEP))]
      : [Math.max(0, Math.min(end - least, start + dir * FREE_STEP)), end];
  }
  const from = index ? end : start;
  // An edge already on a beat goes a whole beat; one between beats (the end of the track) goes to the nearest beat that way.
  const next = dir > 0 ? Math.floor(from / beat + EPS) * beat + beat : Math.ceil(from / beat - EPS) * beat - beat;
  const { latestStart, earliestEnd } = limits(range, duration, beat, least);
  return index ? [start, Math.min(duration, Math.max(earliestEnd, next))] : [Math.max(0, Math.min(latestStart, next)), end];
}

/** Puts a dragged edge on the beat nearest to where it was let go. Only the edge that moved is changed. */
export function snapSection(was: Range, now: Range, duration: number, bpm: number | null): Range {
  const beat = beatOf(bpm);
  if (!beat) return now;
  const least = leastSection(duration, bpm);
  const near = (time: number) => Math.round(time / beat) * beat;
  const { latestStart, earliestEnd } = limits(was, duration, beat, least);
  if (Math.abs(now[0] - was[0]) > EPS) return [Math.max(0, Math.min(latestStart, near(now[0]))), was[1]];
  if (Math.abs(now[1] - was[1]) <= EPS) return was;
  // The end of the track is a place to stop too, when it is nearer than the last beat before it.
  const snapped = near(now[1]);
  const end = snapped > duration || duration - now[1] < Math.abs(snapped - now[1]) ? duration : snapped;
  return [was[0], Math.max(earliestEnd, end)];
}

/** The closest two drawn bar lines may sit, in points, before every other one is left out. */
const LINE_GAP = 12;

/**
 * The bar lines to draw behind a track this many points wide: where each falls, as a fraction of the
 * track, and whether it is one of the stronger lines. Every bar has a line while they fit; a long
 * track keeps every second, fourth, eighth bar and so on. Every fourth line drawn is a stronger one.
 * Null without a tempo.
 */
export function barLines(duration: number, bpm: number | null, width: number): { at: number; strong: boolean }[] | null {
  const beat = beatOf(bpm);
  if (!beat || !(duration > 0) || !(width > 0)) return null;
  const bar = beat * 4;
  let every = 1;
  while ((bar * every * width) / duration < LINE_GAP) every *= 2;
  const lines = [];
  for (let n = 0; n * bar <= duration + EPS; n += every) lines.push({ at: Math.min(1, (n * bar) / duration), strong: n % (every * 4) === 0 });
  return lines;
}

/** Where a time falls in the bars, as "Bar 5" or "Bar 5.3" for its third beat. Null without a tempo or between beats. */
export function barLabel(time: number, bpm: number | null): string | null {
  const beat = beatOf(bpm);
  if (!beat) return null;
  const beats = Math.round(time / beat);
  if (Math.abs(beats * beat - time) > 1e-3) return null;
  const inBar = (beats % 4) + 1;
  return 'Bar ' + (Math.floor(beats / 4) + 1) + (inBar > 1 ? '.' + inBar : '');
}
