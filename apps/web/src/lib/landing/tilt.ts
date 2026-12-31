/** The most the hero card leans, in degrees. */
export const MAX_TILT = 5;

type Box = { left: number; top: number; width: number; height: number };

/** Degrees to rotate a card so the corner under the pointer leans towards the reader. */
export function tiltAt(x: number, y: number, box: Box): { rx: number; ry: number } {
  const side = (at: number, size: number) => (size > 0 ? Math.min(1, Math.max(-1, (at / size) * 2 - 1)) : 0);
  return { rx: side(y - box.top, box.height) * -MAX_TILT, ry: side(x - box.left, box.width) * MAX_TILT };
}
