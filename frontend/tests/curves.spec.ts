import { test, expect } from '@playwright/test';
import {
  activityIntervals,
  batteryTrace,
  closest,
  detailTrace,
  displayPoints,
  splitReadings,
} from '../src/dashboard/curves';

test('history keeps extrema, typed activity intervals and exact charge subpaths', () => {
  const times = [0, 60000, 90000, 120000, 140000, 260000];
  const p = times.map((at, i) => ({ at, value: [78, 78, 38, 38, 62, 62][i] }));
  const changes = [
    { time: new Date(123000).toISOString(), state: 0 },
    { time: new Date(100000).toISOString(), state: 2 },
  ];
  const intervals = activityIntervals(changes, 0, 260000);
  expect(intervals[0]).toEqual({ start: 100000, end: 123000, state: 2 });
  const parts = splitReadings(p, intervals);
  const path = batteryTrace(
    p.map((v) => [v.at / 1000, v.value]),
    parts[0],
    7
  );
  expect(path.line).toContain(' Q');
  expect(path.charges).toHaveLength(1);
  expect(path.line).toContain(path.charges[0].slice(1));
  expect(closest(p, 89000)).toBe(2);
  expect(p.map((i) => i.value)).toEqual([78, 78, 38, 38, 62, 62]);
  expect(splitReadings(p, [{ start: 75000, end: 88000, state: 3 }])).toHaveLength(1);
  expect(splitReadings([p[0], { at: 5, value: null }, p[1]], [])).toHaveLength(2);
});

test('offline periods keep one battery path without extending a charging highlight', () => {
  const points = [45, 68, 67, 66, 72, 79, 78].map((value, i) => ({ at: i * 10, value }));
  const parts = splitReadings(points, [
    { start: 0, end: 12, state: 2 },
    { start: 12, end: 25, state: 3 }, // a reading during an offline period
    { start: 25, end: 32, state: 5 },
    { start: 32, end: 39, state: 3 }, // no readings before charging resumes
    { start: 39, end: 51, state: 2 },
    { start: 51, end: 57, state: 3 },
    { start: 57, end: 60, state: 1 },
  ]);
  expect(parts).toHaveLength(1);
  expect(parts[0].map((p) => p.chargeFromPrevious)).toEqual([false, true, false, false, false, true, false]);
  // Even on a narrow screen, downsampling must not merge green and purple segments.
  const series = displayPoints(parts[0], () => 0);
  const trace = batteryTrace(series.map((p) => [p.at, p.value!]), series, 6);
  expect(trace.line.match(/M/g)).toHaveLength(1);
  expect(trace.charges).toHaveLength(2);
  for (const segment of trace.charges) expect(trace.line).toContain(segment.slice(1));
  expect(closest(points, 36)).toBe(4);
  expect(points[4]).toEqual({ at: 40, value: 72 });
});

test('subpixel peaks, exact zero and duplicate timestamps stay finite', () => {
  const points = Array.from({ length: 30000 }, (_, i) => ({
    at: i,
    value: i === 250 ? 99 : i === 251 ? 0 : 53,
  }));
  const line = displayPoints(points, (at) => at / 100);
  expect(line.length).toBeLessThan(1300);
  expect(line.map((p) => p.value)).toEqual(expect.arrayContaining([0, 99]));
  const detail = detailTrace([
    [0, 0],
    [1, 80],
    [2, 1],
    [2, 1],
    [3, 5],
  ]).line;
  expect(detail).not.toMatch(/NaN|Infinity/);
  expect(detail).toContain('1.00 80.00');
  expect(detail).toContain('2.00 1.00');
});

test('background connectivity never overrides ongoing charge and resumes after reset', () => {
  const events = [
    [0, 5],
    [2, 2],
    [3, 5],
    [6, 0],
    [6, 1],
    [8, 0],
  ].map(([seconds, state]) => ({ time: new Date(seconds * 1000).toISOString(), state }));
  expect(activityIntervals(events, 1000, 9000)).toEqual([
    { start: 1000, end: 2000, state: 5 },
    { start: 2000, end: 6000, state: 2 },
    { start: 6000, end: 8000, state: 1 },
    { start: 8000, end: 9000, state: 5 },
  ]);
});

test('a constant plateau cannot manufacture a false charge', () => {
  const samples = [
    { at: 0, value: 65 },
    { at: 1, value: 65 },
    { at: 2, value: 65 },
  ];
  const path = batteryTrace(
    samples.map((v) => [v.at, v.value]),
    samples,
    6
  );
  expect(path.charges).toEqual([]);
  expect(path.line).not.toMatch(/NaN|Infinity/);
});
