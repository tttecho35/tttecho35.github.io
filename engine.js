import { printArea, drawPrint } from "./print.js";
export const films = [
  [
    "F01",
    "森野",
    "青绿 · 清透 · 日常",
    0.99,
    1.04,
    1.02,
    1.08,
    1.03,
    0.035,
    18,
    12,
  ],
  [
    "K01",
    "夏日",
    "金黄 · 阳光 · 旅行",
    1.09,
    1.015,
    0.88,
    1.16,
    1.07,
    0.055,
    30,
    14,
  ],
  [
    "J01",
    "晴日",
    "明亮 · 柔和 · 人像",
    1.05,
    1.08,
    1.1,
    0.81,
    0.92,
    0.055,
    12,
    32,
  ],
  [
    "H01",
    "霓虹",
    "墨绿 · 暗红 · 夜景",
    1.06,
    1.02,
    0.92,
    1.14,
    1.18,
    0.02,
    32,
    18,
  ],
  ["B01", "银盐", "黑白 · 高反差 · 纪实", 1, 1, 1, 0, 1.22, 0.03, 49, 0],
  [
    "D01",
    "千禧",
    "冷白 · 数码 · 直闪",
    0.99,
    1.01,
    1.08,
    1.17,
    1.16,
    0.005,
    23,
    0,
  ],
  [
    "P01",
    "即刻",
    "奶油 · 褪色 · 纪念",
    1.07,
    1.02,
    0.91,
    0.74,
    0.9,
    0.089,
    23,
    42,
  ],
  [
    "R01",
    "街头",
    "冷调 · 粗颗粒 · 城市",
    0.95,
    0.98,
    1.02,
    0.71,
    1.22,
    0.01,
    51,
    0,
  ],
  [
    "C01",
    "银幕",
    "青橙 · 电影 · 叙事",
    1.03,
    1,
    0.98,
    1.08,
    1.15,
    0.025,
    26,
    11,
  ],
  [
    "L01",
    "浓彩",
    "深黑 · 浓郁 · 人文",
    1.04,
    0.995,
    0.975,
    1.26,
    1.16,
    0.005,
    10,
    2,
  ],
  ["N00", "原色", "浏览器原始画面", 1, 1, 1, 1, 1, 0, 0, 0],
];
export const names = [
  "强度",
  "明暗",
  "色温",
  "饱和",
  "颗粒",
  "柔光",
  "对比",
  "高光",
  "阴影",
  "褪色",
  "暗角",
  "锐度",
  "色调",
  "光晕",
  "色散",
];
export const minima = [
  0, -20, -100, -100, 0, 0, -100, -100, -100, 0, 0, 0, -100, 0, 0,
];
export function defaults(i) {
  let f = films[i];
  return [
    100,
    0,
    0,
    0,
    f[9],
    f[10],
    0,
    0,
    0,
    0,
    [8, 10, 0, 24, 12, 14, 20, 15, 14, 14, 0][i],
    i === 5 ? 25 : 0,
    0,
    i === 3 ? 60 : 0,
    i === 5 ? 26 : 0,
  ];
}
const surface = document.createElement("canvas"),
  gl = surface.getContext("webgl2", {
    alpha: false,
    antialias: false,
    preserveDrawingBuffer: true,
  });
let program, last, table, texture;
const cap = (v) => Math.min(1, Math.max(0, v));
const colorTables = new Map(),
  uniforms = new Map();
