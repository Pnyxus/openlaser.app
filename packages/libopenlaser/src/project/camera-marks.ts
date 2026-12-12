/**
 * Camera alignment marks: four numbered crosses near the corners of the bed. Burned once on a
 * scrap sheet, they give the camera four points whose bed position is known, which is enough to
 * undo the camera's perspective.
 */
import { apply } from '../geometry/mat2d';
import { defaultLayer } from './layer-defaults';
import { makeId, type MakeId } from './ids';
import { strokeLabelPaths, strokeLabelWidth } from './stroke-label';
import type { Layer, Mat2D, PathData, Vec2, VectorObject } from './types';

export const CAMERA_MARKS_LAYER = 'Camera marks';

export interface CameraMarksOptions {
  /** Distance of each cross from the bed's edges, as a fraction of the bed's size. */
  inset: number;
  /** mm, length of each arm of a cross. */
  size: number;
  /** Percent. */
  power: number;
  /** mm/min. */
  speed: number;
}

export const DEFAULT_CAMERA_MARKS: Readonly<CameraMarksOptions> = Object.freeze({
  inset: 0.12,
  size: 12,
  power: 20,
  speed: 1000,
});

export interface CameraMarks {
  layer: Layer;
  object: VectorObject;
  /** Bed positions of the crosses in mm, numbered 1–4 clockwise from the top-left as drawn. */
  points: Vec2[];
}

/**
 * Object-space centres (Y-up, (0,0)–(width,height)), clockwise from the top-left as drawn:
 * 1 top-left, 2 top-right, 3 bottom-right, 4 bottom-left.
 */
export function cameraMarkCentres(width: number, height: number, inset: number): Vec2[] {
  const dx = width * inset;
  const dy = height * inset;
  return [
    { x: dx, y: height - dy },
    { x: width - dx, y: height - dy },
    { x: width - dx, y: dy },
    { x: dx, y: dy },
  ];
}

function cross(c: Vec2, size: number): PathData[] {
  const h = size / 2;
  return [
    { closed: false, start: { x: c.x - h, y: c.y }, segments: [{ type: 'L', to: { x: c.x + h, y: c.y } }] },
    { closed: false, start: { x: c.x, y: c.y - h }, segments: [{ type: 'L', to: { x: c.x, y: c.y + h } }] },
  ];
}

/**
 * Builds the marks over a `width` × `height` bed. `place` maps object space onto the bed (pass the
 * upright transform so the numbers read the right way on screen); the returned points are in bed
 * space.
 */
export function cameraMarks(
  width: number,
  height: number,
  options: Partial<CameraMarksOptions> = {},
  config: { place?: Mat2D; id?: MakeId } = {},
): CameraMarks {
  const o = { ...DEFAULT_CAMERA_MARKS, ...options };
  const place = config.place ?? [1, 0, 0, 1, 0, 0];
  const id = config.id ?? makeId;
  const centres = cameraMarkCentres(width, height, Math.min(Math.max(o.inset, 0.02), 0.45));
  const label = o.size / 2;
  const paths = centres.flatMap((c, k) => {
    const text = String(k + 1);
    // Numbers sit above the cross, on the side towards the middle of the bed.
    const inward = c.x < width / 2;
    const x = inward ? c.x + label * 0.4 : c.x - label * 0.4 - strokeLabelWidth(text, label);
    return [...cross(c, o.size), ...strokeLabelPaths(text, label, { x, y: c.y + label * 0.4 })];
  });
  const layer = defaultLayer({
    id: id(),
    mode: 'line',
    name: CAMERA_MARKS_LAYER,
    power: o.power,
    speed: o.speed,
  });
  const object: VectorObject = {
    id: id(),
    kind: 'vector',
    layerId: layer.id,
    name: CAMERA_MARKS_LAYER,
    locked: false,
    visible: true,
    transform: place,
    paths,
  };
  return { layer, object, points: centres.map((c) => apply(place, c)) };
}
