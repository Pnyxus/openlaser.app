/** Draws the live camera image on the bed, under the grid and the design. */
import { bedToImage, fitsFrame } from '../lib/camera-calibration';
import { camera } from '../state/camera.svelte';
import { profiles } from '../state/profiles.svelte';
import { CameraWarp } from './camera-warp';
import { bedToScreenMatrix, type BedFrame, type View } from './viewport';

let warp: CameraWarp | null = null;

/** Paints the straightened camera image over the bed rectangle; does nothing until it is aligned. */
export function drawCamera(ctx: CanvasRenderingContext2D, view: View, bed: BedFrame): void {
  if (camera.status !== 'on' || !camera.visible || !camera.video || !camera.size) return;
  const calibration = camera.calibration(profiles.active.id);
  if (!calibration || !fitsFrame(calibration, camera.size.width, camera.size.height)) return;
  const h = bedToImage(calibration);
  if (!h) return;
  warp ??= new CameraWarp();
  // A frozen frame keeps the last picture; the warp canvas holds it.
  if (!camera.frozen || warp.canvas.width <= 1) {
    if (!warp.render(camera.video, h, bed.width, bed.height, camera.size)) return;
  }
  ctx.save();
  ctx.globalAlpha = camera.opacity;
  ctx.transform(...bedToScreenMatrix(view, bed));
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(warp.canvas, 0, 0, bed.width, bed.height);
  ctx.restore();
}