surface.addEventListener("webglcontextlost", (e) => e.preventDefault());
surface.addEventListener("webglcontextrestored", () => {
  program = null;
  last = undefined;
  uniforms.clear();
});
function lut(i) {
  if (colorTables.has(i)) return colorTables.get(i);

  const f = films[i],
    data = new Uint8Array(33 ** 3 * 4);
  let k = 0;
  for (let b = 0; b <= 32; b++)
    for (let g = 0; g <= 32; g++)
      for (let r = 0; r <= 32; r++) {
        let x = r / 32,
          y = g / 32,
          z = b / 32,
          l = 0.27 * x + 0.62 * y + 0.11 * z;
        let rgb = [x, y, z].map(
          (c, j) =>
            ((l + (c - l) * f[6] - 0.5) * f[7] + 0.5) * f[j + 3] +
            f[8] * (1 - l),
        );
        if (i === 0) {
          rgb[0] -= 0.18 * Math.max(y - x, 0);
          rgb[1] += 0.16 * Math.max(z - x, 0);
          rgb[2] += 0.18 * Math.max(y - z, 0);
        }
        if (i === 3 || i === 8) {
          let a = (1 - l) ** 2 * (i === 8 ? 0.18 : 0.12);
          rgb[0] += l * l * 0.06 - a * 0.5;
          rgb[1] += a * 0.62;
          rgb[2] += a * (i === 8 ? 1 : 0.42) - l * l * 0.09;
        }
        if (i === 9) rgb[0] += 0.12 * Math.max(x - y, 0);
        for (let c of rgb)
          data[k++] = Math.round(
            255 *
              cap(
                i === 10
                  ? c
                  : c > 0.88
                    ? 0.88 + 0.12 * Math.tanh((c - 0.88) / 0.12)
                    : c,
              ),
          );
        data[k++] = 255;
      }
  colorTables.set(i, data);
  return data;
}
function init() {
  if (!gl) throw Error("需要支持 WebGL 2 的浏览器");
  program = gl.createProgram();
  function compile(type, s) {
    let a = gl.createShader(type);
    gl.shaderSource(a, "#version 300 es\n" + s);
    gl.compileShader(a);
    if (!gl.getShaderParameter(a, gl.COMPILE_STATUS))
      throw Error(gl.getShaderInfoLog(a));
    gl.attachShader(program, a);
  }
  compile(
    gl.VERTEX_SHADER,
    "out vec2 uv;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=vec2(p.x,1.-p.y);gl_Position=vec4(p*2.-1.,0.,1.);}",
  );
  compile(
    gl.FRAGMENT_SHADER,
    `precision highp float;
 uniform sampler2D src;
 uniform highp sampler3D cube;
 uniform float p[15],seed,autoGain,mirror,leak;
 uniform vec2 crop,res;
 uniform int rot,portrait;
 in vec2 uv;out vec4 result;
 float luma(vec3 c){return dot(c,vec3(.27,.62,.11));}
 float noise(vec2 xy){vec3 a=fract(vec3(xy.xyx)*.1031+seed);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
 void main(){
 vec2 v=(uv-.5)*crop;v.x*=mirror;
 if(rot==1)v=vec2(v.y,-v.x);if(rot==2)v=-v;if(rot==3)v=vec2(-v.y,v.x);
 v+=.5;
 vec3 c=texture(src,v).rgb;
 float y=luma(c);
 vec3 orig=c;
 vec2 delta=(v-.5)*.012*p[14]; c.r=texture(src,v+delta).r;c.b=texture(src,v-delta).b;
 vec3 glow=vec3(0),blur=vec3(0);vec2 px=1./vec2(textureSize(src,0));
 for(int i=0;i<8;i++){
 float theta=float(i)*.785398;
 vec2 a=vec2(cos(theta),sin(theta));
 if(p[11]>0.)blur+=texture(src,v+a*px*1.5).rgb*.125;
 if(p[5]+p[13]>0.){vec3 t=texture(src,v+a*.007).rgb;glow+=t*smoothstep(.55,1.,luma(t))*.125;}
 }
 c+=p[11]*(c-blur);
 c*=exp2(p[1]*10.+autoGain);
 c+=vec3(.14,.02,-.14)*p[2]+vec3(.06,-.09,.06)*p[12];
 c+=.24*(p[7]*y*y+p[8]*(1.-y)*(1.-y));
 vec3 f=texture(cube,(clamp(c,0.,1.)*32.+.5)/33.).rgb;
 c=mix(c,f,p[0]); c=mix(vec3(luma(c)),c,1.+p[3]);
 c=(c-.5)*(1.+p[6]*.65)+.5;c+=p[9]*(.22-c*.25);
 if(portrait==1){
   // Conservative chroma mask; no biometric detection or geometry changes.
   vec2 chroma=(orig.rg-orig.gb)/max(.15,y);
   float skin=(1.-smoothstep(.1,.32,length(chroma-vec2(.27,.17))))*smoothstep(.13,.35,y)*(1.-smoothstep(.77,.97,y));
   c=mix(c,mix(c,orig,.17)+vec3(.022,.024,.032),skin);
 }
 c+=glow*(1.-c)*p[5]+vec3(1.,.18,.05)*max(luma(glow)-y,0.)*p[13];
 c*=1.-dot(uv-.5,uv-.5)*1.5*p[10];
 c+=vec3(.82,.24,.04)*leak*pow(1.-uv.x,5.)*(.7+.3*sin(uv.y*6.+seed));
 vec2 xy=floor(uv*min(res,vec2(1900.)));
 c+=(noise(xy)+noise(xy+47.)-1.)*p[4]*(.21-.11*y);
 result=vec4(c,1.);
 }`,
  );
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  texture = gl.createTexture();
  table = gl.createTexture();
  for (const [unit, target, obj] of [
    [0, gl.TEXTURE_2D, texture],
    [1, gl.TEXTURE_3D, table],
  ]) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(target, obj);
    for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(target, key, gl.LINEAR);
    for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
      gl.texParameteri(target, key, gl.CLAMP_TO_EDGE);
  }
  gl.uniform1i(gl.getUniformLocation(program, "cube"), 1);
}
const meter = document.createElement("canvas");
meter.width = meter.height = 12;
let gain = 0,
  frame = 0;
