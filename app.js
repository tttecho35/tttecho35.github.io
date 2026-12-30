import { papers, marks, markArt, loadSignature } from "./print.js";
import { installedMode, offerInstall, showGuide } from "./guide.js";
import { transaction, read } from "./photo-store.js";
import { withGPS, coordinates } from "./location.js";
import { createSound } from "./sound.js";
import { createViewfinder } from "./viewfinder.js";
import { releases } from "./releases.js";
import { notes } from "./films.js";
import { strength, paint, films, names, minima, defaults } from "./engine.js";
const $ = (s) => document.querySelector(s),
  main = $("main"),
  v = $("video"),
  screen = $("#screen"),
  finder = $("#finder"),
  sheet = $("#sheet"),
  tools = $("#tools"),
  canvas = () => document.createElement("canvas");
const svg = (d) => '<svg viewBox="0 0 24 24"><path d="' + d + '"/></svg>';
const bolt = svg("M14 2 5 14h6l-1 8 9-12h-6z");
$("#settings").innerHTML = svg(
  "M9 3h6l1 3 3-.2 3 5-2 2 1 3-4 4-3-1-2 3-5-2v-3l-4-1-1-5 3-2V6z M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
);
$("#light").innerHTML = bolt;
const btn = (s, f, c = "") => {
  let b = document.createElement("button");
  b.className = c;
  b.textContent = s;
  b.onclick = () => Promise.resolve().then(f).catch(fail);
  return b;
};
const el = (c = "", s = "", type = "div") => {
  let e = document.createElement(type);
  e.className = c;
  e.textContent = s;
  return e;
};
function box(c, ...kids) {
  let a = el(c);
  a.append(...kids);
  return a;
}
const wait = (t) => new Promise((r) => setTimeout(r, t)),
  copy = (x) => JSON.parse(JSON.stringify(x)),
  seed = () => Math.floor(1 + Math.random() * 1000);
let timer;
function toast(s, ms = 2700) {
  $("#lampHint").classList.remove("visible");
  clearTimeout(timer);
  $("#toast").textContent = s;
  timer = setTimeout(() => ($("#toast").textContent = ""), ms);
}
function fail(e) {
  console.warn(e);
  toast(
    e.name === "QuotaExceededError"
      ? "本机空间不足，照片未保存"
      : e.message || String(e),
    4500,
  );
}
window.addEventListener("unhandledrejection", (e) => fail(e.reason));
let cfg = {
  film: 0,
  text: "",
  autoStart: true,
  sounds: true,

  profiles: {},
  textures: {},
  custom: [],
  adaptive: {},
  ratio: 0,
  mode: 0,
  mirror: true,
  animate: true,
  quality: 0,
  limit: 1,
  swipe: true,
  brightness: true,
  double: true,
  hide: true,
  remember: true,
  ...JSON.parse(localStorage.ttt35 || "{}"),
};
const sound = createSound(() => cfg.sounds);
const save = () => (localStorage.ttt35 = JSON.stringify(cfg));
const film = (i) => films[i] || cfg.custom[i - 11],
  base = (i) => film(i)?.[3]?.base ?? i,
  code = (i) => film(i)[0],
  title = (i) => code(i) + " " + film(i)[1];
const profile = (i) => [
  ...(cfg.profiles[i] || film(i)?.[3]?.p || defaults(base(i))),
];
const capacity = 5;
cfg.loaded = [...new Set(cfg.loaded ?? cfg.favs ?? [0, 1, 2, 4, 5])]
  .filter((i) => i !== 10 && film(i) && !film(i)[3]?.deleted)
  .slice(0, capacity);
delete cfg.favs;
delete cfg.blindId;
let current =
    cfg.remember && (cfg.film === 10 || cfg.loaded.includes(cfg.film))
      ? cfg.film
      : (cfg.loaded[0] ?? 10),
  p = profile(current),
  savedLight = p[1],
  front = false,
  track,
  zoom = 1,
  ready = false,
  mode = "",
  busy = false,
  sample,
  cache = [],
  temp = [],
  doubleShot,
  epoch = 0,
  quietTimer;
const ratios = ["3:4", "1:1", "9:16", "3:2", "16:9", "全屏"];
let selfieOverride = null,
  normalZoom = null;
const frameButton = $("#selfieFrame");
const override = () => front && selfieOverride !== null;
const fullFrame = () => cfg.ratio === 5 && !override();
const defaultAspect = () =>
  cfg.ratio === 5
    ? main.clientWidth / main.clientHeight
    : ratios[cfg.ratio].split(":").reduce((a, b) => a / b);
function aspect() {
  const ratio = defaultAspect();
  if (!override()) return ratio;
  const portrait =
    ratio === 1 || cfg.ratio === 5 ? 0.75 : Math.min(ratio, 1 / ratio);
  return selfieOverride ? 1 / portrait : portrait;
}
frameButton.onclick = async () => {
  if (!front || !ready || busy || changingLight) return;
  clearTimeout(focusTimer);
  tap = 0;
  const t = track,
    priorAspect = aspect(),
    wide = priorAspect <= 1,
    before = zoom,
    range = caps().zoom;
  selfieOverride =
    wide === defaultAspect() > 1 && defaultAspect() !== 1 ? null : wide;
  sound.play("switch");
  layout();
  if (wide) normalZoom = before;
  if (range && (wide ? range.min < zoom : normalZoom != null)) {
    await setZoom(wide ? range.min : normalZoom).catch(() => {});
  }
  if (t !== track) return;
  const streamRatio = v.videoWidth / v.videoHeight;
  const wider = zoom < before || streamRatio > priorAspect + 0.02;
  lampHint(!wide ? "竖幅自拍" : wider ? "横幅自拍" : "横幅裁切 · 视野未扩大");
};
function opts(id = current) {
  return {
    id,
    rollCode: code(id),
    i: base(id),
    p: id === current ? [...p] : profile(id),
    auto: base(id) !== 10 && cfg.adaptive[id] !== false,
    seed: seed(),
    flip: front && cfg.mirror,
    rot: 0,
    date: Date.now(),
    aspect: aspect(),
    printV: 3,
    paper: paperOf(cfg),
    mark: markOf(cfg),
    text: markOf(cfg) === 4 ? cfg.text : "",
    portrait: cfg.portrait,
    leak: cfg.leak && Math.random() < 0.35,
    dust: strength(cfg.textures[id]?.dust ?? cfg.dust),
    scratch: strength(cfg.textures[id]?.scratch ?? cfg.scratch),
  };
}
function within(promise, ms, message) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error(message)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}
let useSyncEncoder = false;
async function blob(c, q = 0.94, shot = false) {
  if (!shot || !useSyncEncoder) {
    try {
      const file = await within(
        new Promise((resolve) => c.toBlob(resolve, "image/jpeg", q)),
        shot ? 1600 : 12000,
        "图片编码超时",
      );
      if (file?.size) return file;
      if (!shot) throw Error("图片编码失败");
    } catch (e) {
      if (!shot) throw e;
    }
    useSyncEncoder = true;
  }
  // Reuse the original shutter frame if toBlob failed or never called back.
  const url = c.toDataURL("image/jpeg", q);
  if (!url.startsWith("data:image/jpeg;base64,"))
    throw Error("本次拍摄编码失败，请重拍");
  const raw = atob(url.slice(url.indexOf(",") + 1));
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return new Blob([bytes], { type: "image/jpeg" });
}
async function decode(b) {
  const img = new Image(),
    u = URL.createObjectURL(b);
  try {
    // A loaded still is drawable even if WebKit's decode promise never resolves.
    await within(
      new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = () => reject(Error("图片解码失败"));
        img.src = u;
      }),
      5000,
      "图片读取超时，请重试",
    );
    return img;
  } finally {
    img.onload = img.onerror = null;
    URL.revokeObjectURL(u);
  }
}
const cleanupEligible = (photo, roll) =>
  photo?.sent && !photo.fav && (roll === -1 || photo.o.id === roll);
const staleCleanup = new Error("照片状态已变化，本次未清理。请核对后再试。");
async function change(a, src, remove = false, cleanup = null) {
  await transaction(
    ["source", "info"],
    "readwrite",
    (t, abort) => {
      const m = t.objectStore("info"),
        s = t.objectStore("source");
      const erase = (key) => {
        m.delete(key);
        s.delete(key);
      };
      for (let x of a)
        if (remove) {
          if (x.src) continue;
          if (!cleanup) {
            erase(x.key);
            continue;
          }
          // Another window can favorite or re-edit a photo while the dialog is open.
          // Recheck eligibility in the same transaction as deletion, or roll back all.
          const request = m.get(x.key);
          request.onsuccess = () => {
            if (!cleanupEligible(request.result, cleanup.roll)) {
              abort(staleCleanup);
            } else erase(x.key);
          };
        } else {
          m.put(x, x.key);
          if (src) s.put(src, x.key);
        }
    },
    src ? 3500 : 12000,
  );
  // Only change records after the transaction commits. Avoid re-reading every thumbnail per shutter.
  const keys = new Set(a.map((x) => x.key));
  cache = cache.filter((x) => !keys.has(x.key));
  if (!remove) cache = [...a, ...cache].sort((x, y) => y.o.date - x.o.date);
  albumIcon();
}
const pendingPhotos = new Map();
function albumIcon() {
  const b = $("#album");
  let latest = cache[0];
  for (const x of [...pendingPhotos.values(), ...temp]) {
    if (!latest || x.o.date > latest.o.date) latest = x;
  }
  b.classList.toggle("saving", pendingPhotos.size > 0);
  b.classList.toggle(
    "unsaved",
    temp.some((x) => x.source !== "导入"),
  );
  b.style.backgroundImage = latest ? "url(" + latest.thumb + ")" : "";
  b.innerHTML = latest
    ? ""
    : `<svg aria-hidden="true" viewBox="0 0 40 40"><g transform="rotate(-12 20 20)"><rect x="6" y="5" width="23" height="28" rx="3" fill="#bf7d42" stroke="none"/><path d="M9 10v2m0 4v2m0 4v2m0 4v1" stroke="#402717"/></g><g transform="rotate(8 22 20)" stroke="none"><rect x="11" y="6" width="23" height="29" rx="3" fill="#f4e4c7"/><rect x="14" y="9" width="17" height="18" rx="1.5" fill="#353130"/><circle cx="22.5" cy="18" r="5" fill="#e9944e"/><path d="M14 19h17v8H14" fill="#65412f"/><path d="M16 21h13m-10 2h7" stroke="#e0a472" stroke-width="1"/></g></svg>`;
  b.classList.toggle("noPhoto", !latest);
}
const getSource = (x) => x.src || read("source", x.key);
function thumb(img, o) {
  let c = canvas();
  paint(img, c, o, 280);
  return c.toDataURL("image/jpeg", 0.76);
}
function record(src, img, o, source) {
  return {
    key: crypto.randomUUID(),
    o,
    source,
    w: img.width,
    h: img.height,
    size: src?.size || 0,
    thumb: thumb(img, o),
    fav: false,
    sent: false,
  };
}
function layout(paintNow = true) {
  main.classList.toggle("left", !!cfg.left);
  main.classList.toggle("white", !!cfg.white);
  const bodyColor = cfg.white ? "#f6eee1" : "#141415";
  document.documentElement.style.backgroundColor = bodyColor;
  document.body.style.backgroundColor = bodyColor;
  $('meta[name="theme-color"]').content = bodyColor;
  main.classList.toggle("bleed", fullFrame());
  frameButton.hidden = !ready || !front;
  frameButton.setAttribute(
    "aria-label",
    aspect() > 1 ? "切换竖幅自拍" : "切换横幅自拍",
  );
  frameButton.classList.toggle("wide", aspect() > 1);
  $("#grid").classList.toggle("show", !!cfg.grid);
  $("#level").style.display = cfg.level ? "block" : "none";
  // Fit the whole crop. Reserve only the controls currently on screen.
  const horizontal = matchMedia(
    "(orientation: landscape) and (max-height:600px)",
  ).matches;
  const footer = $("footer"),
    header = $("header");
  const available =
    main.clientHeight -
    header.offsetHeight -
    parseFloat(getComputedStyle(footer).paddingBottom);
  const deckHeight = mode ? 78 : 134;
  const w = horizontal
    ? main.clientWidth -
      header.offsetWidth -
      footer.offsetWidth -
      parseFloat(getComputedStyle(main).paddingLeft) -
      parseFloat(getComputedStyle(main).paddingRight)
    : main.clientWidth;
  const h = horizontal
    ? main.clientHeight
    : Math.max(1, available - deckHeight - tools.offsetHeight);
  const width = Math.min(w, h * aspect());
  finder.style.width = fullFrame() ? "100%" : width + "px";
  finder.style.height = fullFrame() ? "100%" : width / aspect() + "px";
  $("#surprise").setAttribute("aria-checked", String(!!cfg.blind));
  const filmLabel = cfg.blind ? "随机" : code(current);
  const name = cfg.roll
    ? (cfg.count || 0) + "/" + cfg.roll
    : cfg.blind
      ? "盲盒"
      : film(current)[1];
  $("#filmCode").textContent = filmLabel;
  $("#filmName").textContent = name;
  $("#film").setAttribute(
    "aria-label",
    "切换胶卷，当前" + filmLabel + " " + name,
  );
  $("#film").setAttribute("aria-expanded", String(mode === "strip"));
  $("#film").style.setProperty(
    "--ink",
    cfg.blind
      ? "#ffb34e"
      : [
          "#9bd8ab",
          "#ffd369",
          "#a6d7ed",
          "#f494c3",
          "#e0dbd3",
          "#97b9ff",
          "#ffa67d",
          "#eceaca",
          "#8bcdc8",
          "#ff976f",
        ][base(current)] || "#efc489",
  );
  lightStatus();
  if (paintNow) draw();
  wake();
}
function wake() {
  clearTimeout(quietTimer);
  main.classList.remove("quiet");
  if (
    fullFrame() &&
    cfg.hide &&
    !mode &&
    ready &&
    sheet.hidden &&
    !document.hidden
  )
    quietTimer = setTimeout(() => main.classList.add("quiet"), 2000);
}
main.addEventListener("pointerdown", wake, true);
function draw() {
  if (
    !ready ||
    v.readyState < 2 ||
    !v.videoWidth ||
    track?.muted ||
    document.hidden ||
    v.paused ||
    !sheet.hidden
  )
    return;
  let o = opts(cfg.blind ? 10 : current);
  if (cfg.blind)
    Object.assign(o, {
      p: defaults(10),
      auto: false,
      portrait: false,
      dust: false,
      scratch: false,
    });
  o.seed = 12;
  o.leak = false;
  paint(v, screen, o, 1200, true);
  finder.classList.remove("connecting");
  if ($("#snap").disabled) $("#snap").disabled = false;
}
const preview = createViewfinder(v, {
  active: () => ready && !document.hidden && sheet.hidden,
  render: draw,
  pending: () => {
    if ($("#resumePreview").hidden) finder.classList.add("connecting");
    $("#snap").disabled = true;
  },
  retry: (show) => {
    const button = $("#resumePreview");
    if (button.hidden === show) button.hidden = !show;
    if (show) finder.classList.remove("connecting");
  },
  failed: (error) => {
    stop();
    gate(error.message || "取景已中断，请重新开启");
  },
});
function stop() {
  clearTimeout(focusTimer);
  nativeFlash = false;
  nativeOff = false;
  flashMode = "off";
  lightStatus();
  epoch++;
  ready = false;
  frameButton.hidden = true;
  preview.pause();
  v.srcObject?.getTracks().forEach((t) => t.stop());
  v.srcObject = null;
  track = null;
}
function gate(msg) {
  finder.classList.remove("connecting");
  $("#snap").disabled = false;
  screen.getContext("2d").clearRect(0, 0, screen.width, screen.height);
  $("#gate").hidden = false;
  $("#enable").disabled = false;
  $("#enable").textContent = "开启相机";
  $("#hint").textContent = msg;
  draw();
}
function caps() {
  return track?.getCapabilities?.() || {};
}
let writing = false,
  target;
