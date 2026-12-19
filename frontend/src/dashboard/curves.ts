// Coordinates are in CSS pixels. Raw, timestamped telemetry is never smoothed.
export type Point = {
  at: number;
  value: number | null;
  chargeFromPrevious?: boolean;
  extra?: string;
  index?: number;
};
export type Interval = { start: number; end: number; state: number };
type Pixel = [number, number];
const xy = ([x, y]: Pixel) => x.toFixed(2) + ' ' + y.toFixed(2);
const mid = ([x, y]: Pixel, [u, v]: Pixel): Pixel => [(x + u) / 2, (y + v) / 2];

export function closest(points: Point[], at: number) {
  let l = 0,
    r = points.length - 1;
  while (l < r) {
    const i = (l + r) >> 1;
    if (points[i].at < at) l = i + 1;
    else r = i;
  }
  return l > 0 && at - points[l - 1].at < points[l].at - at ? l - 1 : l;
}

// Keep the first, min, max and last reading in each pixel column. Only draw
// these representatives; keyboard, touch and pointer still use every sample.
export function displayPoints(points: Point[], x: (at: number) => number) {
  const reduced: Point[] = [];
  for (let i = 0; i < points.length; ) {
    const column = Math.floor(x(points[i].at));
    let end = i,
      lo = i,
      hi = i;
    while (
      end + 1 < points.length &&
      Math.floor(x(points[end + 1].at)) === column &&
      points[end + 1].chargeFromPrevious === points[i].chargeFromPrevious
    ) {
      end++;
      if (points[end].value! < points[lo].value!) lo = end;
      if (points[end].value! > points[hi].value!) hi = end;
    }
    for (const index of new Set([i, Math.min(lo, hi), Math.max(lo, hi), end])) {
      const p = points[index],
        last = reduced.length - 1;
      if (
        last > 0 &&
        reduced[last - 1].value === p.value &&
        reduced[last].value === p.value &&
        reduced[last - 1].chargeFromPrevious === p.chargeFromPrevious &&
        reduced[last].chargeFromPrevious === p.chargeFromPrevious
      )
        reduced[last] = p;
      else reduced.push(p);
    }
    i = end + 1;
  }
  return reduced;
}

export function activityIntervals(changes: { time: string; state: number }[], from: number, to: number) {
  // Online, asleep and offline are background states. A trip, charge or
  // update overrides them until a reset restores the last background state.
  const sorted = changes
    .map((c) => ({ at: Date.parse(c.time), state: c.state }))
    .filter((c) => Number.isFinite(c.at) && c.at <= to)
    .sort((a, b) => a.at - b.at || a.state - b.state);
  const result: Interval[] = [];
  let background = 0,
    activity = 0;
  sorted.forEach((c, i) => {
    if (c.state === 0) activity = 0;
    else if (c.state === 1 || c.state === 2 || c.state === 6) activity = c.state;
    else background = c.state;
    const state = activity || background,
      start = Math.max(from, c.at),
      end = sorted[i + 1]?.at ?? to;
    if (end <= start) return;
    const previous = result[result.length - 1];
    if (previous?.state === state && previous.end === start) previous.end = end;
    else result.push({ start, end, state });
  });
  return result;
}

// An offline interval breaks the charge highlight, not the SOC line or its
// fill. Classify each incoming segment before reducing points to pixel columns.
export function splitReadings(points: Point[], intervals: Interval[]) {
  const parts: Point[][] = [];
  let current: Point[] = [],
    index = 0,
    wasCharging = false;
  for (const point of points) {
    let crossedOffline = false;
    while (index < intervals.length && intervals[index].end <= point.at) {
      if (intervals[index].state === 3) crossedOffline = true;
      index++;
    }
    if (point.value === null) {
      current = [];
      wasCharging = false;
      continue;
    }
    const active = intervals[index];
    const state = active && point.at >= active.start ? active.state : undefined;
    const charging = state === 2;
    const previous = current[current.length - 1];
    const chargeFromPrevious =
      !!previous &&
      !crossedOffline &&
      state !== 3 &&
      (wasCharging || (charging && point.value > previous.value!));
    if (!current.length) parts.push(current);
    current.push({ ...point, chargeFromPrevious });
    wasCharging = charging;
  }
  return parts;
}

// Round the corners locally. Splitting each quadratic at its midpoint means
// every highlighted path reuses the exact section occupied by the main line.
export function batteryTrace(samples: Pixel[], points: Point[], radius: number) {
  function toward([x, y]: Pixel, [u, v]: Pixel): Pixel {
    const dx = u - x,
      dy = v - y,
      length = Math.hypot(dx, dy);
    const scale = length ? Math.min(0.5, radius / length) : 0;
    return [x + scale * dx, y + scale * dy];
  }
  const corners = samples.map((p, i) => {
    if (!i || i === samples.length - 1) return { at: xy(p), before: '', after: '' };
    const left = toward(p, samples[i - 1]),
      right = toward(p, samples[i + 1]);
    const a = mid(left, p),
      b = mid(p, right),
      at = xy(mid(a, b));
    return { at, before: ` L${xy(left)} Q${xy(a)} ${at}`, after: ` Q${xy(b)} ${xy(right)}` };
  });
  let line = 'M' + corners[0].at,
    highlight = '';
  const charges: string[] = [];
  for (let i = 1; i < samples.length; i++) {
    const path = corners[i - 1].after + (corners[i].before || ' L' + corners[i].at);
    line += path;
    if (points[i].chargeFromPrevious) {
      if (!highlight) highlight = 'M' + corners[i - 1].at;
      highlight += path;
    } else if (highlight) {
      charges.push(highlight);
      highlight = '';
    }
  }
  if (highlight) charges.push(highlight);
  return { line, charges };
}

// Shape-preserving cubic interpolation. The harmonic mean limits slopes,
// and zero tangents at extrema avoid invented speed or power peaks.
export function detailTrace(samples: Pixel[]) {
  const slope = samples.slice(1).map(([x, y], i) => {
    const [u, v] = samples[i];
    return x > u ? (y - v) / (x - u) : 0;
  });
  const tangent = samples.map((_, i) => {
    const a = slope[i - 1],
      b = slope[i];
    if (!i) return b;
    if (i === slope.length) return a;
    return a * b > 0 ? (2 * a * b) / (a + b) : 0;
  });
  let line = 'M' + xy(samples[0]);
  for (let i = 1; i < samples.length; i++) {
    const [x, y] = samples[i - 1],
      [u, v] = samples[i],
      dx = (u - x) / 3;
    line += ` C${xy([x + dx, y + dx * tangent[i - 1]])} ${xy([u - dx, v - dx * tangent[i]])} ${xy(samples[i])}`;
  }
  return { line, charges: [] as string[] };
}