export function paint(src, dest, o, limit = 1400, live = false) {
  if (!program) init();
  let w = src.videoWidth || src.naturalWidth || src.width,
    h = src.videoHeight || src.naturalHeight || src.height;
  if (!w || !h) return;
  if (o.rot % 2) [w, h] = [h, w];
  let aspect = o.aspect || w / h,
    dx = Math.min(1, (aspect * h) / w),
    dy = Math.min(1, w / h / aspect);
  w *= dx;
  h *= dy;
  const paper = live ? 0 : o.paper || 0;
  const area = printArea(paper, w, h);
  // Size the whole print before uploading the negative. The mat never covers the image.
  let scale = Math.min(
    1,
    limit / Math.max(area.width, area.height),
    Math.sqrt(12500000 / w / h),
    Math.sqrt(15900000 / area.width / area.height),
  );
  w = Math.max(1, Math.round(w * scale));
  h = Math.max(1, Math.round(h * scale));
  if (surface.width !== w || surface.height !== h) {
    surface.width = w;
    surface.height = h;
    gl.viewport(0, 0, w, h);
  }
  if (o.auto && (!live || frame++ % 12 === 0)) {
    const ctx = meter.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(src, 0, 0, 12, 12);
    const d = ctx.getImageData(0, 0, 12, 12).data;
    let s = 0;
    for (let i = 0; i < d.length; i += 4)
      s += (d[i] + 2 * d[i + 1] + d[i + 2]) / 4;
    const g = Math.min(0.16, Math.max(-0.14, (120 - s / 144) / 330));
    if (live) gain = g * 0.35 + gain * 0.65;
    else o = { ...o, g };
  }
  const u = (n) => {
    if (!uniforms.has(n)) uniforms.set(n, gl.getUniformLocation(program, n));
    return uniforms.get(n);
  };
  if (last !== o.i) {
    gl.activeTexture(gl.TEXTURE1);
    gl.texImage3D(
      gl.TEXTURE_3D,
      0,
      gl.RGBA8,
      33,
      33,
      33,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      lut(o.i),
    );
    last = o.i;
  }
  gl.activeTexture(gl.TEXTURE0);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  gl.uniform2f(u("crop"), dx, dy);
  gl.uniform2f(u("res"), w, h);
  gl.uniform1i(u("rot"), o.rot || 0);
  gl.uniform1i(u("portrait"), o.portrait ? 1 : 0);
  gl.uniform1fv(
    u("p[0]"),
    o.p.map((x) => x / 100),
  );
  for (let [key, val] of Object.entries({
    autoGain: o.auto ? (live ? gain : o.g) : 0,
    mirror: o.flip ? -1 : 1,
    seed: o.seed || 0,
    leak: o.leak ? 1 : 0,
  }))
    gl.uniform1f(u(key), val);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  if (gl.isContextLost() || gl.getError())
    throw Error("渲染失败，请降低输出画质");
  const layout = printArea(paper, w, h);
  if (dest.width !== layout.width || dest.height !== layout.height) {
    dest.width = layout.width;
    dest.height = layout.height;
  }
  const ctx = dest.getContext("2d");
  if (layout.edge) drawPrint(ctx, o, layout, films[o.i][0]);
  if (layout.edge) {
    ctx.save();
    ctx.translate(layout.edge, layout.edge);
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
  }
  ctx.drawImage(surface, 0, 0);
  if (o.dust || o.scratch) applyTexture(ctx, o, w, h, live);
  if (layout.edge) ctx.restore();
  if (!live && o.paper == null) finish(ctx, o, w, h);
  else if (!live && !paper && o.mark) drawPrint(ctx, o, layout, films[o.i][0]);
}
// Coordinates are in frame units. A saved negative keeps the same marks
// across edit, thumbnail and full resolution, including on older photos.
export const strength = (value) =>
  value === true ? 55 : Math.max(0, Math.min(100, Number(value) || 0));
