<script lang="ts">
  import Dialog from '$lib/ui/Dialog.svelte';
  import { toast } from '$lib/ui/toasts.svelte';
  import type { Vec2 } from 'libopenlaser/geometry';
  import { DEFAULT_IMAGE_POINTS, fitsFrame, isConvexQuad } from '../lib/camera-calibration';
  import { cameraMarkPoints, parkHead } from '../camera-marks';
  import { machine } from '../state/machine.svelte';
  import { camera } from '../state/camera.svelte';
  import { profiles } from '../state/profiles.svelte';

  /**
   * Lines the camera up with the bed: a still of the burned marks, with four numbered points to
   * drag onto the crosses. A loupe magnifies the spot under the point being dragged.
   */
  let { open = $bindable() }: { open: boolean } = $props();

  const LOUPE = 160;
  const ZOOM = 4;

  let still = $state<HTMLCanvasElement | null>(null);
  let loupe = $state<HTMLCanvasElement | null>(null);
  let box = $state<HTMLDivElement | null>(null);
  let points = $state<Vec2[]>([...DEFAULT_IMAGE_POINTS]);
  let dragging = $state<number | null>(null);
  let size = $state<{ width: number; height: number } | null>(null);

  const valid = $derived(isConvexQuad(points));

  $effect(() => {
    if (open && still) capture(true);
  });

  /** Copies the current frame. On opening, starts from the saved alignment when it fits. */
  function capture(first: boolean) {
    const video = camera.video;
    if (!still || !video || !camera.size) return;
    const { width, height } = camera.size;
    still.width = width;
    still.height = height;
    still.getContext('2d')?.drawImage(video, 0, 0, width, height);
    size = { width, height };
    if (first) {
      const saved = camera.calibration(profiles.active.id);
      points =
        saved && fitsFrame(saved, width, height)
          ? saved.image.map((p) => ({ ...p }))
          : [...DEFAULT_IMAGE_POINTS];
    }
  }

  function toImage(e: PointerEvent): Vec2 {
    const r = box!.getBoundingClientRect();
    return {
      x: Math.min(Math.max((e.clientX - r.left) / r.width, 0), 1),
      y: Math.min(Math.max((e.clientY - r.top) / r.height, 0), 1),
    };
  }

  function down(e: PointerEvent, k: number) {
    dragging = k;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    drawLoupe();
  }

  function move(e: PointerEvent) {
    if (dragging === null) return;
    points[dragging] = toImage(e);
    drawLoupe();
  }

  function up() {
    dragging = null;
  }

  /** Arrow keys nudge the focused point by one camera pixel (Shift: ten). */
  function key(e: KeyboardEvent, k: number) {
    const step = (e.shiftKey ? 10 : 1) / (size?.width ?? 1000);
    const stepY = (e.shiftKey ? 10 : 1) / (size?.height ?? 1000);
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -stepY], ArrowDown: [0, stepY] }[
      e.key
    ];
    if (!d) return;
    e.preventDefault();
    points[k] = {
      x: Math.min(Math.max(points[k].x + d[0], 0), 1),
      y: Math.min(Math.max(points[k].y + d[1], 0), 1),
    };
  }

  function drawLoupe() {
    const ctx = loupe?.getContext('2d');
    if (!ctx || !still || !size || dragging === null) return;
    const p = points[dragging];
    const span = LOUPE / ZOOM;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, LOUPE, LOUPE);
    ctx.drawImage(
      still,
      p.x * size.width - span / 2,
      p.y * size.height - span / 2,
      span,
      span,
      0,
      0,
      LOUPE,
      LOUPE,
    );
    ctx.strokeStyle = getComputedStyle(loupe!).borderColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(LOUPE / 2, 0);
    ctx.lineTo(LOUPE / 2, LOUPE);
    ctx.moveTo(0, LOUPE / 2);
    ctx.lineTo(LOUPE, LOUPE / 2);
    ctx.stroke();
  }

  function save() {
    if (!size || !valid) return;
    camera.setCalibration(profiles.active.id, {
      image: points.map((p) => ({ ...p })),
      bed: cameraMarkPoints(),
      aspect: size.width / size.height,
    });
    toast.success('Camera aligned');
    open = false;
  }
</script>

<Dialog
  bind:open
  title="Align camera"
  description="Drag each number onto the centre of its burned cross. Arrow keys nudge the selected point."
  width={960}
  testid="camera-align-dialog"
