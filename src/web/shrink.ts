/**
 * Make a small 360p copy of a video for playback on the phone after the original is safely on
 * Drive. Plays the video once, in real time, into a canvas and recorder, so it only runs while the
 * app is open and idle. The original is never changed.
 */
export async function shrinkVideo(original: Blob, shouldStop: () => boolean): Promise<Blob | null> {
  const types = ['video/mp4;codecs=avc1,mp4a', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'];
  const mimeType = types.find((t) => MediaRecorder.isTypeSupported?.(t));
  const canvas = document.createElement('canvas');
  if (!('captureStream' in canvas)) return null;

  const url = URL.createObjectURL(original);
  const video = document.createElement('video');
  video.src = url;
  video.playsInline = true;
  video.preload = 'auto';
  const ctx = new AudioContext();
  try {
    await new Promise<void>((res, rej) => {
      video.onloadedmetadata = () => res();
      video.onerror = () => rej(new Error('cannot read video'));
    });
    const scale = 360 / Math.min(video.videoWidth || 640, video.videoHeight || 360);
    canvas.width = Math.round(((video.videoWidth || 640) * Math.min(1, scale)) / 2) * 2;
    canvas.height = Math.round(((video.videoHeight || 360) * Math.min(1, scale)) / 2) * 2;
    const g = canvas.getContext('2d')!;
    const stream = (canvas as HTMLCanvasElement).captureStream(30);
    // Sound goes through Web Audio into the recording only; nothing plays out loud.
    const src = ctx.createMediaElementSource(video);
    const dest = ctx.createMediaStreamDestination();
    src.connect(dest);
    for (const t of dest.stream.getAudioTracks()) stream.addTrack(t);

    const rec = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), videoBitsPerSecond: 700_000, audioBitsPerSecond: 64_000 });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const stopped = new Promise<void>((r) => (rec.onstop = () => r()));
    let raf = 0;
    const draw = () => {
      g.drawImage(video, 0, 0, canvas.width, canvas.height);
      raf = requestAnimationFrame(draw);
    };
    await ctx.resume();
    rec.start(1000);
    await video.play();
    draw();
    const result = await new Promise<'done' | 'stopped'>((res) => {
      video.onended = () => res('done');
      const t = setInterval(() => {
        if (shouldStop()) {
          clearInterval(t);
          res('stopped');
        }
      }, 500);
      video.addEventListener('ended', () => clearInterval(t));
    });
    cancelAnimationFrame(raf);
    rec.stop();
    await stopped;
    video.pause();
    if (result === 'stopped') return null;
    return new Blob(chunks, { type: (rec.mimeType || mimeType || 'video/mp4').split(';')[0] });
  } catch (err) {
    console.warn('could not make a small copy', err);
    return null;
  } finally {
    URL.revokeObjectURL(url);
    void ctx.close();
  }
}