async function setZoom(z) {
  if (busy || changingLight) return;
  let a = caps().zoom;
  if (!a || !track) {
    toast("当前相机未开放变焦");
    return;
  }
  target = Math.min(a.max, Math.max(a.min, z));
  if (writing) return;
  writing = true;
  try {
    while (target != null && track) {
      let val = target,
        t = track;
      target = null;
      await t.applyConstraints({
        advanced: [
          { zoom: val, ...(t.getSettings().torch ? { torch: true } : {}) },
        ],
      });
      if (t !== track) break;
      zoom = t.getSettings().zoom ?? val;
      zoomBar();
    }
  } finally {
    writing = false;
  }
}
const zoomRow = $("#zoom");
let dial = null;
function zoomBar() {
  if (dial?.moved) return;
  const a = caps().zoom;
  let list = a
    ? [0.5, 1, 2, 3].filter((z) => z >= a.min && z <= a.max).slice(0, 3)
    : ready
      ? [1]
      : [0.5, 1, 2];
  if (!list.includes(zoom)) {
    if (list.length < 3) list.push(zoom);
    list.sort((a, b) => a - b);
  }
  const custom = !list.includes(zoom);
  zoomRow.classList.toggle("customZoom", custom);
  $("#magnification").textContent = zoom.toFixed(1) + "×";
  zoomRow.replaceChildren(
    ...list.map((z) => {
      const b = btn(
        +z.toFixed(1),
        () => {
          if (z !== zoom) sound.play("tick");
          return setZoom(z);
        },
        zoom === z ? "on" : "",
      );
      b.dataset.zoom = z;
      b.setAttribute("aria-label", z.toFixed(1) + " 倍");
      return b;
    }),
  );
}
zoomRow.onpointerdown = (e) => {
  if (!e.isPrimary || !caps().zoom || !ready || busy) return;
  const b = e.target.closest("button");
  if (!b) return;
  dial = {
    id: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    start: zoom,
  };
  b.setPointerCapture(e.pointerId);
};
zoomRow.onpointermove = (e) => {
  if (dial?.id !== e.pointerId) return;
  const dx = e.clientX - dial.x,
    dy = dial.y - e.clientY;
  if (!dial.moved && Math.hypot(dx, dy) < 7) return;
  dial.moved = true;
  const a = caps().zoom;
  if (!a) return;
  const delta =
    Math.abs(dx) > Math.abs(dy) * 0.45
      ? Math.sign(dx) * Math.hypot(dx, dy * 0.65)
      : dy;
  const next = Math.min(a.max, Math.max(a.min, dial.start * 2 ** (delta / 84)));
  const step = a.step > 0 ? a.step : 0.01;
  const z = Math.min(
    a.max,
    Math.max(
      a.min,
      +(a.min + Math.round((next - a.min) / step) * step).toFixed(4),
    ),
  );
  if (Math.floor(z * 2) !== Math.floor(zoom * 2)) sound.play("tick");
  zoomRow.classList.add("scrubbing");
  $("#magnification").textContent = z.toFixed(1) + "×";
  setZoom(z).catch(fail);
};
function releaseDial(e) {
  if (dial?.id !== e.pointerId) return;
  const moved = dial.moved;
  dial = null;
  zoomRow.classList.remove("scrubbing");
  if (moved) zoomBar();
}
zoomRow.onpointerup =
  zoomRow.onpointercancel =
  zoomRow.onlostpointercapture =
    releaseDial;
let opening = -1;
async function start(restoreZoom = false) {
  if (document.hidden || !sheet.hidden || opening === epoch) return;
  const preferred = restoreZoom ? zoom : 1;
  finder.classList.add("connecting");
  $("#snap").disabled = true;
  stop();
  let n = epoch;
  opening = n;
  $("#enable").textContent = "正在连接…";
  $("#enable").disabled = true;
  try {
    if (!navigator.mediaDevices?.getUserMedia)
      throw Error("请在 Safari 中使用 HTTPS 打开");
    let stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: front ? "user" : "environment" },
        width: { ideal: 2560 },
        height: { ideal: 1920 },
        frameRate: { ideal: 30 },
      },
      audio: false,
    });
    if (n !== epoch) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    track = stream.getVideoTracks()[0];
    const facing = track.getSettings().facingMode;
    if (facing) front = facing === "user";
    if (
      front &&
      caps().resizeMode?.includes("none") &&
      caps().aspectRatio?.min <= 1 &&
      caps().aspectRatio.max >= 1
    ) {
      // Prefer an uncropped, near-square sensor feed when the browser offers one.
      // A software square crop would discard useful pixels from portrait cameras.
      await track
        .applyConstraints({
          width: { ideal: 2560 },
          height: { ideal: 2560 },
          aspectRatio: { ideal: 1 },
          resizeMode: { exact: "none" },
          frameRate: { ideal: 30 },
        })
        .catch(() => {});
      if (n !== epoch) return;
    }
    if (window.ImageCapture && ImageCapture.prototype.takePhoto)
      probeFlash(track);
    track.onended = () => {
      if (epoch === n) {
        stop();
        gate("相机已中断，请重新开启");
      }
    };
    v.srcObject = stream;
    await Promise.race([
      v.play(),
      wait(3500).then(() => {
        throw Error("相机启动超时，请轻点重试");
      }),
    ]);
    if (n !== epoch) return;
    if (caps().zoom && track.getSettings().zoom !== preferred)
      await setZoom(preferred).catch(() => {});
    if (n !== epoch) return;
    opening = -1;
    $("#enable").disabled = false;
    ready = true;
    zoom = track.getSettings().zoom || 1;
    $("#gate").hidden = true;
    zoomBar();
    layout(false);
    preview.run();
    if (cfg.level) orientation();
    requestLocation();
    if (!cfg.taught) {
      toast(
        "左右滑动换卷 · 长按胶片调参 · 双击翻转",
        cfg.ratio === 5 ? 1750 : 3300,
      );
      cfg.taught = true;
      save();
    }
  } catch (e) {
    if (n === epoch) {
      stop();
      gate(
        e.name === "NotAllowedError"
          ? "未获相机权限，可在 Safari 网站设置中允许或直接导入"
          : e.message,
      );
    }
  }
}
$("#enable").onclick = () => start();
$("#resumePreview").onclick = async () => {
  if (!ready || track?.readyState !== "live") return start(true);
  // Explicit tap can restart playback even when automatic play is blocked.
  const session = epoch;
  try {
    await Promise.race([v.play(), wait(650)]);
  } catch {}
  if (session !== epoch || document.hidden || !sheet.hidden) return;
  if (v.paused || track.muted || v.readyState < 2) return start(true);
  preview.run();
};
let flashMode = "off",
  nativeFlash = false,
  nativeOff = false,
  changingLight = false,
  focusTimer;
const torchAvailable = () => {
  const t = caps().torch;
  return t === true || t?.includes?.(true);
};
const lampNames = { off: "关闭", pulse: "快门闪光", torch: "常亮" };
function lightStatus() {
  const b = $("#light");
  if (b.dataset.mode !== flashMode)
    b.innerHTML =
      flashMode === "torch"
        ? svg("M8 3h8l1 6-3 4v8h-4v-8L7 9zM7 8h10M10 17h4M4 4l-2-2m18 2 2-2")
        : bolt;
  b.dataset.mode = flashMode;
  b.classList.toggle("on", flashMode !== "off");
  b.setAttribute("aria-label", "补光灯 · " + lampNames[flashMode]);
}
async function probeFlash(t) {
  try {
    const available = await new ImageCapture(t).getPhotoCapabilities();
    if (t === track) {
      nativeFlash = !!available.fillLightMode?.includes("flash");
      nativeOff = !!available.fillLightMode?.includes("off");
    }
  } catch {}
}
async function torch(t, on) {
  if (t !== track || t.readyState !== "live") return;
  const args = { torch: on };
  if (caps().zoom) args.zoom = zoom;
  await within(t.applyConstraints({ advanced: [args] }), 1200, "补光超时");
  if (on && t === track && t.getSettings().torch === false) {
    await wait(80);
    if (t === track && t.getSettings().torch === false)
      throw Error("未能打开补光灯");
  }
}
async function turnOff(t) {
  if (t !== track) return;
  try {
    await torch(t, false);
    if (t === track && t.getSettings().torch === true) {
      await wait(90);
      await torch(t, false);
      if (t === track && t.getSettings().torch === true) throw Error();
    }
  } catch {
    if (t === track) {
      stop();
      gate("补光灯未正常关闭，已停止相机，请重新开启");
    }
  }
}
let lightTimer;
function lampHint(msg) {
  clearTimeout(timer);
  $("#toast").textContent = "";
  const hint = $("#lampHint");
  clearTimeout(lightTimer);
  hint.textContent = msg;
  hint.classList.add("visible");
  lightTimer = setTimeout(() => hint.classList.remove("visible"), 1300);
}
$("#light").onclick = async () => {
  if (busy || changingLight) return;
  if (!ready) return toast("请先开启相机");
  const t = track,
    canTorch = torchAvailable();
  if (!canTorch && !nativeFlash) return lampHint("此镜头不支持补光");
  const next =
    flashMode === "off"
      ? "pulse"
      : flashMode === "pulse" && canTorch
        ? "torch"
        : "off";
  changingLight = true;
  try {
    if (next === "torch") await torch(t, true);
    else if (flashMode === "torch" || t.getSettings().torch) await turnOff(t);
    if (t !== track) return;
    flashMode = next;
    sound.play("click");
    lightStatus();
    lampHint(
      next === "pulse" && !nativeFlash
        ? "快门短亮"
        : next === "off"
          ? "闪光已关"
          : "补光 · " + lampNames[next],
    );
  } catch {
    await turnOff(t);
    flashMode = "off";
    lightStatus();
    lampHint("补光未响应");
  } finally {
    changingLight = false;
  }
};
// Sample independently of the video frame notification API, like the preview.
function videoFrame() {
  return wait(36);
}
// Never combine torch with takePhoto. Some devices turn the LED off while
// switching from the video pipeline to stills, or meter again before exposure.
async function litCapture(t) {
  const meter = canvas(),
    best = canvas();
  meter.width = 24;
  meter.height = 18;
  const ctx = meter.getContext("2d", { willReadFrequently: true });
  const bestCtx = best.getContext("2d", { alpha: false });
  let off,
    transferred = false,
    timer,
    peak = -Infinity,
    latest = -Infinity;
  const end = () => (off ??= turnOff(t));
  function score() {
    ctx.drawImage(v, 0, 0, 24, 18);
    const rgba = ctx.getImageData(0, 0, 24, 18).data;
    let sum = 0,
      weight = 0;
    for (let i = 0; i < 432; i++) {
      const x = i % 24,
        y = (i / 24) | 0;
      const k = x >= 6 && x < 18 && y >= 4 && y < 14 ? 3 : 1;
      const lum =
        (rgba[4 * i] * 3 + rgba[4 * i + 1] * 6 + rgba[4 * i + 2]) / 10;
      sum += k * (lum > 238 ? 238 - (lum - 238) * 2 : lum);
      weight += k;
    }
    return sum / weight;
  }
  try {
    const dark = score();
    timer = setTimeout(end, 620);
    await torch(t, true);
    if (t !== track || document.hidden) return;
    if (off) throw Error("补光超时");
    const start = performance.now();
    best.width = v.videoWidth;
    best.height = v.videoHeight;
    const threshold = Math.min(9, Math.max(3, dark * 0.05));
    let lit = 0;
    for (let i = 0; i < 8 && performance.now() - start < 260; i++) {
      await videoFrame();
      if (t !== track || document.hidden || off) break;
      if (v.readyState < 2 || t.muted || v.paused) continue;
      latest = score();
      if (latest >= dark + threshold) lit++;
      // Prefer a newer equivalent frame to avoid stale pre-light frames.
      if (latest >= peak - 0.7) {
        bestCtx.drawImage(v, 0, 0, best.width, best.height);
        peak = Math.max(peak, latest);
      }
      const ms = performance.now() - start;
      if (
        (lit >= 2 && ms >= 52) ||
        (lit && peak - latest > threshold) ||
        (!lit && i >= 4 && ms >= 150)
      )
        break;
    }
    if (t !== track || document.hidden) return;
    if (!Number.isFinite(peak)) throw Error("没有收到画面");
    expose();
    await end();
    transferred = true;
    return { img: best, source: "快门短亮 · 取景帧" };
  } catch {
    if (t === track) {
      flashMode = "off";
      toast("未取得补光画面，请重新拍摄");
    }
  } finally {
    clearTimeout(timer);
    await end();
    if (!transferred) best.width = best.height = 1;
  }
}
function expose() {
  sound.play("shutter");
  if (!cfg.animate || lessMotion.matches) return;
  motion(
    $("#curtain"),
    [
      { opacity: 0, transform: "scaleY(0)" },
      { opacity: 0.83, transform: "scaleY(1)", offset: 0.24 },
      { opacity: 0, transform: "scaleY(1)" },
    ],
    160,
  );
  motion(
    $("#snap"),
    [{ scale: ".94" }, { scale: "1.024", offset: 0.6 }, { scale: "1" }],
    205,
  );
}
async function captureFrame(t) {
  const pulse = flashMode === "pulse";
  if (pulse && !nativeFlash) return litCapture(t);
  if (window.ImageCapture?.prototype.takePhoto) {
    try {
      const camera = new ImageCapture(t);
      const options = pulse
        ? { fillLightMode: "flash" }
        : nativeOff && flashMode === "off"
          ? { fillLightMode: "off" }
          : undefined;
      if (!pulse) expose();
      const captured = options ? camera.takePhoto(options) : camera.takePhoto();
      const result = await Promise.race([captured, wait(pulse ? 3000 : 1800)]);
      if (result && track === t) {
        if (pulse) expose();
        return { src: result, source: pulse ? "静态拍摄 · 闪光" : "静态拍摄" };
      }
    } catch {}
  } else if (!pulse) expose();
  if (t !== track) return;
  if (pulse) {
    flashMode = "off";
    toast("闪光拍摄未响应，已关闭闪光，请重拍");
    return;
  }
  if (v.paused || v.readyState < 2 || !v.videoWidth) {
    toast("取景恢复中，请稍后再拍");
    return;
  }
  const c = canvas();
  c.width = v.videoWidth;
  c.height = v.videoHeight;
  c.getContext("2d").drawImage(v, 0, 0);
  return { img: c, source: "取景截帧" };
}
function focusMode() {
  if (!navigator.mediaDevices?.getSupportedConstraints?.().pointsOfInterest)
    return;
  const modes = caps().focusMode;
  return ["single-shot", "continuous"].find((m) => modes?.includes(m));
}
async function focusAt(t, x, y) {
  const focus = focusMode();
  if (
    !focus ||
    !ready ||
    t !== track ||
    !sheet.hidden ||
    busy ||
    !v.videoHeight
  )
    return;
  const rect = screen.getBoundingClientRect(),
    ratio = aspect() / (v.videoWidth / v.videoHeight);
  const dx = (x - rect.left) / rect.width - 0.5,
    dy = (y - rect.top) / rect.height - 0.5;
  const point = {
    x: 0.5 + dx * Math.min(1, ratio) * (front && cfg.mirror ? -1 : 1),
    y: 0.5 + dy * Math.min(1, 1 / ratio),
  };
  try {
    await t.applyConstraints({
      advanced: [
        {
          pointsOfInterest: [point],
          focusMode: focus,
          ...(caps().zoom ? { zoom } : {}),
          ...(flashMode === "torch" ? { torch: true } : {}),
        },
      ],
    });
    const actual = t.getSettings().pointsOfInterest?.[0];
    if (
      t === track &&
      actual &&
      Math.hypot(actual.x - point.x, actual.y - point.y) < 0.03
    ) {
      const marker = el("focusPoint");
      marker.style.left = (dx + 0.5) * 100 + "%";
      marker.style.top = (dy + 0.5) * 100 + "%";
      finder.append(marker);
      setTimeout(() => marker.remove(), 650);
    }
  } catch {}
}
// Suspend delivery immediately. Reuse the same disabled track on a short app switch.
let resume = false,
  suspendedAt = 0,
  releasePaused,
  restoreId = 0;
