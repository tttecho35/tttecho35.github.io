// Separate cues from a local recording of camera mechanisms. Times in seconds.
const cues = {
  shutter: [0, 0.072, 0.91],
  wind: [0.408, 0.067, 0.35],
  unwind: [0.262, 0.041, 0.31],
  lock: [0.889, 0.049, 0.49],
  release: [0.71, 0.046, 0.57],
  click: [0.58, 0.108, 0.39],
  tick: [0.58, 0.029, 0.22],
  switch: [0.889, 0.047, 0.42],
};
export function createSound(enabled) {
  let context,
    buffer,
    loading,
    raw,
    version = 0,
    lastTick = 0;
  const voices = new Set();
  function preload() {
    if (!raw)
      raw = fetch("./foley.wav")
        .then((r) => {
          if (!r.ok) throw Error("foley");
          return r.arrayBuffer();
        })
        .catch(() => {
          raw = null;
          return null;
        });
    return raw;
  }
  function unlock() {
    if (!enabled() || document.hidden) return;
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    try {
      if (!context || context.state === "closed") {
        context = new Audio({ latencyHint: "interactive" });
        buffer = null;
      }
      if (context.state !== "running") context.resume().catch(() => {});
      if (!buffer && !loading)
        loading = preload()
          .then((data) => data && context.decodeAudioData(data.slice(0)))
          .then((b) => {
            buffer = b;
          })
          .catch(() => {
            raw = null;
          })
          .finally(() => {
            loading = null;
          });
    } catch {}
  }
  // Temporarily request the media route only while a sound is playing.
  let releaseTimer, previousType;
  function release() {
    clearTimeout(releaseTimer);
    try {
      if (previousType && navigator.audioSession?.type === "playback")
        navigator.audioSession.type = previousType;
    } catch {}
    previousType = null;
  }
  function mediaRoute() {
    try {
      const session = navigator.audioSession;
      if (!session) return;
      previousType ??= session.type;
      if (session.type !== "playback") session.type = "playback";
      clearTimeout(releaseTimer);
      releaseTimer = setTimeout(release, 900);
    } catch {}
  }
  function silence() {
    release();
    version++;
    for (const voice of voices)
      try {
        voice.stop();
      } catch {}
    voices.clear();
    if (context?.state === "running") context.suspend().catch(() => {});
  }
  function play(name, delay = 0) {
    if (!enabled() || document.hidden) return;
    const now = performance.now();
    if (name === "tick" && now - lastTick < 115) return;
    if (name === "tick") lastTick = now;
    if (!context || context.state !== "running" || !buffer) unlock();
    const token = version;
    function fire() {
      if (
        !enabled() ||
        token !== version ||
        document.hidden ||
        !buffer ||
        !context ||
        performance.now() - now > 180
      )
        return;
      try {
        mediaRoute();
        const [offset, length, volume] = cues[name],
          source = context.createBufferSource(),
          out = context.createGain();
        source.buffer = buffer;
        source.connect(out);
        out.connect(context.destination);
        const at =
          context.currentTime +
          Math.max(0, delay - (performance.now() - now) / 1000);
        out.gain.setValueAtTime(volume, at);
        out.gain.setValueAtTime(volume, at + length - 0.009);
        out.gain.linearRampToValueAtTime(0, at + length);
        source.onended = () => {
          voices.delete(source);
          source.disconnect();
          out.disconnect();
        };
        voices.add(source);
        source.start(at, offset, length);
      } catch {}
    }
    if (buffer) fire();
    else loading?.then(fire);
  }
  if (enabled()) preload();
  for (const event of ["pointerdown", "pointerup", "keydown", "touchend"])
    document.addEventListener(event, unlock, { passive: true, capture: true });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) silence();
  });
  return { play, silence, unlock };
}
