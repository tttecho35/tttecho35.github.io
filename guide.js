import { paint, films, defaults } from "./engine.js";

export const installedMode = () =>
  navigator.standalone === true ||
  matchMedia("(display-mode: standalone)").matches;
const icons = {
  menu: "M3 6h18M3 12h18M3 18h11",
  share:
    "M12 15V2m-4 4 4-4 4 4M7 9H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2h-2",
  add: "M4 3h16q1 0 1 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 1-2M7 12h10m-5-5v10",
  app: "M6 3h12q3 0 3 3v12q0 3-3 3H6q-3 0-3-3V6q0-3 3-3M8 15l8-8m-6 0h6v6",
  lens: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
  zoom: "M16 10a6 6 0 1 1-12 0 6 6 0 1 1 12 0m-2 4 7 7M7 10h6m-3-3v6",
  flip: "M3 11a9 9 0 0 1 16-5l2 3m-6 0h6V3M21 13a9 9 0 0 1-16 5l-2-3m6 0H3v6",
  flash: "M14 2 5 14h6l-1 8 9-12h-6z",
  stack: "M3 7h18v14H3zM5 3h14M8 7v14M16 7v14M11 11h2M11 15h2",
  arrows: "M3 12h18M7 8l-4 4 4 4m10-8 4 4-4 4",
  shuffle:
    "M3 6h2c6 0 8 12 13 12h3m-3-3 3 3-3 3M3 18h2q2 0 5-4m4-5q2-3 4-3h3m-3-3 3 3-3 3",
  adjust:
    "M3 7h6m4 0h8M3 17h9m4 0h5M13 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M16 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
  frame: "M3 3h18v18H3zM6 6h12v10H6z",
  heart: "M12 21 4 13C-2 6 7 0 12 6 17 0 26 6 20 13Z",
  save: "M12 2v13m-5-5 5 5 5-5M7 6H5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-2",
  trash: "M3 6h18M9 6V3h6v3M5 6l2 15h10l2-15M10 10v7m4-7v7",
  folder: "M3 6h7l2 2h9v12H3zM4 3h6",
  layers: "M2 8l10-5 10 5-10 5zM2 13l10 5 10-5M3 18l9 4 9-4",
};
const glyph = (k) =>
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' +
  icons[k] +
  '"/></svg>';