async function restoreCamera() {
  if (document.hidden || !sheet.hidden || !resume) return;
  resume = false;
  clearTimeout(releasePaused);
  const t = track,
    serial = ++restoreId;
  if (
    t?.readyState === "live" &&
    v.srcObject &&
    Date.now() - suspendedAt < 90000
  ) {
    t.enabled = true;
    ready = true;
    $("#gate").hidden = true;
    $("#enable").disabled = false;
    layout(false);
    preview.run();
    return;
  }
  if (serial !== restoreId || document.hidden || !sheet.hidden) return;
  stop();
  let allowed = false;
  try {
    allowed =
      (await navigator.permissions.query({ name: "camera" })).state ===
      "granted";
  } catch {}
  if (
    serial !== restoreId ||
    document.hidden ||
    !sheet.hidden ||
    ready ||
    opening === epoch
  )
    return;
  if (allowed) start(true);
  else gate("相机已暂停，轻点继续取景");
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    restoreCamera();
    return;
  }
  restoreId++;
  clearTimeout(releasePaused);
  clearTimeout(focusTimer);
  resume =
    cfg.autoStart && sheet.hidden && (ready || $("#enable").disabled || resume);
  if (!sheet.hidden && !cfg.autoStart) backCamera = false;
  if (resume) finder.classList.add("connecting");
  if (
    resume &&
    ready &&
    track?.readyState === "live" &&
    !busy &&
    !changingLight &&
    flashMode !== "torch" &&
    !track.getSettings().torch
  ) {
    suspendedAt = Date.now();
    preview.pause();
    track.enabled = false;
    v.pause();
    $("#snap").disabled = true;
    releasePaused = setTimeout(() => {
      if (document.hidden && track && !track.enabled) stop();
    }, 90000);
  } else {
    stop();
    if (!resume && sheet.hidden) gate("轻点开启相机，或直接浏览照片");
  }
});
window.addEventListener("pagehide", () => {
  restoreId++;
  clearTimeout(releasePaused);
  stop();
});
window.addEventListener("pageshow", (e) => {
  if (e.persisted && sheet.hidden && !ready) {
    if (cfg.autoStart && cfg.taught) {
      resume = true;
      restoreCamera();
    } else gate("轻点开启相机");
  }
});
function fitCamera() {
  if (main.querySelector(".letterDialog[open]")) return;
  const view = window.visualViewport;
  if (view) main.style.setProperty("--preview-height", view.height + "px");
  if (installedMode()) main.style.removeProperty("height");
  else if (view && Math.abs(view.scale - 1) < 0.01)
    main.style.height = view.height + "px";
  requestAnimationFrame(layout);
}
window.onresize = fitCamera;
window.visualViewport?.addEventListener("resize", fitCamera);
window.addEventListener("pageshow", fitCamera);
for (const type of ["gesturestart", "gesturechange", "touchmove"])
  document.addEventListener(
    type,
    (e) => {
      if (
        e.cancelable &&
        (type !== "touchmove" ||
          e.touches.length > 1 ||
          !e.target.closest("#sheet,#tools,#finder,dialog"))
      )
        e.preventDefault();
    },
    { passive: false },
  );
$("#surprise").onclick = () => {
  if (busy) return;
  cfg.blind = !cfg.blind;
  sound.play("switch");
  save();
  closeTools();
  toast(cfg.blind ? "盲盒已上卷，按快门揭晓" : "回到 " + title(current), 1500);
};
function choose(i) {
  cfg.blind = false;
  current = i;
  p = profile(i);
  savedLight = p[1];
  cfg.film = i;
  save();
  layout();
}
function remember() {
  cfg.profiles[current] = [...p];
  if (!cfg.keepLight) cfg.profiles[current][1] = savedLight;
  save();
}
const lessMotion = matchMedia("(prefers-reduced-motion: reduce)");
function motion(node, frames, duration = 300, delay = 0) {
  if (!node || lessMotion.matches || !node.animate) return;
  return node.animate(frames, {
    duration,
    delay,
    fill: "backwards",
    easing: "cubic-bezier(.21,.76,.25,1)",
  });
}
function ghost(node) {
  const rect = node.getBoundingClientRect(),
    copy = node.cloneNode(true);
  copy.setAttribute("aria-hidden", "true");
  copy.inert = true;
  Object.assign(copy.style, {
    position: "fixed",
    left: rect.left + "px",
    top: rect.top + "px",
    width: rect.width + "px",
    height: rect.height + "px",
    zIndex: 20,
    pointerEvents: "none",
    animation: "none",
    margin: 0,
  });
  document.body.append(copy);
  return copy;
}
function animateDeck(change) {
  const nodes = [$("#snap"), $("#album"), finder],
    rects = nodes.map((b) => b.getBoundingClientRect());
  change();
  nodes.forEach((b, j) => {
    const from = rects[j],
      to = b.getBoundingClientRect();
    if (!to.width || !from.width) return;
    const dx = from.left - to.left + (from.width - to.width) / 2,
      dy = from.top - to.top + (from.height - to.height) / 2;
    const tr = getComputedStyle(b).transform;
    motion(
      b,
      [
        {
          transform:
            "translate(" +
            dx +
            "px," +
            dy +
            "px) scale(" +
            from.width / to.width +
            ") " +
            (tr === "none" ? "" : tr),
        },
        { transform: tr },
      ],
      250,
    );
  });
}
function printToAlbum(thumb) {
  const b = $("#album");
  if (
    lessMotion.matches ||
    !b.offsetWidth ||
    !sheet.hidden ||
    main.classList.contains("quiet")
  )
    return;
  const dest = b.getBoundingClientRect(),
    from = finder.getBoundingClientRect();
  const photo = document.createElement("div");
  photo.className = "print";
  const dx =
    from.left +
    from.width * (cfg.left ? 0.72 : 0.28) -
    dest.left -
    dest.width / 2;
  const dy = from.bottom - dest.top - dest.height / 2 - 42;
  Object.assign(photo.style, {
    left: dest.left + "px",
    top: dest.top + "px",
    width: dest.width + "px",
    height: dest.height + "px",
    backgroundImage: "url(" + thumb + ")",
  });
  document.body.append(photo);
  const anim = motion(
    photo,
    [
      {
        opacity: 0,
        transform:
          "translate(" + dx + "px," + dy + "px) rotate(-8deg) scale(1.48)",
      },
      { opacity: 1, offset: 0.22 },
      {
        opacity: 1,
        transform: "translateY(-4px) rotate(2deg) scale(1.06)",
        offset: 0.82,
      },
      { opacity: 1, transform: "none" },
    ],
    350,
  );
  const clear = () => photo.remove();
  if (anim) anim.finished.then(clear, clear);
  else clear();
}
function animateRolls(rack, catalog, render) {
  if (lessMotion.matches) {
    render();
    return;
  }
  const old = new Map(
    [...rack.querySelectorAll("[data-id]")].map((b) => [b.dataset.id, b]),
  );
  const before = new Map(
    [...old].map(([id, b]) => [id, b.getBoundingClientRect()]),
  );
  for (const [id, b] of old)
    if (!cfg.loaded.includes(+id)) {
      const flying = ghost(b.querySelector(".can"));
      motion(
        flying,
        [
          { transform: "translateY(0)" },
          { transform: "translate(2px,-7px) rotate(5deg)", offset: 0.19 },
          {
            transform: "translate(-6px,42px) rotate(-14deg)",
            offset: 0.66,
            opacity: 0.9,
          },
          {
            transform: "translate(-14px,104px) rotate(-30deg) scale(.7)",
            opacity: 0,
          },
        ],
        350,
      ).finished.then(
        () => flying.remove(),
        () => flying.remove(),
      );
    }
  render();
  for (const b of rack.querySelectorAll("[data-id]")) {
    const id = b.dataset.id,
      to = b.getBoundingClientRect(),
      from = before.get(id);
    if (from) {
      if (from.left !== to.left)
        motion(
          b,
          [
            { transform: "translateX(" + (from.left - to.left) + "px)" },
            { transform: "translateX(0)" },
          ],
          290,
        );
    } else {
      const can = b.querySelector(".can"),
        r = can.getBoundingClientRect();
      const origin = catalog
        .querySelector('[data-source="' + id + '"] .can')
        ?.getBoundingClientRect();
      const dx = origin
        ? origin.left - r.left + (origin.width - r.width) / 2
        : 0;
      const dy = origin
        ? origin.top - r.top + (origin.height - r.height) / 2
        : 75;
      motion(
        can,
        [
          {
            opacity: 0.15,
            transform:
              "translate(" + dx + "px," + dy + "px) rotate(-16deg) scale(1.3)",
          },
          {
            opacity: 1,
            transform: "translateY(-5px) rotate(2deg)",
            offset: 0.72,
          },
          { transform: "translateY(2px)", offset: 0.87 },
          { transform: "none" },
        ],
        390,
      );
      motion(
        b,
        [
          { boxShadow: "inset 0 0 0 1px #ffb667" },
          { boxShadow: "inset 0 0 0 1px transparent" },
        ],
        340,
        180,
      );
    }
  }
}
main.addEventListener(
  "click",
  (e) => {
    if (
      mode === "strip" &&
      sheet.hidden &&
      !e.target.closest("#tools button,#finder,#film,#snap,#album,#settings")
    )
      closeTools();
  },
  true,
);

