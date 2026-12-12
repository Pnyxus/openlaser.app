/** Camera alignment marks: four numbered crosses near the bed's corners, burned like any job. */
import {
  addLayer,
  addObjects,
  CAMERA_MARKS_LAYER,
  cameraMarkPointsOf,
  cameraMarks,
  type CameraMarks,
} from 'libopenlaser/project';
import type { Vec2 } from 'libopenlaser/geometry';
import { uprightIn } from './lib/placement';
import { editor } from './state/editor.svelte';
import { machine } from './state/machine.svelte';
import { currentBed } from './state/work-area';

function marksForBed(): CameraMarks {
  const bed = currentBed();
  const place = uprightIn(bed, { minX: 0, minY: 0, maxX: bed.width, maxY: bed.height });
  return cameraMarks(bed.width, bed.height, {}, { place });
}

/**
 * Bed positions of the four crosses, in mark order: from the marks in the design, wherever they
 * were moved or scaled to, or where Add marks puts them when the design has none.
 */
export function cameraMarkPoints(): Vec2[] {
  for (const o of editor.project?.objects ?? []) {
    if (o.kind !== 'vector' || o.name !== CAMERA_MARKS_LAYER) continue;
    const points = cameraMarkPointsOf(o);
    if (points) return points;
  }
  return marksForBed().points;
}

/** Adds the marks as one undo step and selects them. False without a project. */
export function addCameraMarks(): boolean {
  if (!editor.project) return false;
  const marks = marksForBed();
  editor.commit((p) => addObjects(addLayer(p, marks.layer), [marks.object]));
  editor.select([marks.object.id]);
  return true;
}

/** Moves the head to the middle of the bed, laser off, so it is out of the camera's way at the marks. */
export function parkHead(): void {
  const bed = currentBed();
  void machine.goTo({ x: bed.width / 2, y: bed.height / 2 });
}
