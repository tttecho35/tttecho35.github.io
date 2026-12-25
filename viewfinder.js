// The shutter and preview must work even if a hidden video element delivers
// no requestVideoFrameCallback events, or its media clock is quantized.
export function createViewfinder(
  video,
  { active, render, pending, retry, failed },
) {
  let generation = 0,
    raf,
    watch;
  function pause() {
    generation++;
    cancelAnimationFrame(raf);
    clearInterval(watch);
    retry(false);
  }
  function run() {
    pause();
    const token = generation;
    const valid = () => generation === token && active();
    const camera = video.srcObject?.getVideoTracks()[0];
    if (!camera || !valid()) return;
    const playable = () =>
      camera.enabled &&
      !camera.muted &&
      !video.paused &&
      video.readyState >= 2 &&
      video.videoWidth > 0;
    let lastPaint = -Infinity,
      unavailableSince = null,
      lastPlay = -Infinity;
    let lastTime = video.currentTime,
      lastProgress = performance.now(),
      nudged = false;
    let errorSince = null;
    function play() {
      lastPlay = performance.now();
      video.play().catch(() => {
        if (valid() && video.paused) retry(true);
      });
    }
    function frame(now) {
      if (!valid()) return;
      if (playable() && now - lastPaint >= 30) {
        lastPaint = now;
        try {
          render();
          errorSince = null;
          unavailableSince = null;
          retry(false);
        } catch (error) {
          // A single bad texture upload during camera startup is recoverable.
          errorSince ??= now;
          if (now - errorSince > 1600) {
            pause();
            failed(error);
            return;
          }
        }
      }
      raf = requestAnimationFrame(frame);
    }
    // Only playback state drives recovery. In particular a missing frame
    // notification never detaches the video, stops a track, or reopens it.
    function check() {
      if (!valid()) return;
      const now = performance.now();
      if (playable()) {
        unavailableSince = null;
        if (video.currentTime !== lastTime) {
          lastTime = video.currentTime;
          lastProgress = now;
          nudged = false;
        } else if (!nudged && now - lastProgress > 1500) {
          nudged = true;
          play();
        }
        return;
      }
      unavailableSince ??= now;
      const elapsed = now - unavailableSince;
      if (elapsed > 350) pending();
      if (elapsed > 2000) retry(true);
      if (now - lastPlay >= 700 && elapsed < 2400) play();
    }
    if (video.paused) play();
    raf = requestAnimationFrame(frame);
    watch = setInterval(check, 300);
  }
  return { run, pause };
}
