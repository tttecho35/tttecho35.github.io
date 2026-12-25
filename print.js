// The same artwork is drawn in the picker, contact sheets and full-resolution prints.
export const papers = ["无框", "白框", "黑框", "即影"];
// Stable IDs in saved negatives. ID 2 is reserved for the retired lettering.
export const marks = ["关闭", "35", null, "日期", "署名"];

// Redrawn from the TTT 35 app icon. The two bowls share a crossing stroke.
const monogram = new Path2D(
  "M1 27 C6 2 48 -9 57 11 C63 24 50 35 36 39 C54 40 71 56 61 77 C52 59 37 32 5 52 C19 38 35 43 45 25 C57 0 12 -1 1 27Z" +
    "M54 44 L62 19 Q68 2 83 10 Q90 5 98 9 Q108 7 113 2 Q111 9 97 17 Q89 7 81 18 Q72 6 65 20 L55 45Z" +
    "M57 46 C88 25 126 51 106 81 C96 99 69 109 52 90 L61 79 C80 108 111 91 104 70 C98 51 75 42 59 48Z" +
    "M5 65 C-5 85 22 116 48 58 L60 78 C27 124 -13 93 5 65Z",
);
function emblem(c, x, y, size) {
  c.save();
  c.translate(x, y);
  c.scale(size / 100, size / 100);
  c.fill(monogram);
  c.restore();
}
// Only used when rendering unmodified 0.9.0 negatives.
function legacyBrand(c, x, y, unit) {
  c.save();
  c.translate(x, y);
  c.scale(unit, unit);
  c.textBaseline = "alphabetic";
  c.font = "italic 26px Georgia, serif";
  c.fillText("Shot on", 0, 33, 82);
  for (let i = 0; i < 3; i++) {
    const l = i * 28;
    c.fillRect(l, 47, 25, 5);
    c.fillRect(l + 10, 50, 5, 24);
  }
  emblem(c, 99, 11, 69);
  c.restore();
}
// A small seven-segment date, with the open counters of a film date back.
function dateBack(c, dt, x, y, height) {
  const fields = [dt.getFullYear() % 100, dt.getMonth() + 1, dt.getDate()];
  const digits = [63, 6, 91, 79, 102, 109, 125, 7, 127, 111];
  c.save();
  c.translate(x, y);
  c.scale(height / 20, height / 20);
  c.transform(1, 0, -0.07, 1, 0, 0);
  c.fillRect(0, 0, 1.8, 5);
  c.translate(5, 0);
  for (const field of fields) {
    for (const n of String(field).padStart(2, "0")) {
      [
        [1, 0, 8, 1.7],
        [9, 1, 1.7, 8],
        [9, 11, 1.7, 8],
        [1, 18.3, 8, 1.7],
        [0, 11, 1.7, 8],
        [0, 1, 1.7, 8],
        [1, 9.2, 8, 1.6],
      ].forEach((rect, j) => {
        if (digits[n] & (1 << j)) c.fillRect(...rect);
      });
      c.translate(14, 0);
    }
    c.translate(6, 0);
  }
  c.restore();
}
export function printArea(paper, w, h) {
  const z = Math.min(w, h),
    edge = Math.round(z * ([0, 0.055, 0.031, 0.045][paper] || 0)),
    foot = Math.round(z * ([0, 0.098, 0.082, 0.17][paper] || 0));
  return { edge, foot, width: w + edge * 2, height: h + edge + foot };
}
// Keep the original typefaces when re-exporting a 0.9.2 print.
function signatureFamilies(version) {
  return version === 2
    ? "TTScript, TTKai, 'Snell Roundhand', 'Kaiti SC', 'Songti SC', serif"
    : "'Smiley Sans', 'PingFang SC', sans-serif";
}
export function loadSignature(text, version) {
  return document.fonts.load("normal 24px " + signatureFamilies(version), text);
}
function signPrint(c, text, x, y, size, maxWidth, maxHeight, version) {
  c.textAlign = "left";
  c.textBaseline = "alphabetic";
  // Account for the overhang of the last glyph before scaling the entire line.
  c.font = "normal 100px " + signatureFamilies(version);
  const m = c.measureText(text);
  const right = Math.max(m.width, m.actualBoundingBoxRight);
  const height = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
  const scale = Math.min(
    size / 100,
    maxWidth / Math.max(1, right + m.actualBoundingBoxLeft),
    maxHeight / Math.max(1, height),
  );
  c.translate(x, y);
  c.scale(scale, scale);
  c.fillText(
    text,
    -right,
    (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2,
  );
}
export function drawPrint(c, o, area, code) {
  const { width, height, edge, foot } = area,
    z = Math.min(width, height) - 2 * edge;
  const classic = !o.printV,
    dark = o.paper === 2,
    floating = !edge;
  c.save();
  if (edge) {
    c.fillStyle = ["", "#fbfaf7", "#181817", "#f7f0e1"][o.paper];
    c.fillRect(0, 0, width, height);
    c.clearRect(edge, edge, width - 2 * edge, height - edge - foot);
    if (dark && classic) {
      c.fillStyle = "#f2ab61";
      c.font = "600 " + z * 0.016 + "px ui-monospace,monospace";
      c.textBaseline = "middle";
      c.fillText(o.rollCode || code, edge, edge * 0.5);
      for (const i of [0, 1, 2])
        c.fillRect(
          width - edge - (i * 0.01 + 0.006) * z,
          0.29 * edge,
          0.005 * z,
          0.42 * edge,
        );
      c.fillRect(
        width - edge - 0.025 * z,
        height - foot * 0.55,
        0.025 * z,
        0.1 * foot,
      );
      c.fillRect(edge, height - foot * 0.55, 0.025 * z, 0.1 * foot);
    } else if (o.paper === 3) {
      // A thin inset edge on the instant print.
      c.strokeStyle = "#89795f55";
      c.lineWidth = z * 0.002;
      c.strokeRect(edge, edge, width - 2 * edge, height - edge - foot);
    }
  }
  if (o.mark) {
    const y = height - (floating ? 0.081 * z : foot / 2);
    const center = width / 2,
      light = dark || floating;
    c.fillStyle = classic
      ? light
        ? "#fffdf6"
        : "#21201e"
      : light
        ? "#fff"
        : "#151515";
    if (floating) {
      c.shadowColor = "rgba(0,0,0,.85)";
      c.shadowBlur = z * 0.008;
      c.shadowOffsetY = z * 0.002;
    }
    if (o.mark === 1) {
      const size =
        z *
        (classic
          ? o.paper === 3
            ? 0.087
            : floating
              ? 0.065
              : 0.052
          : floating
            ? 0.051
            : o.paper === 3
              ? 0.058
              : 0.046);
      emblem(
        c,
        floating ? width - size * 1.15 - z * 0.045 : center - size * 0.57,
        y - size / 2,
        size,
      );
    } else if (classic && o.mark === 2) {
      const unit =
        z *
        (o.paper === 3 ? 0.00152 : floating ? 0.00138 : dark ? 0.0009 : 0.001);
      legacyBrand(c, center - 89 * unit, y - 44 * unit, unit);
    } else if (o.mark === 3) {
      if (classic) c.fillStyle = light ? "#ffab56" : "#bf4b20";
      const size = z * 0.031;
      dateBack(
        c,
        new Date(o.date),
        floating ? width - z * 0.202 : center - size * 2.48,
        y - size / 2,
        size,
      );
    } else if (!classic && o.mark === 4 && o.text) {
      // Match the signed print: one small emblem at left, personal name at right.
      const inset = edge || z * 0.045,
        size = z * (o.paper === 3 ? 0.05 : 0.041);
      emblem(c, inset, y - size / 2, size);
      if (o.printV >= 2) {
        signPrint(
          c,
          o.text,
          width - inset,
          y,
          o.printV === 2 ? size * 1.25 : size * 0.96,
          z * 0.68,
          floating ? z * 0.07 : foot * 0.68,
          o.printV,
        );
      } else {
        c.textAlign = "right";
        c.textBaseline = "middle";
        c.font =
          size + "px 'Snell Roundhand', 'Bradley Hand', 'Kaiti SC', cursive";
        c.fillText(o.text, width - inset, y, z * 0.68);
      }
    } else if (o.mark === 4 && o.text) {
      const size = z * (o.paper === 3 ? 0.057 : 0.042);
      c.font = "italic " + size + "px Georgia, 'Songti SC', serif";
      c.textBaseline = "middle";
      const length = Math.min(c.measureText(o.text).width, z * 0.65);
      const x = center - (length + size * 1.9) / 2;
      emblem(c, x, y - size / 2, size);
      c.fillRect(x + size * 1.5, y - size * 0.4, size * 0.02, size * 0.8);
      c.fillText(o.text, x + size * 1.9, y + size * 0.04, z * 0.65);
    }
  }
  c.restore();
}
export function markArt(canvas, index) {
  canvas.width = 216;
  canvas.height = 140;
  const c = canvas.getContext("2d");
  c.fillStyle = "#fbf3e6";
  if (index === 1) emblem(c, 60, 28, 84);
  else if (index === 3) {
    dateBack(c, new Date(), 26, 54, 33);
  } else if (index === 4) {
    c.strokeStyle = c.fillStyle;
    c.lineWidth = 4;
    c.lineCap = "round";
    c.stroke(
      new Path2D(
        "M32 89C85 57 122 6 81 35S25 126 89 83Q129 44 101 89Q117 73 122 79Q125 89 140 76L180 62M69 112Q93 98 154 95",
      ),
    );
  } else {
    c.strokeStyle = "#c5bdb3";
    c.lineWidth = 4;
    c.beginPath();
    c.arc(108, 70, 33, 0, Math.PI * 2);
    c.moveTo(84, 94);
    c.lineTo(132, 46);
    c.stroke();
  }
}
