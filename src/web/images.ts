/** Small preview images, stored next to the original (which is never changed). */

const THUMB_MAX = 360;

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/jpeg', quality),
  );
}

function drawScaled(src: CanvasImageSource, w: number, h: number, max: number): HTMLCanvasElement {
  const scale = Math.min(1, max / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  canvas.getContext('2d')!.drawImage(src, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Full-resolution still from a live camera <video>. */
export async function grabFrame(video: HTMLVideoElement, quality = 0.92): Promise<{ blob: Blob; width: number; height: number }> {
  const width = video.videoWidth;
  const height = video.videoHeight;
  const canvas = drawScaled(video, width, height, Math.max(width, height));
  return { blob: await toJpeg(canvas, quality), width, height };
}

/** Small preview from a live <video> (video poster frame). */
export async function grabThumb(video: HTMLVideoElement): Promise<{ blob: Blob; width: number; height: number }> {
  const canvas = drawScaled(video, video.videoWidth, video.videoHeight, THUMB_MAX);
  return { blob: await toJpeg(canvas, 0.8), width: canvas.width, height: canvas.height };
}

export async function thumbFromImage(blob: Blob): Promise<{ blob: Blob; width: number; height: number }> {
  const bmp = await createImageBitmap(blob);
  const canvas = drawScaled(bmp, bmp.width, bmp.height, THUMB_MAX);
  bmp.close?.();
  return { blob: await toJpeg(canvas, 0.8), width: canvas.width, height: canvas.height };
}