function closeTools(quiet = false) {
  const bar = tools.querySelector(".filmbar");
  const clear = () => {
    tools.replaceChildren();
    mode = "";
    layout();
  };
  if (!bar || !sheet.hidden) return clear();
  if (!quiet && !busy) sound.play("unwind");
  if (lessMotion.matches) return clear();
  const copy = ghost(bar);
  motion(
    copy,
    [
      { transform: "none" },
      {
        transform: "translateX(" + (cfg.left ? 105 : -105) + "%)",
        opacity: 0.4,
      },
    ],
    215,
  ).finished.then(
    () => copy.remove(),
    () => copy.remove(),
  );
  animateDeck(clear);
  motion(
    $("#film"),
    [
      { transform: "translateX(" + (cfg.left ? 80 : -80) + "%)", opacity: 0 },
      { transform: "none", opacity: 1 },
    ],
    220,
    75,
  );
}
function strip() {
  if (mode === "strip") return closeTools();
  sound.play("wind");
  mode = "strip";
  const list = el("strip");
  for (const i of cfg.loaded) {
    const b = btn(
      "",
      () => {
        if (current !== i || cfg.blind) sound.play("click");
        choose(i);
        markStrip();
      },
      !cfg.blind && current === i ? "on" : "",
    );
    b.setAttribute("aria-label", title(i));
    b.dataset.roll = i;
    b.append(can(i), el("", film(i)[1], "span"));
    list.append(b);
  }
  if (!cfg.loaded.length) list.append(el("empty", "尚未装入胶卷"));
  const open = btn("", () => library(), "openLibrary");
  open.setAttribute("aria-label", "打开胶卷库");
  open.innerHTML = svg("M3 7h18v14H3zM5 3h14M8 7v14M16 7v14M11 11h2M11 15h2");
  const bar = box("filmbar", list, open);
  animateDeck(() => {
    tools.replaceChildren(bar);
    markStrip();
    layout();
  });
  motion(
    bar,
    [
      { transform: "translateX(" + (cfg.left ? 102 : -102) + "%)" },
      { transform: "translateX(" + (cfg.left ? -1 : 1) + "%)", offset: 0.8 },
      { transform: "none" },
    ],
    355,
  );
}
function markStrip() {
  for (const b of tools.querySelectorAll("[data-roll]")) {
    const active = !cfg.blind && Number(b.dataset.roll) === current;
    if (active && b.getAttribute("aria-pressed") === "false")
      motion(
        b.querySelector(".can"),
        [
          { transform: "translateY(1px) rotate(-7deg)" },
          { transform: "translateY(-4px) rotate(2deg)", offset: 0.58 },
          { transform: "translateY(-1px) scale(1.05)" },
        ],
        235,
      );
    b.classList.toggle("on", active);
    b.setAttribute("aria-pressed", String(active));
  }
}
// Keep a native range for keyboard and VoiceOver, and capture the full
// control for absolute touch/mouse scrubbing (including outside the edges).
function scrub(rail, label, low, high, initial, update, format = String) {
  const input = document.createElement("input");
  input.type = "range";
  input.min = low;
  input.max = high;
  input.value = initial;
  input.setAttribute("aria-label", label);
  rail.append(input);
  let pointer = null,
    rect;
  function display() {
    const n = Number(input.value);
    rail.style.setProperty("--pos", ((n - low) / (high - low)) * 100 + "%");
    rail.dataset.v = format(n);
    input.setAttribute("aria-valuetext", format(n));
  }
  input.oninput = () => {
    display();
    update(+input.value);
  };
  function move(e) {
    if (pointer !== e.pointerId) return;
    const fraction = Math.max(
      0,
      Math.min(1, (e.clientX - rect.left) / rect.width),
    );
    const next = Math.round(low + fraction * (high - low));
    if (next !== Number(input.value)) {
      input.value = next;
      input.oninput();
    }
  }
  rail.onpointerdown = (e) => {
    if (pointer !== null || e.button !== 0) return;
    e.preventDefault();
    pointer = e.pointerId;
    rect = rail.getBoundingClientRect();
    rail.setPointerCapture(pointer);
    rail.classList.add("tracking");
    move(e);
  };
  rail.onpointermove = move;
  rail.onpointerup =
    rail.onpointercancel =
    rail.onlostpointercapture =
      (e) => {
        if (e.pointerId !== pointer) return;
        if (e.type === "pointerup") move(e);
        pointer = null;
        rail.classList.remove("tracking");
      };
  display();
  return input;
}
function textureField(data, k, label, cb) {
  const rail = el("grainRail"),
    amount = el("", "", "output"),
    line = box("textureLine", el("", label), rail, amount);
  const initial = strength(data[k]);
  function set(n) {
    amount.textContent = n || "关";

    data[k] = n;
    if (data === cfg) {
      for (const t of Object.values(cfg.textures)) delete t[k];
      save();
    }
    cb();
  }
  amount.textContent = initial || "关";
  scrub(rail, label, 0, 100, initial, set, (n) => (n ? n + "%" : "关闭"));
  return line;
}
function ruler(host, arr, cb, advanced = false) {
  let which = 0;
  function update() {
    const tab = el("tabs"),
      r = el("roller"),
      index = which;
    names.slice(0, advanced ? 15 : 6).forEach((label, j) =>
      tab.append(
        btn(
          label,
          () => {
            which = j;
            update();
          },
          index === j ? "on" : "",
        ),
      ),
    );
    const input = scrub(
      r,
      names[index],
      minima[index],
      index === 1 ? 20 : 100,
      arr[index],
      (n) => {
        if (Math.floor(arr[index] / 5) !== Math.floor(n / 5))
          sound.play("tick");
        arr[index] = n;
        cb();
      },
      (n) => (index === 1 ? (n / 10).toFixed(1) : String(n)),
    );
    r.ondblclick = () => {
      input.value = index === 0 ? 100 : 0;
      input.oninput();
    };
    host.replaceChildren(tab, r);
    tab.scrollLeft =
      tab.children[index].offsetLeft -
      host.offsetLeft -
      host.clientWidth / 2 +
      25;
  }
  update();
}
function adjust() {
  if (mode === "adjust") return closeTools();
  mode = "adjust";
  ruler(tools, p, remember);
  layout();
  toast("轻触画面收起 · 风格自动记忆", 1700);
}
function installFilmLeader(node) {
  let grab, holdTimer;
  node.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0 || busy) return;
    node.setPointerCapture(e.pointerId);
    grab = { x: e.clientX, y: e.clientY, id: e.pointerId };
    holdTimer = setTimeout(() => {
      if (!grab) return;
      grab = null;
      if (cfg.blind) return toast("关闭盲盒后可调参");
      sound.play("click");
      adjust();
    }, 450);
  };
  node.onpointermove = (e) => {
    if (grab?.id !== e.pointerId) return;
    const dx = (e.clientX - grab.x) * (cfg.left ? -1 : 1);
    if (Math.hypot(dx, e.clientY - grab.y) < 7) return;
    clearTimeout(holdTimer);
    const pull = Math.min(88, Math.max(-7, dx * 0.74));
    if (!lessMotion.matches) node.style.setProperty("--pull", pull + "px");
  };
  function release(e) {
    if (grab?.id !== e.pointerId) return;
    clearTimeout(holdTimer);
    const dx = (e.clientX - grab.x) * (cfg.left ? -1 : 1),
      dy = Math.abs(e.clientY - grab.y);
    node.style.removeProperty("--pull");
    grab = null;
    if (e.type === "pointerup" && dx >= -12 && dy < Math.max(22, Math.abs(dx)))
      strip();
  }
  node.onpointerup = node.onpointercancel = node.onlostpointercapture = release;
  node.onclick = (e) => {
    if (e.detail === 0 && !mode) strip();
  };
  node.oncontextmenu = (e) => e.preventDefault();
}
installFilmLeader($("#film"));
function installBlindSwitch(node) {
  let grab,
    ignore = false;
  node.addEventListener(
    "click",
    (e) => {
      if (ignore && e.detail) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    true,
  );
  node.onpointerdown = (e) => {
    if (!e.isPrimary || busy) return;
    ignore = false;
    grab = { id: e.pointerId, start: e.clientX };
    node.setPointerCapture(e.pointerId);
  };
  node.onpointermove = (e) => {
    if (grab?.id !== e.pointerId) return;
    const dx = e.clientX - grab.start;
    if (Math.abs(dx) < 5 && !ignore) return;
    ignore = true;
    node.style.setProperty(
      "--slide",
      Math.min(26, Math.max(0, (cfg.blind ? 26 : 0) + dx)) + "px",
    );
    node.classList.add("dragging");
  };
  function finish(e) {
    if (grab?.id !== e.pointerId) return;
    const dx = e.clientX - grab.start;
    grab = null;
    node.classList.remove("dragging");
    node.style.removeProperty("--slide");
    if (
      e.type === "pointerup" &&
      Math.abs(dx) >= 10 &&
      dx > 0 !== !!cfg.blind
    ) {
      ignore = true;
      node.onclick();
    }
  }
  node.onpointerup = node.onpointercancel = node.onlostpointercapture = finish;
}
installBlindSwitch($("#surprise"));
let points = new Map(),
  gesture,
  tap = 0;
finder.onpointerdown = (e) => {
  if (
    e.target.closest("#resumePreview,#selfieFrame") ||
    !$("#gate").hidden ||
    busy ||
    changingLight
  )
    return;
  finder.setPointerCapture(e.pointerId);
  points.set(e.pointerId, e);
  gesture = { x: e.clientX, y: e.clientY, light: p[1], z: zoom };
  if (points.size === 2) gesture.dist = distance();
};
function distance() {
  let [a, b] = points.values();
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1;
}
finder.onpointermove = (e) => {
  if (!points.has(e.pointerId)) return;
  points.set(e.pointerId, e);
  if (gesture.dist) {
    if (points.size === 2 && caps().zoom)
      setZoom((gesture.z * distance()) / gesture.dist);
    return;
  }
  let dy = gesture.y - e.clientY;
  if (
    !cfg.blind &&
    cfg.brightness &&
    Math.abs(dy) > 15 &&
    Math.abs(dy) > Math.abs(e.clientX - gesture.x)
  ) {
    p[1] = Math.min(20, Math.max(-20, gesture.light + Math.round(dy / 10)));
    toast("明暗 " + (p[1] / 10).toFixed(1), 600);
    if (mode === "adjust") adjustRefresh();
  }
};
function adjustRefresh() {
  ruler(tools, p, remember);
}
finder.onpointercancel = () => points.clear();
finder.onpointerup = (e) => {
  if (!points.delete(e.pointerId) || gesture.dist) return;
  let dx = e.clientX - gesture.x,
    dy = e.clientY - gesture.y;
  if (
    Math.abs(dx) > 45 &&
    Math.abs(dx) > Math.abs(dy) &&
    cfg.swipe &&
    !cfg.blind &&
    cfg.loaded.length
  ) {
    sound.play("click");
    let a = cfg.loaded;
    choose(
      !a.includes(current)
        ? a[dx < 0 ? 0 : a.length - 1]
        : a[(a.indexOf(current) + (dx < 0 ? 1 : -1) + a.length) % a.length],
    );
    if (mode === "strip") markStrip();
    else {
      closeTools();
      toast(title(current), 950);
    }
  } else if (Math.abs(dy) > 14) {
    if (!cfg.blind) remember();
  } else if (mode) closeTools();
  else if (Date.now() - tap < 310 && cfg.double) {
    clearTimeout(focusTimer);
    front = !front;
    normalZoom = selfieOverride = null;
    start();
    tap = 0;
  } else {
    tap = Date.now();
    const t = track;
    clearTimeout(focusTimer);
    if (focusMode())
      focusTimer = setTimeout(
        () => focusAt(t, e.clientX, e.clientY),
        cfg.double ? 315 : 0,
      );
  }
};
async function shot() {
  if (mode === "strip") closeTools(true);
  if (!ready) return start();
  if (busy || changingLight || !sheet.hidden || document.hidden) return;
  if (pendingPhotos.size >= 4) return toast("照片正在保存，请稍候", 1300);
  if (v.paused || v.readyState < 2 || track?.muted) {
    preview.run();
    toast("正在恢复取景");
    return;
  }
  busy = true;
  main.classList.add("exposing");
  try {
    const t = track,
      blind = cfg.blind,
      colors = [0, 1, 2, 3, 5, 6, 7, 8, 9],
      id = blind ? colors[Math.floor(Math.random() * colors.length)] : current,
      o = opts(id);
    if (blind) {
      o.p = defaults(id);
      o.p[1] = Math.floor(Math.random() * 5) - 2;
      o.p[4] = 8 + Math.floor(Math.random() * 31);
      o.auto = true;
      o.portrait = Math.random() < 0.5;
      o.dust = Math.random() < 0.35 ? 30 + (seed() % 46) : 0;
      o.scratch = Math.random() < 0.18 ? 25 + (seed() % 36) : 0;
      o.leak = Math.random() < 0.22;
    }
    const fix = cfg.geo ? requestLocation() : null;
    const captured = await captureFrame(t);
    if (!captured || t !== track) return;
    let { src, source } = captured;
    let img = captured.img || (await decode(src));
    // Never stall the shutter on a permission prompt or a slow GPS fix.
    if (fix && cfg.geo) {
      if (freshPosition()) o.location = position.point.slice();
      else o.locating = true;
    }
    if (cfg.multi) {
      if (!doubleShot) {
        doubleShot = img;
        toast("已拍第一张，再拍一次完成双重曝光");
        return;
      }
      let c = canvas();
      c.width = img.width;
      c.height = img.height;
      let ctx = c.getContext("2d");
      ctx.drawImage(doubleShot, 0, 0, c.width, c.height);
      ctx.globalAlpha = 0.5;
      ctx.drawImage(img, 0, 0);
      src = null;
      img = c;
      source = "双重曝光";
      doubleShot = null;
    }
    const item = record(src, img, o, source);
    // Capture owns the shutter only until the frame and its settings are frozen.
    // Encoding, storage and the optional editor must never hold the controls.
    pendingPhotos.set(item.key, item);
    const sequence = ++shotSequence;
    finishPhoto(item, src, img, fix, t, blind, cfg.mode, sequence).catch(fail);
    albumIcon();
    if (sheet.hidden && cfg.animate) printToAlbum(item.thumb);
    if (cfg.roll) {
      cfg.count = (cfg.count || 0) + 1;

      if (cfg.count >= +cfg.roll) {
        toast("整卷完成 · " + title(id));
        cfg.count = 0;
      }
      save();
    }
  } finally {
    busy = false;
    main.classList.remove("exposing");
    layout();
  }
}
let shotSequence = 0,
  storeBytes = false;
async function saveSource(item, src) {
  if (!storeBytes) {
    try {
      await change([item], src);
      return;
    } catch (error) {
      if (!["DataCloneError", "UnknownError"].includes(error.name)) throw error;
    }
  }
  // Some browser stores refuse Blob values but accept identical binary data.
  const bytes = await within(src.arrayBuffer(), 2500, "原片读取超时");
  await change([item], { bytes, type: src.type });
  storeBytes = true;
}
function refreshOpenAlbum() {
  if (!sheet.hidden && sheet.querySelector(".albumPage")) {
    const y = sheet.scrollTop;
    gallery();
    sheet.scrollTop = y;
  }
}
async function finishPhoto(item, src, img, fix, t, blind, mode, sequence) {
  const { o } = item,
    id = o.id;
  try {
    if (!src) {
      try {
        src = await blob(img, 0.98, true);
      } finally {
        img.width = img.height = 1;
      }
    }
    item.size = src.size;
    try {
      await saveSource(item, src);
    } catch (error) {
      console.warn("本机照片集写入失败", error);
      item.src = src;
      temp.unshift(item);
    }
    if (o.locating) attachFix(item, fix);
  } finally {
    pendingPhotos.delete(item.key);
    albumIcon();
    refreshOpenAlbum();
  }
  if (item.src) {
    toast("照片仅暂存，退出前请导出", 5500);
    return;
  }
  if (libraryUnavailable) loadPhotos().catch(() => {});
  if (
    sequence !== shotSequence ||
    !sheet.hidden ||
    t !== track ||
    document.hidden
  )
    return;
  if (mode === 3) {
    toast("冲洗中…", 700);
    await wait(720);
  }
  if (
    mode &&
    sequence === shotSequence &&
    sheet.hidden &&
    track === t &&
    !document.hidden
  )
    await edit(item, mode !== 2);
  else if (blind)
    toast(
      [
        title(id),
        o.dust && "灰尘",
        o.scratch && "划痕",
        o.leak && "漏光",
        cfg.roll && !cfg.count ? "整卷完成" : "已存入照片集",
      ]
        .filter(Boolean)
        .join(" · "),
      1800,
    );
  else if (!cfg.animate && (!cfg.roll || cfg.count)) toast("已存入照片集", 900);
  if (usage() > cfg.limit * 1e9) toast("已达容量提醒值，请及时导出重要照片");
}
$("#snap").onclick = () => shot().catch(fail);
const usage = () => cache.reduce((a, x) => a + x.size + x.thumb.length, 0);

let backCamera = false,
  releaseCamera;
function panel(label, back = home, action = el("", "　　"), animate = true) {
  clearTimeout(timer);
  $("#toast").textContent = "";
  albumMarker.classList.remove("visible");

  if (sheet.hidden) {
    clearTimeout(quietTimer);
    clearTimeout(focusTimer);
    main.classList.remove("quiet");
  }
  if (sheet.hidden && (ready || $("#enable").disabled)) {
    backCamera = true;
    preview.pause();
    // Never leave the lamp on under another screen. Keep only a short foreground grace period.
    if (
      !ready ||
      flashMode === "torch" ||
      changingLight ||
      track?.getSettings().torch
    )
      stop();
    else
      releaseCamera = setTimeout(() => {
        if (!sheet.hidden) stop();
      }, 10000);
  }
  sheet.hidden = false;
  if (mode === "strip") closeTools();

  sheet.scrollTop = 0;
  let pad = el("pad"),
    nav = el("", "", "nav");
  nav.append(btn("‹ 返回", back), el("", label, "b"), action);
  sheet.replaceChildren(nav, pad);
  if (animate)
    motion(
      pad,
      [
        { opacity: 0.5, transform: "translateY(8px)" },
        { opacity: 1, transform: "none" },
      ],
      185,
    );
  return pad;
}
function home() {
  clearTimeout(releaseCamera);
  const restore = backCamera;
  backCamera = false;
  const warm = ready && track?.readyState === "live" && !!v.srcObject;
  if (restore && !warm) finder.classList.add("connecting");
  sheet.hidden = true;
  // Detach old editor canvases. A late decode must never own the camera page.
  sheet.replaceChildren();
  points.clear();
  tap = 0;

  closeTools();
  if (warm) {
    layout(false);
    track.enabled = true;
    $("#snap").disabled = true;
    preview.run();
    if (cfg.level && !window.ondeviceorientation) orientation();
    if (cfg.geo && !position) requestLocation();
  } else if (restore) start(true);
  else gate("照片仅保存在本机");
}
function pick(items, value, fn) {
  let s = document.createElement("select");
  s.append(...items.map((x, i) => new Option(x, i, false, i === value)));
  s.onchange = () => fn(+s.value);
  return s;
}
function field(label, data, k, choices, cb = () => {}) {
  let input = document.createElement("input");
  const set = (value) => {
    data[k] = value;
    cb();
    if (data === cfg) save();
  };
  if (choices) input = pick(choices, data[k] || 0, set);
  else if (typeof data[k] === "string") {
    input.value = data[k];
    input.maxLength = 32;
    input.placeholder = "输入文字";
    input.oninput = () => set(input.value);
  } else {
    input.type = "checkbox";
    input.setAttribute("role", "switch");
    input.checked = !!data[k];
    input.onchange = () => set(input.checked);
  }
  input.setAttribute("aria-label", label);
  const line = el("line", label, "label");
  line.append(input);
  return line;
}
function can(i, big = false) {
  let a = el("can" + (big ? " hero" : "")),
    j = base(i) % 9;
  a.style.setProperty("--x", ([62, 338, 618][j % 3] / 678) * 100 + "%");
  a.style.setProperty(
    "--y",
    ([305, 696, 1085][Math.floor(j / 3)] / 1405) * 100 + "%",
  );
  if (base(i) === 9 || i >= 11) {
    a.style.background =
      "linear-gradient(90deg,#0009,transparent 42%,#0007)," +
      (film(i)[3]?.color || "#8c311e");
    a.textContent = code(i);
    a.style.cssText +=
      ";color:#fff6d8;display:grid;place-items:center;border-block:solid 13px #141414;font:bold 19px Georgia";
  }
  if (base(i) === 9 && i < 11) a.classList.add("wine");
  return a;
}
function filmIds() {
  return [
    0,
    1,
    2,
    3,
    4,
    5,
    6,
    7,
    8,
    9,
    ...cfg.custom.flatMap((roll, i) => (roll[3].deleted ? [] : [11 + i])),
  ];
}
// Photo records retain their original numeric ID. Remove the recipe without renumbering later rolls.
function deleteFilm(i) {
  if (
    i < 11 ||
    !confirm(
      "删除自定义胶卷「" +
        film(i)[1] +
        "」？配方将移除，已拍照片和其他胶卷不受影响。",
    )
  )
    return;
  const [id, name, , meta] = film(i);
  cfg.custom[i - 11] = [id, name, "", { base: meta.base, deleted: true }];
  delete cfg.profiles[i];
  delete cfg.adaptive[i];
  unloadFilm(i);
  library(cfg.custom.some((r) => !r[3].deleted) ? 2 : 0);
  toast("胶卷已删除，照片已保留");
}
function unloadFilm(i) {
  if (cfg.loaded.includes(i)) sound.play("release");
  cfg.loaded = cfg.loaded.filter((x) => x !== i);
  if (current === i) {
    const blind = cfg.blind;
    choose(cfg.loaded[0] ?? 10);
    cfg.blind = blind;
  }
  save();
}
// Keep editable text above the keyboard. The print and the scroll pane
// remain mounted at the same position while the native keyboard is open.
function lettering(label, initial, apply, limit = 18) {
  const dialog = el("letterDialog", "", "dialog"),
    form = el("", "", "form"),
    input = el("", "", "input"),
    cancel = btn("取消", () => dialog.close()),
    done = el("on", "完成", "button");
  cancel.type = "button";
  done.type = "submit";
  input.type = "text";
  input.autofocus = true;
  input.autocomplete = "off";
  input.enterKeyHint = "done";
  input.maxLength = limit;
  input.placeholder = label === "署名" ? "输入名字或短句" : "输入胶卷名称";
  input.value = initial;
  input.setAttribute("aria-label", label);
  dialog.setAttribute("aria-label", label);
  const validate = () => (done.disabled = !input.value.trim());
  input.oninput = validate;
  validate();
  form.append(box("letterHead", cancel, el("", label, "strong"), done), input);
  dialog.append(form);
  form.onsubmit = (e) => {
    e.preventDefault();
    if (done.disabled || !dialog.open) return;
    const text = input.value.trim();
    dialog.close();
    apply(text);
  };
  dialog.onclose = () => {
    dialog.remove();
    requestAnimationFrame(fitCamera);
  };
  main.append(dialog);
  dialog.showModal();
  input.focus({ preventScroll: true });
  input.select();
}
function newFilm() {
  const page = panel("添加胶卷", () => library());
  page.append(
    btn("导入配方链接", () => importRecipe(), "full primary"),
    el("", "以现有配方为基础新建", "h3"),
  );
  const tray = el("cabinet");
  for (const i of filmIds()) {
    const b = btn("", () => {
      lettering("新胶卷名称", (film(i)[1] + " · 自定").slice(0, 18), (name) => {
        let n = cfg.custom.length + 1;
        while (cfg.custom.some((x) => x[0] === "T" + n)) n++;
        cfg.custom.push([
          "T" + n,
          name.slice(0, 18),
          "",
          {
            base: base(i),
            p: profile(i),
            color: film(i)[3]?.color || "#844332",
          },
        ]);
        save();
        detail(10 + cfg.custom.length, 2);
      });
    });
    b.append(can(i), film(i)[1]);
    tray.append(b);
  }
  page.append(tray);
}
// Only the rack and the small loading controls capture vertical gestures.
// The rest of each card remains a native scrolling surface.
function rollGesture(b, { down, up, move }) {
  let drag,
    timer,
    suppress = false;
  b.addEventListener(
    "click",
    (e) => {
      if (suppress && e.detail) {
        e.stopImmediatePropagation();
        e.preventDefault();
      }
    },
    true,
  );
  b.oncontextmenu = (e) => e.preventDefault();
  b.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    suppress = false;
    b.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
    if (move)
      timer = setTimeout(() => {
        if (!drag) return;
        drag.sort = true;
        suppress = true;
        b.classList.add("lifting");
      }, 370);
  };
  b.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return;
    const x = e.clientX - drag.x,
      y = e.clientY - drag.y;
    if (Math.hypot(x, y) > 9) {
      clearTimeout(timer);
      suppress = true;
    }
    if (drag.sort) b.style.transform = "translateX(" + x + "px) scale(1.08)";
    else if (suppress)
      b.style.transform =
        "translateY(" +
        Math.max(up ? -20 : 0, Math.min(down ? 20 : 0, y * 0.45)) +
        "px)";
  };
  function finish(e) {
    if (drag?.id !== e.pointerId) return;
    clearTimeout(timer);
    const { x, y, sort } = drag;
    drag = null;
    b.classList.remove("lifting");
    b.style.transform = "";
    if (e.type !== "pointerup") return;
    const dy = e.clientY - y;
    if (sort) return move(e.clientX);
    if (Math.abs(dy) > 34 && Math.abs(dy) > Math.abs(e.clientX - x)) {
      suppress = true;
      (dy > 0 ? down : up)?.();
    }
  }
  b.onpointerup = b.onpointercancel = b.onlostpointercapture = finish;
}
function library(tab = 0, select) {
  const page = panel(
    select ? "选择胶卷" : "胶卷库",
    select ? () => select(null) : home,
    select ? undefined : btn("＋", newFilm, "addFilm"),
  );
  loadSample().catch(() => {});
  page.classList.add("rollPage");
  const rack = el("rack"),
    catalog = el("catalog");
  if (!select) page.append(rack);
  page.append(catalog);
  let replacing = null,
    picking = false;
  function render() {
    animateRolls(rack, catalog, drawLibrary);
  }
  function drawLibrary() {
    const scroll = catalog.scrollTop;
    rack.replaceChildren();
    catalog.replaceChildren();
    function load(i) {
      if (cfg.loaded.includes(i)) return;
      if (cfg.loaded.length === capacity) {
        replacing = i;
        render();
        return;
      }
      sound.play("lock", lessMotion.matches ? 0 : 0.22);
      cfg.loaded.push(i);
      replacing = null;
      picking = false;
      save();
      render();
    }
    function remove(i) {
      replacing = null;
      unloadFilm(i);
      render();
    }
    if (!select) {
      const slots = el("slots");
      const message =
        replacing !== null
          ? "替换为 " + film(replacing)[1]
          : picking
            ? "选择要装入的胶卷"
            : "已装入";
      rack.append(
        box(
          "rollHeading",
          el("", message),
          replacing !== null || picking
            ? btn(
                "取消",
                () => {
                  replacing = null;
                  picking = false;
                  render();
                },
                "on",
              )
            : el("capacity", cfg.loaded.length + " / " + capacity),
        ),
        slots,
      );
      for (let pos = 0; pos < capacity; pos++) {
        const i = cfg.loaded[pos];
        if (i === undefined) {
          const empty = btn(
            "＋",
            () => {
              picking = true;
              render();
            },
            "slot vacant",
          );
          empty.setAttribute("aria-label", "选择胶卷装入");
          slots.append(empty);
          continue;
        }
        const b = btn(
          "",
          () => {
            if (replacing !== null) {
              sound.play("lock", lessMotion.matches ? 0 : 0.22);
              cfg.loaded[pos] = replacing;
              if (current === i) {
                const blind = cfg.blind;
                choose(replacing);
                cfg.blind = blind;
              }
              replacing = null;
              save();
              render();
            } else detail(i, 0);
          },
          "slot" + (i === current && !cfg.blind ? " activeRoll" : ""),
        );
        b.append(can(i), el("", film(i)[1], "span"));
        b.dataset.id = i;
        b.setAttribute("aria-label", title(i));
        if (replacing === null)
          rollGesture(b, {
            down: () => remove(i),
            move: (x) => {
              const targets = [...slots.querySelectorAll(".slot:not(.vacant)")];
              const centers = targets.map((node) => {
                const r = node.getBoundingClientRect();
                return Math.abs(x - r.left - r.width / 2);
              });
              const to = centers.indexOf(Math.min(...centers));
              if (to !== pos) sound.play("click");
              cfg.loaded.splice(pos, 1);
              cfg.loaded.splice(to, 0, i);
              save();
              render();
            },
          });
        slots.append(b);
      }
      rack.append(
        el(
          "rackTip",
          replacing !== null
            ? "轻点上方要换下的胶卷"
            : picking
              ? "轻点下方任意未装入的胶卷"
              : "上滑箭头装入 · 下滑胶卷卸下 · 长按拖动排序",
        ),
      );
    }
    const ids = filmIds();
    for (const [name, group] of [
      ["全部胶卷", ids.slice(0, 10)],
      ["我的胶卷", ids.slice(10)],
    ]) {
      if (!group.length) continue;
      const tray = el("rollGrid"),
        heading = box(
          "rollHeading",
          el("", name),
          el("capacity", String(group.length).padStart(2, "0")),
        );
      catalog.append(heading, tray);
      for (const i of group) {
        const loaded = cfg.loaded.includes(i);
        const b = btn(
          "",
          () => (picking && !loaded ? load(i) : detail(i, 0, select)),
          "rollCard",
        );
        b.append(
          can(i),
          el("rollName", film(i)[1], "span"),
          el("rollCode", code(i), "span"),
        );
        const card = box("rollCell", b);
        card.dataset.source = i;
        if (!select) {
          const handle = btn(
            loaded ? "−" : "↑",
            () => (loaded ? remove(i) : load(i)),
            "rollAction" + (loaded ? " mounted" : ""),
          );
          handle.setAttribute(
            "aria-label",
            (loaded ? "卸下" : "装入") + title(i),
          );
          rollGesture(
            handle,
            loaded ? { down: () => remove(i) } : { up: () => load(i) },
          );
          card.append(handle);
        }
        tray.append(card);
      }
    }
    catalog.append(
      btn(
        "原色 · 不加滤镜",
        () => (select ? select(10) : (choose(10), home())),
        "full",
      ),
    );
    catalog.scrollTop = scroll;
  }
  drawLibrary();
  if (tab === 2) catalog.scrollTop = catalog.scrollHeight;
}
function detail(i, tab, select, direction = 0) {
  const ids = filmIds(),
    idx = ids.indexOf(i);
  const go = (step) => {
    if (ids.length > 1)
      detail(ids[(idx + step + ids.length) % ids.length], tab, select, step);
  };

  const rename = btn(
    "改名",
    () =>
      lettering("胶卷名称", film(i)[1], (name) => {
        film(i)[1] = name;
        save();
        caption.querySelector("h2").textContent = title(i);
        layout();
      }),
    "on",
  );
  const a = panel(
      "胶卷详情",
      () => library(tab, select),
      i >= 11 && !select ? rename : undefined,
    ),
    img = canvas();
  img.className = "sample";
  // Work on the stored recipe, excluding temporary camera EV and print options.
  const o = { ...opts(i), p: profile(i), paper: 0, mark: 0 };
  o.flip = false;
  o.aspect = 1.6;
  o.leak = false;
  o.seed = 37;
  function preview() {
    if (sample) paint(sample, img, o, 800);
  }
  if (sample) preview();
  else
    loadSample()
      .then(() => {
        if (img.isConnected) preview();
      })
      .catch(() => (img.hidden = true));
  const [inspiration, palette, character, tip] = notes[base(i)];
  a.classList.add("detail");
  const prev = btn("‹", () => go(-1)),
    next = btn("›", () => go(1));
  prev.setAttribute("aria-label", "上一卷");
  next.setAttribute("aria-label", "下一卷");
  prev.disabled = next.disabled = ids.length < 2;
  const caption = box(
    "identity",
    el(
      "number",
      String(idx + 1).padStart(2, "0") +
        " / " +
        String(ids.length).padStart(2, "0"),
    ),
    el("", title(i), "h2"),
    el("", films[base(i)][2], "p"),
  );
  const top = box("filmTop", prev, can(i, true), caption, next);
  const actions = el("rollControls");
  function updateActions() {
    if (select) {
      actions.replaceChildren(
        btn("应用到照片", () => select(i, [...o.p]), "primary full"),
      );
      return;
    }
    const loaded = cfg.loaded.includes(i);
    function mount(pos) {
      sound.play("lock", lessMotion.matches ? 0 : 0.17);
      const old = cfg.loaded[pos];
      cfg.loaded[pos] = i;
      if (old === current) {
        const blind = cfg.blind;
        choose(i);
        cfg.blind = blind;
      }
      save();
      updateActions();
      motion(top.querySelector(".can"), [
        { transform: "translateY(26px) rotate(-10deg)" },
        { transform: "translateY(-4px)", offset: 0.7 },
        { transform: "none" },
      ]);
    }
    function toggle() {
      if (loaded) {
        unloadFilm(i);
        motion(top.querySelector(".can"), [
          { transform: "translateY(0)" },
          { transform: "translateY(12px) rotate(9deg)", offset: 0.42 },
          { transform: "none" },
        ]);
        updateActions();
        return;
      }
      if (cfg.loaded.length < capacity) {
        mount(cfg.loaded.length);
        return;
      }
      const options = el("slots");
      cfg.loaded.forEach((id, j) => {
        const b = btn("", () => mount(j), "slot");
        b.append(can(id), el("", film(id)[1], "span"));
        options.append(b);
      });
      actions.replaceChildren(
        box("rollHeading", "选一卷换下", btn("取消", updateActions, "on")),
        options,
      );
    }
    const toggleButton = btn(
      loaded ? "卸下胶卷" : "装入胶卷",
      toggle,
      loaded ? "" : "primary",
    );
    actions.replaceChildren(
      box(
        "row",
        toggleButton,
        ...(loaded
          ? [
              btn(
                "使用此卷",
                () => {
                  choose(i);
                  home();
                },
                "primary",
              ),
            ]
          : []),
      ),
    );
  }
  updateActions();
  a.append(top, img);
  {
    const tune = el("rollTune"),
      saved = el(
        "recipeSaved",
        select ? "仅应用到所选照片，不修改胶卷" : "调节后自动保存到此卷",
      );
    a.append(tune, saved);
    let frame = 0;
    ruler(
      tune,
      o.p,
      () => {
        if (!frame)
          frame = requestAnimationFrame(() => {
            frame = 0;
            if (img.isConnected) preview();
          });
        if (select) return;
        cfg.profiles[i] = [...o.p];
        if (current === i) {
          p = [...o.p];
          savedLight = p[1];
        }
        save();
        saved.textContent = "已保存到 " + code(i) + " · 仅影响之后拍摄";
      },
      true,
    );
  }
  a.append(actions);
  const state = { auto: o.auto };
  if (!select)
    a.append(
      field("自动微调明暗", state, "auto", null, () => {
        cfg.adaptive[i] = o.auto = state.auto;
        preview();
        save();
      }),
    );
  a.append(
    el(
      "sourceTitle",
      i >= 11 ? "基础胶卷 · " + title(base(i)) + " / 灵感来源" : "灵感来源",
      "h3",
    ),
    el("reference", inspiration),
    box("palette", el("", "主色"), el("", palette)),
    el("", "成像特点", "h3"),
    el("copy", character, "p"),
    el("", "拍摄建议", "h3"),
    el("copy", tip, "p"),
    el("fine", "TTT 35 原创调色 · 器材和胶片名称仅作风格参考", "p"),
  );
  let startPoint;
  a.onpointerdown = (e) => {
    startPoint = null;
    if (
      !e.isPrimary ||
      e.clientX < 24 ||
      e.clientX > innerWidth - 24 ||
      e.target.closest("input,select,button,.rollTune")
    )
      return;
    startPoint = e;
    a.setPointerCapture(e.pointerId);
  };
  a.onpointercancel = () => (startPoint = null);
  a.onpointerup = (e) => {
    if (!startPoint || startPoint.pointerId !== e.pointerId) return;
    const dx = e.clientX - startPoint.clientX,
      dy = e.clientY - startPoint.clientY;
    startPoint = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > 1.5 * Math.abs(dy))
      go(dx < 0 ? 1 : -1);
  };
  if (direction && !matchMedia("(prefers-reduced-motion: reduce)").matches)
    a.animate(
      [
        { transform: "translateX(" + direction * 40 + "px)", opacity: 0.45 },
        { transform: "translateX(0)", opacity: 1 },
      ],
      { duration: 180, easing: "ease-out" },
    );
  if (i >= 11 && !select) {
    let color = document.createElement("input");
    color.type = "color";
    color.value = film(i)[3].color || "#8c311e";
    color.onchange = () => {
      film(i)[3].color = color.value;
      save();
      detail(i, tab);
    };
    a.append(box("line", "包装底色", color));
  }
  if (!select)
    a.append(
      box(
        "row",
        btn("分享配方", () => shareRecipe(i)),
        btn("恢复默认", () => {
          if (confirm("恢复此卷的初始参数？")) {
            delete cfg.profiles[i];
            delete cfg.adaptive[i];
            if (current === i) {
              p = profile(i);
              savedLight = p[1];
            }
            save();
            detail(i, tab, select);
          }
        }),
      ),
    );
  if (i >= 11 && !select)
    a.append(
      btn("删除自定义胶卷", () => deleteFilm(i), "danger full deleteFilm"),
    );
}
function shareRecipe(i) {
  const txt = encodeURIComponent(
      JSON.stringify([base(i), profile(i), film(i)[1]]),
    ),
    link = location.href.split("#")[0] + "#roll=" + txt;
  const page = panel("配方卡", () => detail(i, 0));
  let qr = qrcode(0, "M");
  qr.addData(link);
  qr.make();
  let im = new Image();
  im.src = qr.createDataURL(6, 24);
  im.style = "width:70%;max-width:310px;display:block;margin:18px auto";
  page.append(
    can(i, true),
    el("", title(i), "h2"),
    im,
    el("", "用手机相机扫码导入。链接只包含胶卷名与调色参数，不含照片。", "p"),
    btn(
      "复制配方链接",
      async () => {
        await navigator.clipboard.writeText(link);
        toast("已复制");
      },
      "primary full",
    ),
  );
  if (navigator.share)
    page.append(btn("分享链接", () => navigator.share({ url: link }), "full"));
}
function importRecipe(s = prompt("粘贴配方链接")) {
  if (!s || s.length > 2000) return;
  try {
    let [i, vals, name] = JSON.parse(
      decodeURIComponent(s.split("#roll=").pop()),
    );
    if (
      !Number.isInteger(i) ||
      !films[i] ||
      typeof name !== "string" ||
      !Array.isArray(vals) ||
      vals.length !== 15 ||
      !vals.every(
        (x, j) =>
          Number.isFinite(x) && x >= minima[j] && x <= (j === 1 ? 20 : 100),
      )
    )
      throw Error();
    if (confirm("导入「" + name.slice(0, 18) + "」配方？")) {
      cfg.custom.push([
        "T" + (cfg.custom.length + 1),
        name.slice(0, 18),
        "",
        { base: i, p: vals },
      ]);
      save();
      library(2);
    }
  } catch {
    toast("配方格式无效");
  }
}
let filter = 0,
  by = -1,
  selection = new Set(),
  selecting = false;