>
  {#if camera.status !== 'on'}
    <p class="muted">Turn the camera on first.</p>
  {/if}
  <div
    class="stage"
    bind:this={box}
    style:aspect-ratio={size ? `${size.width} / ${size.height}` : '16 / 9'}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
    role="presentation"
  >
    <canvas bind:this={still} class="still" data-testid="camera-still"></canvas>
    <svg class="marks" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
      <polygon
        points={points.map((p) => `${p.x},${p.y}`).join(' ')}
        class:bad={!valid}
        vector-effect="non-scaling-stroke"
      />
    </svg>
    {#each points as p, k (k)}
      <button
        type="button"
        class="point"
        class:active={dragging === k}
        style:left="{p.x * 100}%"
        style:top="{p.y * 100}%"
        aria-label="Mark {k + 1}"
        onpointerdown={(e) => down(e, k)}
        onkeydown={(e) => key(e, k)}
        data-testid="camera-point-{k + 1}"><span>{k + 1}</span></button
      >
    {/each}
    <canvas
      bind:this={loupe}
      class="loupe"
      class:shown={dragging !== null}
      class:left={dragging !== null && points[dragging].x > 0.5}
      width={LOUPE}
      height={LOUPE}
    ></canvas>
  </div>
  {#if !valid}
    <p class="warn" data-testid="camera-align-invalid">
      Two points are swapped. Go round the crosses in order 1, 2, 3, 4.
    </p>
  {/if}

  {#snippet footer()}
    <button type="button" class="btn" onclick={() => capture(false)} disabled={camera.status !== 'on'}
      >Retake</button
    >
    <button
      type="button"
      class="btn"
      disabled={!machine.connected || machine.jobActive}
      title="Moves the head to the middle of the bed with the laser off. Retake once it stops"
      onclick={parkHead}
      data-testid="camera-align-park">Park head</button
    >
    <span class="spacer"></span>
    <button type="button" class="btn" onclick={() => (open = false)}>Cancel</button>
    <button
      type="button"
      class="btn start"
      disabled={!valid || !size}
      onclick={save}
      data-testid="camera-align-save">Save</button
    >
  {/snippet}
</Dialog>

<style>
  .stage {
    position: relative;
    width: 100%;
    max-height: 70vh;
    background: var(--ol-bg);
    border-radius: var(--ol-radius-sm);
    overflow: hidden;
    touch-action: none;
  }
  .still,
  .marks {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  polygon {
    fill: none;
    stroke: var(--ol-beam);
    stroke-width: 1.5;
    stroke-dasharray: 6 4;
  }
  polygon.bad {
    stroke: var(--ol-hold);
  }
  .point {
    position: absolute;
    width: 28px;
    height: 28px;
    margin: -14px 0 0 -14px;
    padding: 0;
    border-radius: 50%;
    border: 2px solid var(--ol-beam);
    background: transparent;
    cursor: grab;
  }
  .point::before,
  .point::after {
    content: '';
    position: absolute;
    background: var(--ol-beam);
  }
  .point::before {
    left: 50%;
    top: 4px;
    bottom: 4px;
    width: 1px;
  }
  .point::after {
    top: 50%;
    left: 4px;
    right: 4px;
    height: 1px;
  }
  .point span {
    position: absolute;
    left: 22px;
    top: -20px;
    min-width: 18px;
    padding: 1px 5px;
    border-radius: var(--ol-radius-xs);
    font-size: var(--ol-fs-sm);
    font-weight: 600;
    line-height: 16px;
    color: var(--ol-bg);
    background: var(--ol-beam);
  }
  .point.active {
    cursor: grabbing;
    border-color: var(--ol-signal);
  }
  .loupe {
    position: absolute;
    top: 8px;
    right: 8px;
    width: 160px;
    height: 160px;
    border-radius: 50%;
    border: 2px solid var(--ol-beam);
    background: var(--ol-bg);
    pointer-events: none;
    display: none;
  }
  .loupe.left {
    right: auto;
    left: 8px;
  }
  .loupe.shown {
    display: block;
  }
  .muted,
  .warn {
    font-size: var(--ol-fs-sm);
    margin: 8px 0 0;
  }
  .warn {
    color: var(--ol-hold);
  }
  .spacer {
    flex: 1;
  }
</style>