const chapters = [
  [
    "取景",
    "在画面上滑动",
    "左右换卷，上下调明暗",
    [
      [
        "lens",
        "点按取景框",
        "支持点按对焦的镜头会尝试对焦。全屏模式下轻点可唤回隐藏的控件。",
      ],
      [
        "zoom",
        "单手变焦",
        "按住 1× 左右或斜向拖动，也能在画面上双指缩放。可选倍数由镜头决定。",
      ],
      [
        "flip",
        "双击翻转镜头",
        "自拍时点画面下方的横竖框切换构图。若提示「横幅裁切」，画面会裁掉上下部分。",
      ],
      [
        "flash",
        "轻点闪电切换补光",
        "按镜头能力循环切换关闭、快门补光和常亮。仅支持常亮的镜头会在亮灯时截取一帧。",
      ],
      [
        "layers",
        "连续拍摄与双重曝光",
        "设置首页的「拍后」选持续拍摄。打开双重曝光后，需要按两次快门才会合成一张。",
      ],
    ],
  ],
  [
    "胶卷",
    "挑一卷喜欢的颜色",
    "点下方胶卷，对比同一张样片",
    [
      [
        "arrows",
        "拉出胶片条",
        "点一下或向内拉开胶片条，连续点不同胶卷对比色彩。轻点取景框或拍摄就能收起。",
      ],
      [
        "stack",
        "装入常用胶卷",
        "点胶片条末端的胶卷库图标。上滑装入，下滑卸下，长按顶部胶卷拖动排序。最多装 5 卷。",
      ],
      [
        "add",
        "创建自己的胶卷",
        "在胶卷库右上角点加号，选一卷作为起点，或导入朋友分享的配方链接。打开自己的胶卷，点右上角「改名」。",
      ],
      [
        "shuffle",
        "盲盒拍摄",
        "拨动相册旁的盲盒开关。取景保留原色，每次快门随机选一款彩色胶卷和纹理，不改变你的常用配方。",
      ],
    ],
  ],
  [
    "调色",
    "从明暗开始",
    "轻点任意刻度，再左右拖动",
    [
      [
        "adjust",
        "拍前调一卷",
        "打开胶卷详情，在样片下方横滑参数栏，拖动滚轮自动保存到此卷。拍摄页长按胶片条也能快调，快调的明暗默认只在本次使用。",
      ],
      [
        "lens",
        "拍后调一张",
        "照片集里点开照片，选择「编辑」。长按画面对比原片，点「完成」只保存这张照片，不会改写胶卷。",
      ],
      [
        "frame",
        "相框与水印",
        "先选相框，再点「35」。白框配黑色标志，黑框配白色标志，无框时显示在右下角。「署名」只添加你输入的名字和 35。",
      ],
      [
        "layers",
        "灰尘和划痕",
        "在「胶卷与质感」或照片编辑里分别调强度。调到最左关闭。点「重新随机纹理」可更换痕迹的位置。",
      ],
    ],
  ],
  [
    "相册",
    "把照片存进 iPhone",
    "轻点导出，在系统分享菜单中选择",
    [
      [
        "save",
        "导出单张或一批",
        "照片详情可直接导出。「全部」或「待导出」中选所有胶卷，点「导出剩余」可分批保存。右侧调节图标可选择画质和是否附带位置。",
      ],
      [
        "heart",
        "收藏想留住的照片",
        "点缩略图右上角的爱心。带红心的照片会在批量清理时保留。",
      ],
      [
        "trash",
        "确认保存再清理",
        "「已导出」代表已分享或发起下载。先在系统相册核实，再清理未收藏照片。手动多选删除会移除所有选中项，包括收藏。",
      ],
      [
        "folder",
        "留意「未存入」",
        "带此标记的照片只在当前页面暂存，请在退出前导出，或在详情里点「加入本机照片集」。清除网站数据可能丢失照片。",
      ],
    ],
  ],
  ["主屏幕"],
];
function installContent() {
  const content = document.createElement("div");
  content.className = "installGuide";
  const launched = installedMode();
  content.innerHTML =
    '<div class="installHero"><img src="./icon.png" alt=""><div><strong>TTT <i>35</i></strong><div>' +
    (launched ? "当前从主屏幕打开" : "添加到主屏幕") +
    "</div></div></div>" +
    "<ol>" +
    [
      [
        "menu",
        "轻点地址栏里的三横线",
        "在菜单中点 " +
          glyph("share") +
          "「共享」。如果 Safari 工具栏已有共享按钮，可直接点它。",
      ],
      [
        "add",
        "选择「添加到主屏幕」",
        "向上滑动共享菜单。找不到时，在底部的「编辑操作」里添加。",
      ],
      [
        "app",
        "轻点右上角「添加」",
        "若有「作为网页 App 打开」开关，请先打开它。以后点桌面的 35 图标即可。",
      ],
    ]
      .map(
        ([icon, title, note]) =>
          "<li>" +
          glyph(icon) +
          "<div><strong>" +
          title +
          "</strong><p>" +
          note +
          "</p></div></li>",
      )
      .join("") +
    "</ol>" +
    '<p class="localHint">Safari 和桌面版的照片集可能相互独立。切换入口前，先导出想保留的照片。</p>';
  return content;
}
export function offerInstall(main) {
  const ios =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (!ios || installedMode() || localStorage.getItem("ttt35.homeGuide"))
    return;
  const modal = document.createElement("dialog");
  modal.className = "firstInstall";
  modal.setAttribute("aria-label", "将 TTT 35 添加到主屏幕");
  const skip = document.createElement("button");
  skip.className = "primary full";
  skip.textContent = "继续使用网页版";
  skip.onclick = () => modal.close();
  modal.append(installContent(), skip);
  modal.onclose = () => modal.remove();
  main.append(modal);
  modal.showModal();
  try {
    localStorage.setItem("ttt35.homeGuide", "1");
  } catch {}
}