const saveIcon = svg(
  "M12 2v13m-5-5 5 5 5-5 M7 6H5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-2",
);
const heartIcon = svg(
  "M12 21 3.8 13C-2 6.7 6.5 0 12 6.4 17.5 0 26 6.7 20.2 13Z",
);
function favorite(x, onChange) {
  const b = btn(
    "",
    async () => {
      if (b.disabled) return;
      b.disabled = true;
      try {
        const state = !x.fav;
        x.fav = state;
        try {
          if (!x.src) await change([x]);
        } catch (e) {
          x.fav = !state;
          throw e;
        }
        render();
        motion(
          b.firstChild,
          [{ scale: ".77" }, { scale: "1.22" }, { scale: "1" }],
          240,
        );
        if (b.isConnected) onChange?.();
      } finally {
        b.disabled = false;
      }
    },
    "heart",
  );
  function render() {
    b.innerHTML = heartIcon;
    b.setAttribute("aria-label", x.fav ? "取消收藏" : "收藏");
    b.setAttribute("aria-pressed", String(x.fav));
  }
  render();
  return b;
}
function exportButtons(items, label) {
  const direct = btn("", () => exportsFor(items, true), "sendNow");
  direct.innerHTML = saveIcon;
  direct.append(el("", label, "span"));
  const options = btn("", () => exportsFor(items, false), "sendOptions");
  options.innerHTML = svg(
    "M4 8h4m4 0h8m-16 8h8m4 0h4M12 8a2 2 0 1 1-4 0 2 2 0 1 1 4 0m4 8a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
  );
  options.setAttribute("aria-label", "导出选项");
  return box("exportPair", direct, options);
}
function openAlbum(tab = 0) {
  filter = tab;
  by = -1;
  selecting = false;
  selection.clear();
  gallery();
}
function cleanupControl(list, roll) {
  const section = el("cleanupControl"),
    label = el("", "", "span"),
    info = el("", "", "p");
  const candidates = () => list.filter((x) => cleanupEligible(x, roll));
  const button = btn(
    "",
    () => {
      const items = candidates();
      remove(items, { roll, kept: list.length - items.length });
    },
    "cleanupButton",
  );
  button.innerHTML = svg(
    "M3 6h18M9 6V3h6v3M5 6l1 14q0 1 2 1h8q2 0 2-1l1-14M10 10v7m4-7v7",
  );
  button.append(label);
  section.setAttribute("aria-live", "polite");
  section.append(button, info);
  function refresh() {
    const count = candidates().length,
      kept = list.length - count;
    section.hidden = !count;
    label.textContent = "清理未收藏照片 · " + count + " 张";
    info.textContent = [
      roll === -1 ? "" : "仅清理「" + title(roll) + "」",
      kept ? "保留 " + kept + " 张收藏照片" : "",
    ]
      .filter(Boolean)
      .join(" · ");
    info.hidden = !info.textContent;
  }
  refresh();
  return { section, refresh };
}
// Keep the film-edge indicator outside the scroll layer.
const albumMarker = el("albumMarker");
albumMarker.setAttribute("aria-hidden", "true");
main.append(albumMarker);
let markerTimer, markerFrame;
sheet.addEventListener(
  "scroll",
  () => {
    if (markerFrame) return;
    markerFrame = requestAnimationFrame(() => {
      markerFrame = 0;
      if (sheet.hidden || !sheet.querySelector(".albumPage")) return;
      const available = sheet.clientHeight - sheet.firstChild.offsetHeight - 32;
      const max = sheet.scrollHeight - sheet.clientHeight;
      if (max <= 0 || available < 48) return;
      const height = Math.max(
        32,
        Math.min(86, (available * sheet.clientHeight) / sheet.scrollHeight),
      );
      const position =
        sheet.firstChild.offsetHeight +
        8 +
        (available - height) * Math.min(1, Math.max(0, sheet.scrollTop / max));
      albumMarker.style.height = height + "px";
      albumMarker.style.transform = "translateY(" + position + "px)";
      albumMarker.classList.add("visible");
      clearTimeout(markerTimer);
      markerTimer = setTimeout(
        () => albumMarker.classList.remove("visible"),
        650,
      );
    });
  },
  { passive: true },
);
function gallery() {
  if (by !== -1 && ![...temp, ...cache].some((x) => x.o.id === by)) by = -1;
  const all = [...temp, ...cache],
    list = all.filter(
      (x) =>
        (filter === 0 ||
          (filter === 1 && x.fav) ||
          (filter === 2 && !x.sent) ||
          (filter === 3 && x.sent)) &&
        (by === -1 || by === x.o.id),
    );
  const page = panel(
    "照片集",
    home,
    btn(selecting ? "完成" : "选择", () => {
      selecting = !selecting;
      selection.clear();
      gallery();
    }),
  );
  page.classList.add("albumPage");
  if (libraryUnavailable)
    page.append(
      btn("本机照片集暂不可用 · 重新读取", () => loadPhotos(), "full on"),
    );
  const tabs = el("tabs");
  ["全部", "收藏", "待导出", "已导出"].forEach((s, i) =>
    tabs.append(
      btn(
        s,
        () => {
          filter = i;
          selection.clear();
          gallery();
        },
        i === filter ? "on" : "",
      ),
    ),
  );
  let ids = [...new Set(all.map((x) => x.o.id))];
  page.append(
    tabs,
    box(
      "line",
      pick(["所有胶卷", ...ids.map(title)], ids.indexOf(by) + 1, (v) => {
        by = ids[v - 1] ?? -1;
        selection.clear();
        gallery();
      }),
      btn("＋ 导入照片", () => $("#files").click(), "on"),
    ),
  );
  const unsent = all.filter((x) => !x.sent);
  if (
    !selecting &&
    unsent.length &&
    (filter === 0 || filter === 2) &&
    by === -1
  ) {
    page.append(exportButtons(unsent, "导出剩余 " + unsent.length + " 张"));
  }
  const cleanup = filter === 3 && !selecting ? cleanupControl(list, by) : null;
  if (cleanup) page.append(cleanup.section);
  if (filter === 0 && pendingPhotos.size) {
    const queue = el("photoQueue");
    for (const x of pendingPhotos.values()) {
      if (by !== -1 && x.o.id !== by) continue;
      const im = new Image();
      im.src = x.thumb;
      im.alt = "";
      queue.append(im);
    }
    if (queue.childElementCount) {
      queue.append(el("", "正在保存…", "span"));
      page.append(queue);
    }
  }
  if (temp.length)
    page.append(
      el(
        "tempNote",
        "「未存入」的照片仅本次可见。退出前请导出或在详情中加入本机照片集。",
        "p",
      ),
    );
  const picks = new Map();
  let batch, selectAll;
  function updatePicks() {
    batch = list.filter((x) => selection.has(x.key));
    selectAll.textContent = "全选 " + batch.length;
    const order = new Map();
    for (const key of selection) order.set(key, String(order.size + 1));
    for (const [key, { button, badge }] of picks) {
      const number = order.get(key) || "";
      if (badge.textContent === number) continue;
      badge.textContent = number;
      button.classList.toggle("sel", !!number);
      button.setAttribute("aria-pressed", String(!!number));
    }
  }
  if (selecting) {
    selectAll = btn("全选", () => {
      selection = new Set(
        batch.length === list.length ? [] : list.map((x) => x.key),
      );
      updatePicks();
    });
    page.append(
      box(
        "row",
        selectAll,
        btn(
          "套用胶卷",
          () =>
            batch.length &&
            library(0, async (i, params) => {
              if (i != null) {
                for (let x of batch) {
                  let o = {
                    ...x.o,
                    id: i,
                    rollCode: code(i),
                    i: base(i),
                    p: params ?? profile(i),
                    auto: base(i) !== 10 && cfg.adaptive[i] !== false,
                  };
                  await writeEdit(x, o, await decode(await getSource(x)));
                }
              }
              gallery();
            }),
        ),
        btn("导出", () => batch.length && exportsFor(batch)),
        btn("删除", () => remove(batch), "danger"),
      ),
    );
  }
  if (!list.length && !page.querySelector(".photoQueue")) {
    const empty = el("emptyPrints"),
      icon = el("emptyIcon");
    icon.innerHTML = svg("M4 6h16v15H4z M8 3h8 M8 17h8 M9 11h6m-3-3v6");
    empty.append(
      icon,
      el("", all.length ? "没有符合条件的照片" : "第一张，留给现在", "h2"),
      el(
        "",
        all.length ? "切换分类或胶卷看看。" : "拍下的照片会保存在这里。",
        "p",
      ),
      btn("回到相机", home, "primary"),
    );
    page.append(empty);
  }
  let day, tiles;
  for (let x of list) {
    let d = new Date(x.o.date).toLocaleDateString("zh-CN");
    if (day !== d) {
      day = d;
      tiles = el("photos");
      page.append(el("", d, "h3"), tiles);
    }
    let b = btn(
      "",
      () => {
        if (!selecting) return edit(x, true, b.getBoundingClientRect(), list);
        selection.has(x.key) ? selection.delete(x.key) : selection.add(x.key);
        updatePicks();
      },
      selection.has(x.key) ? "sel" : "",
    );
    let img = new Image();
    img.src = x.thumb;
    b.setAttribute(
      "aria-label",
      title(x.o.id) + " " + new Date(x.o.date).toLocaleTimeString("zh-CN"),
    );
    img.loading = "lazy";
    img.decoding = "async";
    const state = x.sent ? "已导出" : "待导出";
    b.setAttribute(
      "aria-label",
      b.getAttribute("aria-label") + " " + state + (x.fav ? " 已收藏" : ""),
    );
    const meta = el("tileCaption", "", "span");
    meta.append(el("", code(x.o.id), "b"), el("", state, "i"));
    b.append(img, meta);
    const tile = box("tile" + (x.sent ? " sent" : ""), b);
    if (x.src) tile.append(el("temporary", "未存入"));
    if (!selecting)
      tile.append(
        favorite(x, () => {
          cleanup?.refresh();
          if (filter === 1 && !x.fav) {
            const y = sheet.scrollTop;
            gallery();
            sheet.scrollTop = y;
          } else
            b.setAttribute(
              "aria-label",
              title(x.o.id) + " " + state + (x.fav ? " 已收藏" : ""),
            );
        }),
      );
    else {
      b.setAttribute("aria-pressed", String(selection.has(x.key)));
      const badge = el("pickNumber");
      picks.set(x.key, { button: b, badge });
      tile.append(badge);
    }
    tiles.append(tile);
  }
  if (selecting) updatePicks();
  page.append(
    el(
      "storageTip",
      "照片仅存本机。清除网站数据或存储空间不足可能导致丢失，请及时导出。",
      "p",
    ),
  );
}
$("#album").onclick = () => openAlbum();
$("#choose").onclick = () => $("#files").click();
$("#files").onchange = async (e) => {
  let files = [...e.target.files];
  e.target.value = "";
  if (!files.length) return;
  let ok = 0;
  for (let file of files) {
    try {
      let img = await decode(file),
        o = opts();
      o.aspect = 0;
      o.flip = false;
      o.date = file.lastModified || Date.now();
      let item = record(file, img, o, "导入");
      if (cfg.add) await change([item], file);
      else temp.unshift({ ...item, src: file });
      ok++;
    } catch (e) {
      console.warn(e);
    }
  }
  albumIcon();
  openAlbum();
  toast(
    "已导入 " +
      ok +
      " / " +
      files.length +
      (ok < files.length ? " · 部分文件未能解码或保存" : ""),
  );
  if (ok === 1 && !cfg.add) edit(temp[0]);
};
function remove(items, cleanup = null) {
  if (!items.length || $("dialog[open]")) return;
  const dialog = document.createElement("dialog");
  const cancel = btn("取消", () => dialog.close());
  const confirmDelete = btn(
    cleanup ? "确认清理" : "确认删除",
    async () => {
      if (confirmDelete.disabled) return;
      confirmDelete.disabled = cancel.disabled = true;
      try {
        if (cleanup && items.some((x) => !cleanupEligible(x, cleanup.roll)))
          throw staleCleanup;
        await change(items, null, true, cleanup);
        const removed = new Set(items.map((x) => x.key));
        temp = temp.filter((x) => !removed.has(x.key));
        albumIcon();
        selection.clear();
        selecting = false;
        if (!cleanup) by = -1;
        dialog.close();
        gallery();
        toast(
          (cleanup ? "已清理 " : "已删除 ") + items.length + " 张照片",
          1100,
        );
      } catch (e) {
        confirmDelete.disabled = cancel.disabled = false;
        dialog.close();
        if (e === staleCleanup) {
          cache = (await read("info")).sort((a, b) => b.o.date - a.o.date);
          albumIcon();
          gallery();
          toast(e.message, 3800);
          return;
        }
        throw e;
      }
    },
    "danger",
  );
  dialog.setAttribute("aria-labelledby", "removeTitle");
  const heading = el(
    "",
    (cleanup ? "清理 " : "删除 ") + items.length + " 张照片？",
    "h2",
  );
  heading.id = "removeTitle";
  const scope =
    cleanup && cleanup.roll !== -1 ? "「" + title(cleanup.roll) + "」中" : "";
  const message = cleanup
    ? "仅清理" +
      scope +
      "已导出且未收藏的照片。" +
      (cleanup.kept ? "保留 " + cleanup.kept + " 张收藏照片。" : "") +
      "请先确认系统相册已保存。清理仅影响 TTT 35，无法撤销。"
    : (items.some((x) => x.sent)
        ? "请先确认系统相册已保存。已导出仅表示已分享或发起下载。"
        : "") + "照片会从 TTT 35 本机照片集中永久移除，无法撤销。";
  const description = el("", message, "p");
  description.id = "removeDescription";
  dialog.setAttribute("aria-describedby", description.id);
  dialog.append(heading, description, box("row", cancel, confirmDelete));
  dialog.oncancel = (e) => {
    if (confirmDelete.disabled) e.preventDefault();
  };
  dialog.onclose = () => dialog.remove();
  main.append(dialog);
  dialog.showModal();
  motion(
    dialog,
    [
      { opacity: 0, transform: "translateY(10px) scale(.98)" },
      { opacity: 1, transform: "none" },
    ],
    180,
  );
}
async function writeEdit(x, o, img) {
  let item = {
    ...x,
    o: { ...copy(o), location: x.o.location, locating: x.o.locating },
    sent: false,
    thumb: thumb(img, o),
  };
  const previous = { ...x };
  Object.assign(x, item);
  try {
    if (!x.src) await change([x]);
  } catch (e) {
    Object.assign(x, previous);
    throw e;
  }
}
async function edit(
  x,
  view = false,
  origin = null,
  sequence = [],
  direction = 0,
) {
  const index = sequence.findIndex((item) => item.key === x.key);
  let page = panel(
    view ? "照片" : "编辑",
    gallery,
    btn(view ? "编辑" : "完成", () =>
      view ? edit(x, false, null, sequence) : finishEdit(),
    ),
    !direction,
  );
  const action = sheet.querySelector("nav button:last-child");
  const stage = page,
    head = el("editing");
  stage.classList.add("splitStage", view ? "photoDetail" : "photoEditor");
  // Only the lower pane is scrollable. Keep the thumbnail and the final
  // canvas in exactly the same box, independent of the controls' height.
  page = el("stageScroll");
  stage.append(head, page);
  if (direction)
    motion(
      head,
      [
        { transform: "translateX(" + direction * 56 + "px)" },
        { transform: "none" },
      ],
      190,
    );
  action.disabled = true;
  const pending = new Image();
  pending.src = x.thumb;
  pending.className = "openingPhoto";
  pending.alt = "";
  head.append(pending);
  if (origin) {
    const r = pending.getBoundingClientRect();
    const x = origin.left - r.left + (origin.width - r.width) / 2,
      y = origin.top - r.top + (origin.height - r.height) / 2;
    motion(
      pending,
      [
        {
          transform:
            "translate(" +
            x +
            "px," +
            y +
            "px) scale(" +
            origin.width / r.width +
            ")",
          opacity: 0.55,
        },
        { transform: "none", opacity: 1 },
      ],
      220,
    );
  }
  const o = copy(x.o);
  const initial = JSON.stringify(o);
  const readySignature = prepareSignature(o);
  let img;
  try {
    img = await decode(await getSource(x));
  } catch {
    if (page.isConnected) {
      pending.remove();
      page.append(el("", "未能读取照片，请返回照片集后重试。", "p"));
    }
    return;
  }
  if (!page.isConnected || sheet.hidden) return;
  action.disabled = false;
  pending.remove();
  let c = canvas();

  c.id = "edit";
  // A small proxy avoids uploading a 12 MP texture on every pointer event.
  const proxy = canvas(),
    scale = Math.min(1, 960 / Math.max(img.width, img.height));
  proxy.width = Math.max(1, Math.round(img.width * scale));
  proxy.height = Math.max(1, Math.round(img.height * scale));
  proxy.getContext("2d").drawImage(img, 0, 0, proxy.width, proxy.height);
  let frame = 0,
    settle;
  const cancelPaint = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    clearTimeout(settle);
  };
  function paintEdit() {
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (c.isConnected) paint(proxy, c, o, 880);
      });
    clearTimeout(settle);
    settle = setTimeout(() => {
      if (c.isConnected) paint(img, c, o, 1350);
    }, 135);
  }
  paint(img, c, o, 1350);
  readySignature?.then(() => {
    if (c.isConnected && !press) paintEdit();
  });
  let press;
  function endCompare() {
    if (!press) return;
    clearTimeout(press.timer);
    if (press.comparing && c.isConnected) paint(img, c, o, 1350);
    press = null;
  }
  c.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    c.setPointerCapture(e.pointerId);
    const gesture = (press = {
      x: e.clientX,
      y: e.clientY,
      top: page.scrollTop,
      id: e.pointerId,
    });
    gesture.timer = setTimeout(() => {
      if (press !== gesture || !c.isConnected) return;
      cancelPaint();
      gesture.comparing = true;
      paint(
        img,
        c,
        {
          ...o,
          i: 10,
          p: defaults(10),
          auto: false,
          portrait: false,
          leak: false,
          dust: false,
          scratch: false,
          text: "",
          stamp: false,
          border: 0,
          mark: 0,
          paper: 0,
        },
        1350,
      );
    }, 260);
  };
  c.onpointermove = (e) => {
    if (!press || press.id !== e.pointerId || press.comparing) return;
    const dy = press.y - e.clientY;
    if (!press.moving && Math.hypot(press.x - e.clientX, dy) < 7) return;
    press.moving = true;
    clearTimeout(press.timer);
    const dx = e.clientX - press.x;
    press.axis ??=
      view &&
      index >= 0 &&
      sequence.length > 1 &&
      Math.abs(dx) > Math.abs(dy) * 1.2
        ? "x"
        : "y";
    if (press.axis === "y") page.scrollTop = press.top + dy;
    else if (!lessMotion.matches) {
      const resistance = sequence[index - Math.sign(dx)] ? 0.55 : 0.13;
      c.style.transform = "translateX(" + dx * resistance + "px)";
    }
  };
  function finishGesture(e) {
    if (!press || press.id !== e.pointerId) return;
    const dx = e.clientX - press.x;
    const step = -Math.sign(dx);
    const next = sequence[index + step];
    const navigate =
      e.type === "pointerup" &&
      press.axis === "x" &&
      Math.abs(dx) >= Math.min(65, c.clientWidth * 0.15) &&
      Math.abs(dx) > Math.abs(e.clientY - press.y) &&
      next;
    endCompare();
    if (navigate && stage.isConnected) {
      edit(next, true, null, sequence, step).catch(fail);
    } else if (c.style.transform) {
      const transform = c.style.transform;
      c.style.transform = "";
      motion(c, [{ transform }, { transform: "none" }], 160);
    }
  }
  c.onpointerup = c.onpointercancel = c.onlostpointercapture = finishGesture;
  c.oncontextmenu = (e) => e.preventDefault();
  const group = el("fixedRuler");
  head.append(c, group);
  if (view) {
    page.append(
      el("", title(o.id), "h2"),
      el(
        "",
        x.source +
          " · " +
          x.w +
          " × " +
          x.h +
          " · " +
          (x.size / 1e6).toFixed(2) +
          " MB · 长按看原片" +
          (sequence.length > 1
            ? " · " + (index + 1) + " / " + sequence.length
            : ""),
        "p",
      ),
    );
    page.append(
      box(
        "row",
        favorite(x),
        exportButtons([x], x.sent ? "再次导出" : "导出"),
        btn("删除", () => remove([x]), "danger"),
      ),
    );
    const point = el("photoLocation");
    showPoint(x, point);
    page.append(point);
    locationJobs.get(x.key)?.then(() => {
      if (point.isConnected) showPoint(x, point);
    });
    if (x.sent)
      page.append(
        btn(
          "移回待导出",
          async () => {
            await markExport([x], false);
            if (page.isConnected) edit(x, true, null, sequence);
          },
          "undoExport",
        ),
      );
    if (x.src) {
      const retrySave = btn(
        "加入本机照片集",
        async () => {
          if (retrySave.disabled) return;
          retrySave.disabled = true;
          retrySave.textContent = "正在保存…";
          let { src, ...rest } = x;
          try {
            await saveSource(rest, src);
          } finally {
            retrySave.disabled = false;
            retrySave.textContent = "加入本机照片集";
          }
          temp = temp.filter((a) => a !== x);
          albumIcon();
          if (libraryUnavailable) loadPhotos().catch(() => {});
          if (page.isConnected) {
            if (index >= 0) sequence[index] = rest;
            edit(rest, true, null, sequence);
          } else refreshOpenAlbum();
        },
        "full",
      );
      page.append(retrySave);
    }
    page.append(btn("回到相机", home, "full"));
    return;
  }
  ruler(group, o.p, paintEdit, true);
  let libraryButton = btn(title(o.id) + " · 换卷", () =>
    library(0, (i, params) => {
      sheet.replaceChildren(nav, stage);

      if (i !== null) {
        o.id = i;
        o.rollCode = code(i);
        o.i = base(i);
        o.p = params ?? profile(i);
        o.auto = cfg.adaptive[i] !== false && o.i !== 10;
        libraryButton.textContent = title(i) + " · 换卷";
        ruler(group, o.p, paintEdit, true);
        paintEdit();
      }
    }),
  );
  let nav = sheet.firstChild;
  page.append(
    box(
      "row",
      libraryButton,
      btn("旋转", () => {
        o.rot = (o.rot + 1) % 4;
        if (o.aspect) o.aspect = 1 / o.aspect;
        paintEdit();
      }),
      btn("翻转", () => {
        o.flip = !o.flip;
        paintEdit();
      }),
    ),
  );
  page.append(
    box(
      "line",
      "居中裁剪",
      pick(["当前", "原始比例", ...ratios.slice(0, 5)], 0, (n) => {
        if (n) {
          o.aspect =
            n === 1 ? 0 : ratios[n - 2].split(":").reduce((a, b) => a / b);
          paintEdit();
        }
      }),
    ),
  );
  page.append(
    printPicker(o, paintEdit),
    field("肤色保护", o, "portrait", null, paintEdit),
  );
  for (let [k, label] of [
    ["leak", "漏光"],
    ["dust", "灰尘"],
    ["scratch", "划痕"],
    ["auto", "自动微调明暗"],
  ])
    page.append(
      k === "dust" || k === "scratch"
        ? textureField(o, k, label, paintEdit)
        : field(label, o, k, null, paintEdit),
    );
  page.append(
    btn(
      "重新随机纹理",
      () => {
        o.seed = seed();
        paintEdit();
      },
      "full",
    ),
  );
  async function finishEdit() {
    if (action.disabled || !stage.isConnected) return;
    cancelPaint();
    endCompare();
    action.disabled = true;
    nav.firstChild.disabled = true;
    page.inert = head.inert = true;
    try {
      if (JSON.stringify(o) !== initial) await writeEdit(x, o, img);
      if (stage.isConnected) await edit(x, true, null, sequence);
    } finally {
      if (stage.isConnected) {
        action.disabled = nav.firstChild.disabled = false;
        page.inert = head.inert = false;
        paintEdit();
      }
    }
  }
}
async function markExport(items, sent) {
  const previous = items.map((x) => x.sent);
  const saved = items.filter((x) => !x.src);
  items.forEach((x) => (x.sent = sent));
  try {
    if (saved.length) await change(saved);
  } catch (e) {
    items.forEach((x, i) => (x.sent = previous[i]));
    throw e;
  }
}
function prepareSignature(o) {
  if (o.printV >= 2 && o.mark === 4 && o.text)
    return loadSignature(o.text, o.printV).catch(() => {});
}
async function outputFile(x, quality, includeGPS) {
  if (includeGPS) await locationJobs.get(x.key);
  const src = await getSource(x);
  let result = src,
    ext = src.type.split("/")[1] || "jpg";
  if (quality !== 2) {
    const c = canvas();
    try {
      const img = await decode(src);
      const loading = prepareSignature(x.o);
      if (loading)
        await within(loading, 3000, "署名字体加载超时").catch(() => {});
      paint(img, c, x.o, quality === 1 ? 8192 : 2560);
      result = await blob(c, quality === 1 ? 0.99 : 0.91);
      ext = "jpg";
    } finally {
      c.width = c.height = 1;
    }
  }
  if (includeGPS && coordinates(x.o.location))
    result = await withGPS(result, x.o.location);
  return new File([result], "TTT35-" + x.key.slice(0, 8) + "." + ext, {
    type: result.type,
  });
}
function exportsFor(items, automatic = false) {
  if (!items.length) return;
  const page = panel("导出照片", gallery);
  page.classList.add("exportPage");
  const guide = el("saveGuide"),
    mark = el("saveMark"),
    guideTitle = el("", "轻点「保存图像」", "strong"),
    guideNote = el("", "在分享菜单中上滑，找这个图标。", "p");
  mark.innerHTML = saveIcon;
  guide.append(mark, box("", guideTitle, guideNote));
  const preview = el("printStack"),
    status = el("exportStatus"),
    progress = el("exportProgress"),
    actions = el("exportActions");
  const prefs = {
    quality: cfg.quality,
    location: !!cfg.geo && cfg.exportGPS !== false,
  };
  let token = 0,
    working = false,
    remaining = [...items];
  const valid = (n) => page.isConnected && token === n;
  const hasLocation = items.some(
    (x) => coordinates(x.o.location) || locationJobs.has(x.key),
  );
  const quality = field(
    "导出画质",
    prefs,
    "quality",
    ["标准", "原画", "无滤镜原片"],
    () => prepare(),
  );
  const geo = field("附带拍摄位置", prefs, "location", null, () => {
    if (cfg.geo) {
      cfg.exportGPS = prefs.location;
      save();
    }
    prepare();
  });
  page.append(guide, preview, progress, status, actions, quality);
  if (hasLocation) page.append(geo);
  const notice = el("exportNote", "", "p");
  page.append(notice);
  function lock(value) {
    working = value;
    for (const b of sheet.querySelectorAll("button,input,select"))
      b.disabled = value;
  }
  function canShare(files) {
    try {
      return (
        !!navigator.share &&
        (navigator.canShare
          ? navigator.canShare({ files })
          : files.length === 1)
      );
    } catch {
      return false;
    }
  }
  async function completed(done) {
    await markExport(done, true);
    if (!page.isConnected) return;
    remaining = remaining.filter((x) => !done.includes(x));
    selection.clear();
    selecting = false;
    if (remaining.length) {
      lock(false);
      prepare();
      return;
    }
    gallery();
    toast("已导出 " + items.length + " 张 · 请在相册确认", 2400);
  }
  async function prepare(auto = false) {
    const n = ++token;
    let files = [],
      size = 0,
      batch = [];
    const { quality, location } = prefs;
    const original = quality === 2;
    geo.hidden = original && !hasLocation;
    notice.textContent =
      (original
        ? "原片保留文件自带的位置等信息。如需去除，请选标准或原画并关闭附带位置。"
        : "") +
      "分享成功或发起下载后自动标为已导出。系统不反馈是否存入相册，详情中可移回待导出。";
    actions.replaceChildren();
    preview.replaceChildren();
    for (const x of remaining.slice(0, 3).reverse()) {
      const image = new Image();
      image.src = x.thumb;
      image.alt = "";
      preview.append(image);
    }
    progress.textContent =
      remaining.length +
      " 张" +
      (items.length > remaining.length ? "待继续导出" : "照片");
    status.textContent = "正在准备…";
    try {
      // Bound peak memory and share one batch per system gesture.
      for (const x of remaining) {
        if (!valid(n)) return;
        status.textContent = "正在准备第 " + (files.length + 1) + " 张";
        const file = await outputFile(x, quality, location);
        if (!valid(n)) return;
        if (
          files.length &&
          (size + file.size > 24000000 ||
            (canShare(files) && !canShare([...files, file])))
        )
          break;
        batch.push(x);
        files.push(file);
        size += file.size;
        if (files.length >= 8 || !canShare(files)) break;
      }
      if (!valid(n)) return;
      const useShare = canShare(files);
      const located = location
        ? batch.filter((x) => coordinates(x.o.location)).length
        : 0;
      status.textContent = [
        (size / 1e6).toFixed(2) + " MB",
        ["标准", "原画", "原片"][quality],
        located ? located + " 张含位置" : "",
      ]
        .filter(Boolean)
        .join("  ·  ");
      progress.textContent =
        remaining.length > batch.length
          ? "本次 " + batch.length + " 张 · 还剩 " + remaining.length + " 张"
          : batch.length + " 张照片";
      const send = btn(
        useShare ? "分享 " + batch.length + " 张图像" : "下载照片",
        () => deliver(useShare),
        "full primary",
      );
      guideTitle.textContent = useShare ? "轻点「保存图像」" : "下载到本机";
      guideNote.textContent = useShare
        ? "在分享菜单中上滑，找这个图标。"
        : "浏览器未开放图片分享，下载后可从文件中保存。";
      actions.append(send);
      if (useShare)
        actions.append(btn("改为逐张下载", () => deliver(false), "fallback"));
      async function deliver(share) {
        if (working || !valid(n)) return;
        lock(true);
        let handedOff = false;
        try {
          if (share) await navigator.share({ files });
          else {
            const a = el("", "", "a");
            a.href = URL.createObjectURL(files[0]);
            a.download = files[0].name;
            page.append(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(a.href), 60000);
          }
          handedOff = true;
          await completed(share ? batch : batch.slice(0, 1));
        } catch (e) {
          if (!valid(n)) return;
          if (handedOff)
            status.textContent = "文件已交给系统，未能更新本机导出标记";
          else if (e.name === "AbortError")
            status.textContent = "已取消 · 导出状态未变";
          else status.textContent = "请轻点下方按钮继续，或改为逐张下载";
        } finally {
          if (valid(n)) lock(false);
        }
      }
      if (
        auto &&
        useShare &&
        navigator.userActivation?.isActive !== false &&
        !document.hidden
      ) {
        await new Promise(requestAnimationFrame);
        if (valid(n) && !document.hidden) await deliver(true);
      }
    } catch (e) {
      if (!valid(n)) return;
      status.textContent = "准备失败，请改用标准画质或检查原片。";
      actions.append(btn("重新准备", () => prepare(), "full primary"));
      fail(e);
    }
  }
  prepare(automatic);
}
let position = null,
  locating = null,
  locationEpoch = 0;
