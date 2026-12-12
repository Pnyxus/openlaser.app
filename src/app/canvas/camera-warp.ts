/**
 * Straightens the camera image onto the bed with WebGL: each pixel of a bed-sized texture looks up
 * its spot in the camera frame through the alignment's perspective map. Canvas 2D only does affine
 * transforms, so the perspective step happens here and the scene draws the result like an image.
 *
 * Output pixel (column c, row r) covers bed (c, r) / pxPerMm, so row 0 is bed y = 0. Drawn through
 * the bed → screen transform it lands the right way up on every origin corner.
 */
import type { Homography } from 'libopenlaser/geometry';

/** Output resolution: fine enough to place art by eye, capped so big beds stay quick. */
export function warpSize(
  bedWidth: number,
  bedHeight: number,
): { width: number; height: number; pxPerMm: number } {
  const pxPerMm = Math.min(3, 2048 / Math.max(bedWidth, bedHeight, 1));
  return {
    width: Math.max(1, Math.round(bedWidth * pxPerMm)),
    height: Math.max(1, Math.round(bedHeight * pxPerMm)),
    pxPerMm,
  };
}

const VERTEX = `#version 300 es
in vec2 a;
void main() { gl_Position = vec4(a, 0.0, 1.0); }`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D frame;
uniform mat3 bedToImage;
uniform vec2 outSize;
uniform float pxPerMm;
out vec4 color;
void main() {
  // Row 0 of the output (its top as read back) is bed y = 0.
  vec2 bed = vec2(gl_FragCoord.x, outSize.y - gl_FragCoord.y) / pxPerMm;
  vec3 p = bedToImage * vec3(bed, 1.0);
  if (p.z <= 0.0) { color = vec4(0.0); return; }
  vec2 uv = p.xy / p.z;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) { color = vec4(0.0); return; }
  color = texture(frame, uv);
}`;

export class CameraWarp {
  readonly canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null;
  private program: WebGLProgram | null = null;
  private texture: WebGLTexture | null = null;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.gl = this.canvas.getContext('webgl2', { premultipliedAlpha: false, preserveDrawingBuffer: true });
    if (this.gl) this.setup(this.gl);
  }

  get ready(): boolean {
    return this.program !== null;
  }

  /** Renders the current frame; false when WebGL is missing or the frame is not ready. */
  render(source: TexImageSource, bedToImage: Homography, bedWidth: number, bedHeight: number): boolean {
    const gl = this.gl;
    if (!gl || !this.program) return false;
    const { width, height, pxPerMm } = warpSize(bedWidth, bedHeight);
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
    gl.viewport(0, 0, width, height);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    } catch {
      return false;
    }
    gl.useProgram(this.program);
    const h = bedToImage;
    // Column-major for GLSL.
    gl.uniformMatrix3fv(this.uniform('bedToImage'), false, [
      h[0],
      h[3],
      h[6],
      h[1],
      h[4],
      h[7],
      h[2],
      h[5],
      h[8],
    ]);
    gl.uniform2f(this.uniform('outSize'), width, height);
    gl.uniform1f(this.uniform('pxPerMm'), pxPerMm);
    gl.uniform1i(this.uniform('frame'), 0);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return true;
  }

  private uniform(name: string): WebGLUniformLocation | null {
    return this.gl && this.program ? this.gl.getUniformLocation(this.program, name) : null;
  }

  private setup(gl: WebGL2RenderingContext): void {
    const compile = (type: number, source: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, source);
      gl.compileShader(s);
      return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
    };
    const vs = compile(gl.VERTEX_SHADER, VERTEX);
    const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT);
    if (!vs || !fs) return;
    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(program, 'a');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    this.texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.program = program;
  }
}
