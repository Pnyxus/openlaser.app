/** Camera alignment marks: four numbered crosses near the bed's corners, burned like any job. */
import { addLayer, addObjects, cameraMarks, type CameraMarks } from 'libopenlaser/project';
import type { Vec2 } from 'libopenlaser/geometry';
import { uprightIn } from './lib/placement';
import { editor } from './state/editor.svelte';
import { currentBed } from './state/work-area';

function marksForBed(): CameraMarks {
  const bed = currentBed();
  const place = uprightIn(bed, { minX: 0, minY: 0, maxX: bed.width, maxY: bed.height });
  return cameraMarks(bed.width, bed.height, {}, { place });
}

/** Bed positions of the four crosses on the current bed, in mark order. */
export function cameraMarkPoints(): Vec2[] {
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