const overlay = document.createElement("canvas");
let overlayKey;
function applyTexture(ctx, o, w, h, live) {
  const dust = strength(o.dust) / 100,
    scratch = strength(o.scratch) / 100;
  const key = [o.seed, w, h, dust, scratch].join("/");
  if (!live) return drawTexture(ctx, w, h, o.seed, dust, scratch);
  if (key !== overlayKey) {
    overlay.width = w;
    overlay.height = h;
    drawTexture(overlay.getContext("2d"), w, h, o.seed, dust, scratch);
    overlayKey = key;
  }
  ctx.drawImage(overlay, 0, 0);
}
function drawTexture(c, w, h, seed, dust, scratch) {
  let n = (seed || 1) * 137;
  const rand = () => (n = (n * 16807) % 2147483647) / 2147483647,
    z = Math.min(w, h);
  c.save();
  c.lineCap = "round";
  const light = "#fff7df",
    shadow = "#231914";
  for (let i = 0; i < Math.round(390 * dust); i++) {
    const x = rand() * w,
      y = rand() * h,
      r = z * (0.00065 + Math.pow(rand(), 3) * 0.0037) * (0.6 + 0.8 * dust);
    c.globalAlpha = (0.23 + 0.77 * dust) * (0.48 + 0.52 * rand());
    c.fillStyle = rand() > 0.32 ? light : shadow;
    c.beginPath();
    c.ellipse(
      x,
      y,
      r,
      r * (0.32 + rand() * 0.62),
      rand() * Math.PI,
      0,
      Math.PI * 2,
    );
    c.fill();
    if (i % 13 === 0) {
      c.strokeStyle = c.fillStyle;
      c.lineWidth = Math.max(0.5, r * 0.62);
      c.beginPath();
      c.moveTo(x, y);
      c.quadraticCurveTo(x + r * 3, y - r * 4, x + r * 6, y - r);
      c.stroke();
    }
  }
  n = (seed || 1) * 491;
  for (let i = 0; i < Math.round(scratch * 13); i++) {
    const x = w * (0.03 + rand() * 0.94),
      length = h * (0.08 + rand() * 0.67),
      y = (h - length) * rand();
    const bend = (rand() - 0.5) * z * 0.016;
    c.globalAlpha = (0.15 + 0.8 * scratch) * (0.6 + 0.4 * rand());
    const color = i % 4 === 1 ? "36,22,16" : "255,247,221";
    let g = c.createLinearGradient(0, y, 0, y + length);
    for (const [at, alpha] of [
      [0, 0],
      [0.14, 0.9],
      [0.45, 0.45],
      [0.71, 1],
      [1, 0],
    ])
      g.addColorStop(at, "rgba(" + color + "," + alpha + ")");
    c.lineWidth = Math.max(
      0.55,
      z * (0.00065 + 0.00165 * rand()) * (0.55 + scratch),
    );
    c.strokeStyle = g;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(x + bend, y + length * 0.6, x + bend * 0.75, y + length);
    c.stroke();
  }
  c.restore();
}
function finish(c, o, w, h) {
  const z = Math.min(w, h),
    t = z * 0.04;
  c.save();
  if (o.border) {
    c.strokeStyle = [
      "",
      "#fff",
      "#111",
      "#fff9ec",
      "#17130d",
      "#111",
      "#f5edda",
      "#dfcba4",
      "#395443",
    ][o.border];
    c.lineWidth = t * 2;
    if (o.border === 5) {
      c.fillStyle = "#080808";
      c.fillRect(0, 0, w, h * 0.1);
      c.fillRect(0, h * 0.9, w, h * 0.1);
    } else c.strokeRect(0, 0, w, h);
    if (o.border === 3 || o.border === 6) {
      c.fillStyle = c.strokeStyle;
      c.fillRect(0, h - 3 * t, w, 3 * t);
    }
    if (o.border === 4) {
      c.fillStyle = "#eee1c6";
      for (let x = t; x < w - t; x += t)
        for (let y of [t * 0.25, h - t * 0.75])
          c.fillRect(x, y, t * 0.6, t * 0.5);
    }
  }
  const dt = new Date(o.date),
    two = (n) => String(n).padStart(2, "0"),
    yr = dt.getFullYear(),
    mo = two(dt.getMonth() + 1),
    day = two(dt.getDate()),
    time = two(dt.getHours()) + ":" + two(dt.getMinutes()),
    month = dt.toLocaleString("en", { month: "short" }).toUpperCase();
  let stamp = [
    o.stamp
      ? [
          "'" + String(yr).slice(2) + " " + mo + " " + day,
          [yr, mo, day].join("."),
          [yr, mo, day].join("/") + " " + time,
          month + " " + day + " " + yr,
          day + " " + month + ". " + yr,
        ][o.format || 0]
      : null,
    o.text,
    o.border === 6 ? "TTT 35   " + films[o.i][0] : null,
  ]
    .filter(Boolean)
    .join("  ");
  if (stamp) {
    c.font = "bold " + t * 0.76 + "px monospace";
    c.textAlign = o.side ? "left" : "right";
    c.fillStyle = ["#ffac55", "#fff", "#191919", "#fdec7d"][o.ink || 0];
    c.shadowColor = "#491502";
    c.shadowBlur = t * 0.14;
    c.fillText(
      stamp,
      o.side ? t * 1.6 : w - t * 1.6,
      h - t * (o.border === 5 ? 3.5 : 1.6),
      w * 0.84,
    );
  }
  c.restore();
}
