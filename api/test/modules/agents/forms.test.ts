import { AGENT_FORMS } from '@ismou-workspace/artemis-contracts';
import { describe, expect, it } from 'vitest';

/*
 * A form's body is the mascot's body (open-bot-avatar's `validateAvatar`, which the SDK's UI
 * checks). That validator is not a dependency of the API, so its rules are checked here on the
 * body as a polygon: a single closed subpath of M and L commands, within the safe area, big
 * enough, with the mascot's eyes (x 50 and y 40, 17 apart, scale 1.2) fitting inside it with the
 * validator's margin. Each eye is a 4 by 11 pill at scale 1: the corners of its bounding box grown
 * by the margin must lie inside the body (the pill itself is smaller, so this is a stricter test).
 */

const SAFE_MIN = 8;
const SAFE_MAX = 92;
const MIN_LONG_SIDE = 40;
const MIN_SHORT_SIDE = 14;
const MIN_AREA = 600;
const EYES = { x: 50, y: 40, spacing: 17, scale: 1.2 };
const EYE_W = 4;
const EYE_H = 11;
const EYE_MARGIN = 1.2;

type Point = [number, number];

/** The points of a body path: M and L commands, one subpath, closed by Z. */
function polygonOf(path: string): Point[] {
  expect(path).toMatch(/^M[^MLZ]*(L[^MLZ]*)*Z$/);
  const commands = path.match(/[ML][^MLZ]*/g) ?? [];
  return commands.map((command) => {
    const [x = Number.NaN, y = Number.NaN] = command.slice(1).trim().split(/\s+/).map(Number);
    return [x, y];
  });
}

/** Whether a point lies inside a polygon (ray casting). */
function insideOf([px, py]: Point, polygon: readonly Point[]): boolean {
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index++) {
    const [ax, ay] = polygon[index] ?? [0, 0];
    const [bx, by] = polygon[previous] ?? [0, 0];
    if (ay > py !== by > py && px < ((bx - ax) * (py - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

/** The area of a polygon (shoelace formula). */
function areaOf(polygon: readonly Point[]): number {
  let twice = 0;
  for (let index = 0; index < polygon.length; index++) {
    const [ax, ay] = polygon[index] ?? [0, 0];
    const [bx, by] = polygon[(index + 1) % polygon.length] ?? [0, 0];
    twice += ax * by - bx * ay;
  }
  return Math.abs(twice) / 2;
}

describe('agent forms', () => {
  it('are six, each with its own id', () => {
    expect(AGENT_FORMS.map(({ id }) => id)).toEqual([
      'blob',
      'round',
      'squircle',
      'flower',
      'star',
      'cloud',
    ]);
  });

  it.each(AGENT_FORMS.map(({ id, body }) => [id, body]))(
    'the %s body keeps the eyes inside its outline, within the safe area',
    (_id, body) => {
      const polygon = polygonOf(body);
      const xs = polygon.map(([x]) => x);
      const ys = polygon.map(([, y]) => y);
      const [minX, maxX, minY, maxY] = [
        Math.min(...xs),
        Math.max(...xs),
        Math.min(...ys),
        Math.max(...ys),
      ];
      expect(Math.min(minX, minY)).toBeGreaterThanOrEqual(SAFE_MIN);
      expect(Math.max(maxX, maxY)).toBeLessThanOrEqual(SAFE_MAX);
      const long = Math.max(maxX - minX, maxY - minY);
      const short = Math.min(maxX - minX, maxY - minY);
      expect(long).toBeGreaterThanOrEqual(MIN_LONG_SIDE);
      expect(short).toBeGreaterThanOrEqual(MIN_SHORT_SIDE);
      expect(areaOf(polygon)).toBeGreaterThanOrEqual(MIN_AREA);

      const halfWidth = (EYE_W * EYES.scale) / 2 + EYE_MARGIN;
      const halfHeight = (EYE_H * EYES.scale) / 2 + EYE_MARGIN;
      for (const sign of [-1, 1]) {
        const cx = EYES.x + (sign * EYES.spacing) / 2;
        const corners: Point[] = [
          [cx - halfWidth, EYES.y - halfHeight],
          [cx + halfWidth, EYES.y - halfHeight],
          [cx + halfWidth, EYES.y + halfHeight],
          [cx - halfWidth, EYES.y + halfHeight],
        ];
        for (const corner of corners) expect(insideOf(corner, polygon)).toBe(true);
      }
    },
  );
});