const freshPosition = () => position && Date.now() - position.time < 30000;
function requestLocation() {
  if (!cfg.geo) {
    position = locating = null;
    locationEpoch++;
    return null;
  }
  if (freshPosition()) return Promise.resolve(position.point);
  if (locating) return locating;
  const gen = locationEpoch;
  locating = new Promise((resolve) => {
    function rejectFix(err) {
      if (cfg.geo && gen === locationEpoch)
        toast(
          err?.code === 1
            ? "未获定位权限，照片不含位置"
            : "暂时无法定位，照片不含位置",
        );
      resolve(null);
    }
    if (!navigator.geolocation) return rejectFix();
    navigator.geolocation.getCurrentPosition(
      (l) => {
        if (!cfg.geo || gen !== locationEpoch) return resolve(null);
        const point = [l.coords.latitude, l.coords.longitude];
        position = { point, time: l.timestamp || Date.now() };
        resolve(point);
      },
      rejectFix,
      { maximumAge: 15000, timeout: 8000, enableHighAccuracy: true },
    );
  }).finally(() => {
    if (gen === locationEpoch) locating = null;
  });
  return locating;
}
const locationJobs = new Map();
function showPoint(x, node) {
  const loc = x.o.location;
  node.replaceChildren();
  const pin = el("pin");
  pin.innerHTML = svg(
    "M12 22s7-7 7-13a7 7 0 1 0-14 0c0 6 7 13 7 13z M14.5 9a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0",
  );
  const description = coordinates(loc)
    ? loc
        .map(
          (n, i) =>
            Math.abs(n).toFixed(5) +
            "°" +
            (i ? (n < 0 ? "W" : "E") : n < 0 ? "S" : "N"),
        )
        .join("  ·  ")
    : x.o.locating && locationJobs.has(x.key)
      ? "正在定位…"
      : "未记录";
  node.append(pin, el("", "拍摄位置"), el("coords", description));
}
function attachFix(item, fix) {
  const job = fix
    .then(async (point) => {
      const x = [...cache, ...temp].find((x) => x.key === item.key);
      if (!x) return;
      delete x.o.locating;
      if (point && cfg.geo) x.o.location = point;
      if (!x.src) await change([x]);
    })
    .catch(fail)
    .finally(() => locationJobs.delete(item.key));
  locationJobs.set(item.key, job);
}
// Old negatives keep the original renderer until a print style is chosen.
function paperOf(data) {
  return data.paper ?? ([0, 1, 2, 3, 2, 2, 1, 3, 1][data.border] || 0);
}
function markOf(data) {
  const id =
    data.mark ?? (data.text ? 4 : data.stamp ? 3 : data.border === 6 ? 1 : 0);
  return id === 2 ? 1 : id;
}
function printPicker(data, refresh) {
  const block = el("printPicker");
  const signature = btn("", sign, "signature");
  const legacy = el("legacyPrint", "旧版样式 · 选择新样式后替换");
  const original =
    data !== cfg &&
    !data.printV &&
    (data.paper == null
      ? !!(data.border || data.text || data.stamp)
      : !!(data.mark || data.paper === 2));
  let paper = paperOf(data),
    mark = markOf(data);
  const choices = [];
  function commit() {
    if (data !== cfg) data.rollCode = code(data.id);
    data.printV = 3;
    data.paper = paper;
    data.mark = mark;
    if (data === cfg) save();
    sync();
    refresh();
  }
  function sign() {
    lettering(
      "署名",
      data.text || cfg.text || "",
      (value) => {
        data.text = value;
        mark = 4;
        commit();
      },
      32,
    );
  }
  function sync() {
    const legacyPrint = original && !data.printV;
    legacy.hidden = !legacyPrint;
    for (const [b, kind, index] of choices) {
      b.setAttribute(
        "aria-pressed",
        String(!legacyPrint && (kind === "paper" ? paper : mark) === index),
      );
    }
    signature.hidden = mark !== 4;
    signature.classList.toggle(
      "legacyScript",
      data !== cfg && data.printV === 2,
    );
    if (mark === 4 && data.text && (data === cfg || data.printV >= 2)) {
      loadSignature(data.text, data === cfg ? undefined : data.printV)
        .then(() => {
          if (block.isConnected && mark === 4) refresh();
        })
        .catch(() => {});
    }
    signature.replaceChildren(
      el("", data.text, "span"),
      el("", "修改署名", "b"),
    );
  }
  for (const [key, heading, items] of [
    ["paper", "相框", papers],
    ["mark", "水印", marks],
  ]) {
    const list = el("printOptions " + key + "Options");
    list.setAttribute("role", "group");
    list.setAttribute("aria-label", heading);
    items.forEach((label, j) => {
      if (!label) return;
      const b = btn("", () => {
        if (key === "paper") paper = j;
        else if (j === 4 && (!data.text || mark === 4)) return sign();
        else mark = j;
        commit();
      });
      b.setAttribute("aria-label", label);
      const art = canvas();
      if (key === "mark") markArt(art, j);
      else
        loadSample()
          .then(() => {
            if (!art.isConnected) return;
            paint(
              sample,
              art,
              {
                i: 10,
                p: defaults(10),
                aspect: 1.35,
                seed: 37,
                printV: 3,
                paper: j,
                mark: 0,
                rot: 0,
              },
              210,
            );
          })
          .catch(() => (art.hidden = true));
      b.append(art, el("", label, "span"));
      list.append(b);
      choices.push([b, key, j]);
    });
    const step = el("printStep", key === "paper" ? "01" : "02", "span");
    step.setAttribute("aria-hidden", "true");
    block.append(box("printHeading", step, heading), list);
  }
  block.append(signature, legacy);
  sync();
  return block;
}
function framePreview(page) {
  page.classList.add("splitStage", "frameSettings");
  const image = canvas(),
    enlarge = btn("", showLarge, "frameImage"),
    tools = el("stageScroll");
  const symbol = el("enlargeIcon", "", "span");
  symbol.innerHTML = svg("M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6");
  enlarge.append(image);
  enlarge.setAttribute("aria-label", "放大相框示例");
  enlarge.disabled = true;
  const caption = box(
    "frameInfo",
    el("", title(current), "b"),
    el("", "示例 · " + ratios[cfg.ratio], "span"),
  );
  const magnify = btn("", showLarge, "frameExpand");
  magnify.setAttribute("aria-label", "放大查看");
  magnify.disabled = true;
  magnify.append(caption.lastChild, symbol);
  caption.append(magnify);
  const preview = box("frameStage", enlarge, caption);
  page.append(preview, tools);
  const time = Date.now();
  let raf;
  function update() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      if (!sample || !image.isConnected) return;
      const o = { ...opts(), date: time, flip: false, leak: false, seed: 37 };
      paint(sample, image, o, 1050);
      const zoom = main.querySelector(".frameZoom[open] canvas");
      if (zoom)
        zoom.getContext("2d").drawImage(image, 0, 0, zoom.width, zoom.height);
      enlarge.disabled = magnify.disabled = false;
    });
  }
  function showLarge() {
    const dialog = el("frameZoom", "", "dialog");
    const copy = canvas();
    copy.width = image.width;
    copy.height = image.height;
    copy.getContext("2d").drawImage(image, 0, 0);
    dialog.setAttribute("aria-label", "相框示例");
    const close = btn("关闭", () => dialog.close());
    dialog.append(copy, close);
    dialog.onclick = () => dialog.close();
    dialog.onclose = () => dialog.remove();
    main.append(dialog);
    dialog.showModal();
  }
  tools.append(
    printPicker(cfg, update),
    el("prefNote", "轻点样片放大。水印随相框自动切换黑白。", "p"),
  );
  loadSample()
    .then(update)
    .catch(() => {
      enlarge.textContent = "示例暂时无法加载";
    });
}
function settings(section = "", scroll = 0) {
  const sections = [
    [
      "拍摄与相机",
      "M3 6h5l2-3h4l2 3h5v14H3z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
      [
        ["autoStart", "启动时自动开启相机"],
        ["level", "水平仪"],
        ["mirror", "自拍镜像"],
        ["portrait", "轻微人像优化"],
        ["multi", "双重曝光"],
        ["animate", "快门动画"],
        ["geo", "记录位置"],
      ],
    ],
    [
      "胶卷与质感",
      "M4 4h16v16H4z M8 4v16M16 4v16M4 9h4m8 0h4M4 15h4m8 0h4",
      [
        ["remember", "记住上次胶卷"],
        ["keepLight", "记住明暗"],
        ["rollIndex", "按卷计数", ["不限", "24 张", "36 张"]],
        ["leak", "随机漏光 · 35%"],
        ["dust", "灰尘"],
        ["scratch", "划痕"],
      ],
    ],
    ["相框与水印", "M3 4h18v16H3z M7 8h10v8H7z", []],
    [
      "机身与手势",
      "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M12 3v18 M15 7v10 M18 10v4",
      [
        ["white", "陶瓷白机身"],
        ["left", "左手布局"],
        ["swipe", "横滑切换胶卷"],
        ["brightness", "上下滑动调明暗"],
        ["double", "双击切换镜头"],
        ["hide", "全屏自动隐藏控件"],
      ],
    ],
    [
      "本机照片",
      "M4 5h16v14H4z M4 16l5-5 4 4 3-3 4 4 M15 9h1",
      [["add", "导入时加入照片集"]],
    ],
    ["使用说明", "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M12 11v5 M12 7v1", []],
  ];
  const page = panel(
    section || "设置",
    section
      ? () => {
          settings();
          sheet.scrollTop = scroll;
        }
      : home,
  );
  page.classList.add("prefs");
  function group(rows) {
    const list = el("prefGroup");
    for (const [k, label, choices] of rows) {
      if (k === "dust" || k === "scratch") {
        list.append(textureField(cfg, k, label, () => {}));
        continue;
      }
      list.append(
        field(label, cfg, k, choices, () => {
          if (k === "sounds") {
            if (cfg.sounds) {
              sound.unlock();
              sound.play("click");
            } else sound.silence();
          }
          if (k === "ratio") normalZoom = selfieOverride = null;
          if (k === "multi") doubleShot = null;
          if (k === "rollIndex") {
            cfg.count = 0;
            cfg.roll = [0, 24, 36][cfg.rollIndex || 0];
          }
          if (k === "level" && cfg.level) orientation();
          if (k === "geo") requestLocation();
          if (k === "white") layout();
        }),
      );
    }
    page.append(list);
    return list;
  }
  const note = (msg) => page.append(el("prefNote", msg, "p"));
  if (!section) {
    page.append(el("prefCaption", "常用"));
    group([
      ["ratio", "画幅", ratios],
      ["mode", "拍后", ["持续拍摄", "预览", "编辑", "冲洗"]],
      ["quality", "导出质量", ["标准", "原画"]],
      ["grid", "九宫格"],
      ["sounds", "相机音效"],
    ]);
    page.append(el("prefCaption", "更多设置"));
    const list = el("prefGroup");
    for (const [label, path] of sections) {
      const item = btn("", () => settings(label, sheet.scrollTop), "prefLink");
      const icon = el("prefIcon");
      icon.innerHTML = svg(path);
      item.append(
        icon,
        el("", label, "span"),
        el(
          "prefValue",
          label === "本机照片"
            ? cache.length + " 张"
            : label === "机身与手势"
              ? cfg.white
                ? "陶瓷白"
                : "陶瓷黑"
              : "",
          "span",
        ),
        el("chevron", "›"),
      );
      list.append(item);
    }
    const link = btn("更新日志", showReleases, "release-link");
    link.append(el("", "TTT 35 · v" + releases[0].version + "   ›", "span"));
    page.append(list, link);
    return;
  }
  const index = sections.findIndex(([name]) => section === name);
  if (index === 2) return framePreview(page);
  if (index === 5)
    return showGuide(page, {
      can,
      scrub,
      load: () => loadSample().then(() => sample),
    });
  group(sections[index][2]);
  if (index === 0) {
    note(
      "关闭自动开启后，可先浏览照片，需要拍摄时再请求相机权限。是否再次弹窗由系统决定。",
    );
    note(
      "开启记录位置后，拍摄坐标保存在本机，默认写入导出照片。点导出按钮右侧的调节图标可关闭附带位置，会记住这次选择。定位失败不会阻止拍照。",
    );
    if (ready)
      note(
        "当前镜头 · " +
          (nativeFlash
            ? "支持拍照闪光"
            : torchAvailable()
              ? "支持快门短亮和常亮"
              : "未开放补光") +
          " · " +
          (focusMode() ? "可请求点按对焦" : "未开放点按对焦"),
      );
  } else if (index === 1) {
    note(
      "灰尘与划痕可分别拖动调节，最左侧为关闭。这里的调整会统一所有胶卷对应的强度。单张可在编辑里单独调整。",
    );
    page.append(btn("管理胶卷与配方", () => library(), "full primary"));
    note(
      "盲盒模式单独随机选择彩色胶卷、颗粒、明暗、人像优化和纹理，不改写已存配方。",
    );
  } else if (index === 4) {
    const list = page.lastChild;
    list.append(
      box(
        "line",
        "容量提醒",
        pick(
          ["500 MB", "1 GB", "2 GB", "5 GB"],
          [0.5, 1, 2, 5].indexOf(cfg.limit),
          (i) => {
            cfg.limit = [0.5, 1, 2, 5][i];
            save();
          },
        ),
      ),
    );
    note(
      "已导出代表分享成功或已发起下载，清理前请先在系统相册确认照片已保存。",
    );
    note(
      cache.length +
        " 张 · 约 " +
        (usage() / 1e6).toFixed(1) +
        " MB。请及时导出，清除网站数据可能导致照片丢失。",
    );
    page.append(btn("前往照片集清理", () => openAlbum(3), "full primary"));
  }
}
function showReleases() {
  const y = sheet.scrollTop;
  const page = panel("更新日志", () => {
    settings();
    sheet.scrollTop = y;
  });
  for (const [index, release] of releases.entries()) {
    const heading = box(
      "release-head",
      el("", "v" + release.version, "strong"),
    );
    if (index === 0) heading.append(el("on", "当前版本", "small"));
    heading.append(el("", release.date.replaceAll("-", "."), "time"));
    const list = el("", "", "ul");
    for (const change of release.changes) list.append(el("", change, "li"));
    page.append(box("release", heading, el("", release.title, "h2"), list));
  }
  page.append(el("", "TTT 35", "small"));
}
async function orientation() {
  try {
    if (
      window.DeviceOrientationEvent?.requestPermission &&
      (await DeviceOrientationEvent.requestPermission()) !== "granted"
    )
      throw Error();
    window.ondeviceorientation = (e) => {
      if (cfg.level && e.gamma != null) {
        let a = e.gamma;
        $("#level").style.transform = "rotate(" + a + "deg)";
        $("#level").style.background = Math.abs(a) < 2 ? "#ffa333" : "#fff9";
      }
    };
  } catch {
    cfg.level = false;
    save();
    settings();
    toast("未获得方向传感器权限");
  }
}
$("#settings").onclick = () => settings();
let loadingSample;
function loadSample() {
  return (loadingSample ??= prepareSample().catch((e) => {
    loadingSample = null;
    throw e;
  }));
}
async function prepareSample() {
  let img = new Image();
  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = reject;
    img.src = "sample.png";
  });
  sample = canvas();
  sample.width = 872;
  sample.height = 872;
  sample.getContext("2d").drawImage(img, 13, 185, 872, 872, 0, 0, 872, 872);
}
const rollArt = new Image();
rollArt.src = "rolls.jpg";
rollArt.decode?.().catch(() => {});
let libraryUnavailable = false;
async function loadPhotos() {
  const stored = await read("info");
  libraryUnavailable = false;
  const merged = new Map(stored.map((x) => [x.key, x]));
  for (const x of cache) merged.set(x.key, x);
  cache = [...merged.values()].sort((a, b) => b.o.date - a.o.date);
  albumIcon();
  refreshOpenAlbum();
}
async function boot() {
  if (markOf(cfg) === 4 && cfg.text) loadSignature(cfg.text).catch(() => {});
  zoomBar();
  layout();
  albumIcon();
  if (!cfg.taught && !location.hash.startsWith("#roll=")) offerInstall(main);
  if (cfg.autoStart && cfg.taught && !location.hash.startsWith("#roll="))
    start();
  try {
    await loadPhotos();
  } catch {
    libraryUnavailable = true;
    toast("本机照片集暂不可用，拍后请及时导出", 4000);
  }
  if (location.hash.startsWith("#roll=")) {
    importRecipe(location.hash);
    history.replaceState(null, "", location.pathname);
    return;
  }
}
boot().catch(fail);
if ("serviceWorker" in navigator)
  navigator.serviceWorker.register("./sw.js").catch(console.warn);