export function showGuide(page, { can, scrub, load }) {
  page.classList.add("guidePage");
  const tabs = document.createElement("div"),
    body = document.createElement("div");
  tabs.className = "guideTabs";
  body.className = "guideScroll";
  page.append(tabs, body);
  chapters.forEach(([title], i) => {
    const tab = document.createElement("button");
    tab.textContent = title;
    tab.onclick = () => select(i);
    tabs.append(tab);
  });
  function select(i) {
    Array.from(tabs.children).forEach((b, j) =>
      b.setAttribute("aria-pressed", String(j === i)),
    );
    body.scrollTop = 0;
    if (i === 4) {
      body.replaceChildren(installContent());
      return;
    }
    const [, heading, hint, lines] = chapters[i];
    body.innerHTML =
      '<div class="lessonTitle"><h2>' +
      heading +
      "</h2><p>" +
      hint +
      '</p></div><div class="practice"><canvas aria-label="胶卷示例"></canvas><span class="frameReadout"></span></div>' +
      '<div class="lessonSteps">' +
      lines
        .map(
          ([k, h, n]) =>
            "<section>" +
            glyph(k) +
            "<div><strong>" +
            h +
            "</strong><p>" +
            n +
            "</p></div></section>",
        )
        .join("") +
      "</div>";
    const scene = body.querySelector(".practice"),
      image = scene.querySelector("canvas"),
      label = scene.querySelector("span");
    let frame,
      picture,
      slot = 0,
      ev = 0;
    const ids = [0, 1, 3, 4, 5];
    function render() {
      if (!image.isConnected) return;
      const id = ids[slot],
        p = defaults(id);
      p[1] = ev;
      label.textContent =
        films[id][0] +
        "  " +
        films[id][1] +
        "   /   " +
        (ev > 0 ? "+" : "") +
        (ev / 10).toFixed(1);
      if (!picture) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (image.isConnected)
          paint(
            picture,
            image,
            {
              i: id,
              p,
              seed: 17,
              rot: 0,
              date: Date.now(),
              aspect: 1.72,
              auto: false,
            },
            720,
          );
      });
    }
    load()
      .then((result) => {
        picture = result;
        render();
      })
      .catch(() => (label.textContent = "样片暂不可用"));
    if (i === 0) {
      scene.classList.add("gestureDemo");
      const mark = document.createElement("div");
      mark.className = "gestureMark";
      mark.innerHTML = glyph("arrows") + glyph("arrows") + "<i></i>";
      scene.append(mark);
      let grab;
      scene.onpointerdown = (e) => {
        if (!e.isPrimary) return;
        scene.setPointerCapture(e.pointerId);
        grab = { x: e.clientX, y: e.clientY, slot, ev };
      };
      scene.onpointermove = (e) => {
        if (!grab || !e.isPrimary) return;
        const dx = e.clientX - grab.x,
          dy = e.clientY - grab.y;
        if (!grab.axis && Math.max(Math.abs(dx), Math.abs(dy)) > 8)
          grab.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
        if (!grab.axis) return;
        mark.hidden = true;
        if (grab.axis === "x")
          slot =
            (grab.slot + ids.length - (Math.round(dx / 95) % ids.length)) %
            ids.length;
        else ev = Math.max(-20, Math.min(20, grab.ev + Math.round(dy / 5)));
        render();
      };
      scene.onpointerup =
        scene.onpointercancel =
        scene.onlostpointercapture =
          () => (grab = null);
    } else if (i === 1) {
      const picker = document.createElement("div");
      picker.className = "demoRolls";
      scene.after(picker);
      ids.forEach((id, j) => {
        const b = document.createElement("button");
        b.append(can(id), films[id][1]);
        b.setAttribute("aria-pressed", String(j === 0));
        b.onclick = () => {
          slot = j;
          for (const n of picker.children)
            n.setAttribute("aria-pressed", String(n === b));
          render();
        };
        picker.append(b);
      });
    } else if (i === 2) {
      const rail = document.createElement("div");
      rail.className = "roller";
      scene.after(rail);
      scrub(
        rail,
        "体验明暗",
        -20,
        20,
        0,
        (n) => {
          ev = n;
          render();
        },
        (n) => (n / 10).toFixed(1),
      );
    } else {
      scene.classList.add("saveDemo");
      const row = document.createElement("div");
      row.className = "exampleSave";
      row.innerHTML = "保存图像" + glyph("save");
      scene.append(row);
    }
    render();
  }
  select(0);
}
