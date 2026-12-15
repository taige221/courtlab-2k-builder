"use strict";

// Local line icons keyed by the badge IDs in badges-data.js (20 × 20 view box).
const badgeSymbols = {
  17: "M2 15Q7 -2 14 6M12 12h6l-1 5h-4zM15 8h.5",
  18: "M3 3l11 10m0-7v7H7M3 13v4h14v-4",
  19: "M4 11l6-6 6 6M10 5v12M5 2h10",
  20: "M8 9L2 5l2 7 4 2m4-5 6-4-2 7-4 2M10 4v12",
  21: "M5 12a5 5 0 1 0 10 0V5l-3 3m3-3 3 3M3 9h4",
  22: "M3 16L8 4h7m-7 0 6 12M2 11h4m7-2h4",
  23: "M3 10a7 7 0 1 0 14 0 7 7 0 0 0-14 0M10 1v5m0 8v5M1 10h5m8 0h5m-9 0h.1",
  24: "M10 10C-1-3-1 23 10 10S21 23 10 10Z",
  25: "M2 14h7l3-8h6m-4-3 4 3-4 3M4 9h3m5 7h4",
  26: "M6 5L1 10l5 5m-5-5h11a4 4 0 0 0 4-4V4M11 16h6",
  27: "M2 6l5 4-5 4m6-8 5 4-5 4m6-8 5 4-5 4",
  28: "M2 7l3-2v10m4-7a4 4 0 0 1 8 0v4a4 4 0 0 1-8 0z",
  29: "M2 7h5l5 6h6M2 13h5l5-6h6m-3-3 3 3-3 3",
  30: "M4 8h12v9H4zM6 8V6a4 4 0 1 1 8 0v2m-4 4v1",
  31: "M3 4l7-2 7 2v7l-7 6-7-6zM7 10l2 2 4-5",
  32: "M3 15L15 3m-2 8 4 4M4 4l4 4M1 8l7-7",
  33: "M4 4l12 12M4 16 16 4M8 2h4M2 8v4m16-4v4m-10 6h4",
  34: "M3 15L8 5l4 10 5-10m-5 1 5-1 1 5",
  35: "M5 11V5m4 5V2m4 8V3m4 3v6l-4 5H8l-7-7 1-1 4 3",
  36: "M2 10l5 5L18 4M3 5h5m4 10h5",
  37: "M5 8l5-5 5 5M10 4v4M6 11h8l-8 3h8M6 17h8",
  38: "M2 4h16v12H2zM2 10h16M7 4v6m6 0v6",
  39: "M2 10h16M6 5v10m8-10v10M2 7v6m16-6v6",
  40: "M3 16C23 7 5 -1 4 8q-1 7 12 7M13 12l3 3-3 3",
  41: "M4 5h12v11H4zM7 3h6m-3 3v4m-2 2a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
  42: "M3 3l7 7-7 7m8-14 7 7-7 7",
  43: "M5 5h10l2 5-7 7-7-7zM5 5l5 12 5-12M3 10h14",
  44: "M3 11l4 4 10-10M7 5H3v4m10 6h4v-4",
  45: "M1 10Q10-2 19 10Q10 22 1 10zM7 10a3 3 0 1 0 6 0 3 3 0 1 0-6 0",
  46: "M3 4l6 4-4 8 12-8h-6l4-5",
  47: "M12 2L4 11h6l-2 7 8-10h-6z",
  48: "M4 6a7 7 0 1 0 12 0M10 2v9M6 7l4 4 4-4",
  49: "M3 10l7-7 7 7M3 16l7-7 7 7",
  50: "M4 4h12v8l-6 5-6-5zM7 8h6m-3 0v5",
  51: "M4 16V8a6 6 0 1 1 12 0v8l-3-2-3 2-3-2zM8 8v1m4-1v1",
  52: "M16 8a6 6 0 1 0-1 6M16 3v5h-5M9 10h1",
  53: "M10 2l2 5 6 1-4 4 1 5-5-3-5 3 1-5-4-4 6-1z",
  54: "M2 13h4l2-9 4 12 2-7h4",
  55: "M4 6h12l-2 9H6zM5 10h10m-7-4 1 9m3-9-1 9",
  56: "M2 7q4-4 8 0t8 0M2 13q4-4 8 0t8 0",
  57: "M3 11a7 7 0 1 0 14 0 7 7 0 1 0-14 0M10 11l3-4M8 1h4",
  58: "M2 14a8 8 0 1 1 16 0M10 14l4-6M5 11h1m4-4v1",
  59: "M3 3v8l7 6 7-6V3m-9 2v5m4-5v5",
  60: "M4 4h4v4H4zM12 12h4v4h-4zM3 17 17 3M8 8l4 4",
  61: "M6 3H3v14h3M14 3h3v14h-3m-7-9 3 5 3-5",
  62: "M2 6h16M5 6l2 5h6l2-5M10 17v-6m-4 4 4-4 4 4",
  63: "M2 4l8 4 8-4-3 10-5 3-5-3zM10 8v9",
  64: "M2 5h4l4 5 4-5h4M2 15h4l4-5 4 5h4",
  65: "M3 5l4 3 3-5 3 5 4-3-2 9H5zM6 17h8",
  66: "M5 17L15 3M5 5h4L2 13h3m10-6h3l-7 8h4",
  67: "M2 7h15l-4-4M18 13H3l4 4",
  68: "M4 4h12l-3 5 3 7H4l3-7zM4 4l12 12M16 4 4 16",
  69: "M2 6h4l4 5 4-5h4l-3 8-5 3-5-3zM10 3v4",
};

function initShareCard({capture, feet, getModel}) {
  const byId = id => document.getElementById(id);
  const dialog = byId("share-dialog");
  const preview = byId("share-preview");
  const status = byId("share-status");
  const actions = byId("share-actions");
  const save = byId("save-share");
  const engine = window.BuildEngine;
  const sans = '"Helvetica Neue","PingFang SC","Microsoft YaHei",sans-serif';
  const condensed = 'Impact,"Arial Narrow",Arial,sans-serif';
  const gold = "#f6d487", white = "#fffdf8", muted = "#c6bdb0";
  const tiers = [
    {name:"铜", color:"#da946c"}, {name:"银", color:"#d3dbe4"},
    {name:"金", color:"#ffd241"}, {name:"名人堂", color:"#d668ff"},
  ];
  let png, request;

  function drawBadge(ctx, x, y, badge) {
    const color = tiers[badge.tierIndex].color;
    ctx.save();
    ctx.translate(x, y);
    const border = ctx.createLinearGradient(0, 0, 0, 33);
    border.addColorStop(0, color);
    border.addColorStop(.5, color);
    border.addColorStop(1, color + "99");
    const shield = new Path2D("M1 1H29V19L15 32 1 19Z");
    ctx.fillStyle = color + "22";
    ctx.fill(shield);
    ctx.strokeStyle = border;
    ctx.lineWidth = 2;
    ctx.stroke(shield);
    ctx.fillStyle = color + "20";
    ctx.fill(new Path2D("M2 2H28L2 19Z"));
    ctx.translate(5, 4);
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.strokeStyle = color;
    ctx.stroke(new Path2D(badgeSymbols[badge.id]));
    ctx.restore();
  }

  function render(build) {
    const {body, values, steps, budget} = build;
    const model = getModel();
    const score = engine.score(model, values);
    const overall = Math.round(score.ovr);
    const type = "T" + score.type;
    const name = model.types[score.type].name;
    const title = type + " " + name;
    const boost = engine.breakers(model, values, steps);
    const badges = engine.badgeReport(body.height, values, boost.values).badges
      .filter(b => b.tierIndex >= 0).sort((a,b) => b.tierIndex - a.tierIndex);
    const columns = [boost.rows.slice(0, 11), boost.rows.slice(11)];
    const statsTop = 191, headingHeight = 25, groupGap = 8;
    const statHeight = columns[0].length * 44;
    const badgeTop = statsTop + statHeight + headingHeight * 3 + groupGap * 2 + 9;
    const badgeRows = Math.max(1, Math.ceil(badges.length / 12));
    const perRow = Math.max(10, Math.ceil(badges.length / badgeRows));
    const footer = badgeTop + 54 + badgeRows * 39 + 14;
    const height = footer + 70;
    const canvas = document.createElement("canvas");
    canvas.width = 480 * 3;
    canvas.height = height * 3;
    const ctx = canvas.getContext("2d");
    ctx.scale(3, 3);
    ctx.textBaseline = "middle";
    function text(value, x, y, font, color, align = "left", width = 432) {
      ctx.font = font;
      ctx.fillStyle = color;
      ctx.textAlign = align;
      ctx.fillText(value, x, y, width);
    }
    function rule(y) {
      ctx.fillStyle = "#ffeabe2b";
      ctx.fillRect(24, y, 432, 1);
    }
    function step(label, x, y, used, width = 24) {
      const key = width > 24;
      ctx.fillStyle = used ? gold : "#ffffff17";
      ctx.beginPath();
      ctx.roundRect(x, y - 8, width, 16, 3);
      ctx.fill();
      text(label, x + width / 2, y, key ? "bold 12px " + sans : "14px " + condensed,
        used ? "#241b0d" : "#d0cdc6", "center", width - 3);
    }
    const background = ctx.createRadialGradient(412, 38, 0, 412, 38, 338);
    background.addColorStop(0, "#3a3022");
    background.addColorStop(.65, "#171510");
    background.addColorStop(1, "#0b0b0d");
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, 480, height);
    ctx.letterSpacing = "1.8px";
    text("COURTLAB  ·  NBA 2K27", 24, 34, 'bold 13px ' + sans, gold);
    ctx.letterSpacing = "0px";
    // Fit the full type label beside the overall score without stretching the glyphs.
    ctx.font = "900 31px " + sans;
    const titleWidth = 310;
    const titleSize = Math.min(31, Math.floor(31 * titleWidth / ctx.measureText(title).width));
    text(title, 23, 75, "900 " + titleSize + "px " + sans, white, "left", titleWidth);
    const specs = [body.position, feet(body.height), body.weight + " lb", "臂展 " + feet(body.span)];
    let left = 24;
    for (const spec of specs) {
      text(spec, left, 115, '18px ' + condensed, "#e1d9cc");
      left += ctx.measureText(spec).width + 16;
    }
    ctx.save();
    ctx.font = 'bold 116px ' + condensed;
    ctx.textBaseline = "alphabetic";
    ctx.lineWidth = 2.3;
    ctx.strokeStyle = "#c29b53";
    ctx.translate(454, 117);
    ctx.scale(105 / ctx.measureText(overall).width, 88 / ctx.measureText(overall).actualBoundingBoxAscent);
    ctx.textAlign = "right";
    ctx.strokeText(overall, 0, 0);
    ctx.restore();
    rule(139);
    text("破帽", 24, 159, "bold 14px " + sans, white);
    text("基础值", 68, 159, "13px " + sans, muted);
    step("已用", 115, 159, true, 37);
    step("未用", 158, 159, false, 37);
    text("余 +N", 255, 159, "bold 13px " + sans, gold);
    text("单项剩余增量，不计预算", 456, 159, "13px " + sans, muted, "right");
    rule(179);

    for (const [side, rows] of columns.entries()) {
      const x = side ? 251 : 24;
      const spacing = statHeight / rows.length;
      let y = statsTop;
      let group;
      for (const [i, row] of rows.entries()) {
        const attr = engine.attrs[side * 11 + i];
        if (attr.group !== group) {
          if (group) y += groupGap;
          group = attr.group;
          text(group, x, y + 10, "bold 15px " + sans, gold);
          y += headingHeight;
        }
        const mid = y + 9;
        text(attr.name, x, mid, "500 15px " + sans, muted);
        text(row.final, x + 205, mid, "18px " + condensed, white, "right", 23);
        const track = x + 84, length = 86;
        const fill = ctx.createLinearGradient(track, 0, track + length, 0);
        fill.addColorStop(0, "#b88436");
        fill.addColorStop(1, "#ffe5a6");
        ctx.lineWidth = 4.5;
        ctx.lineCap = "round";
        ctx.strokeStyle = "#ffffff24";
        ctx.beginPath();
        ctx.moveTo(track, mid);
        ctx.lineTo(track + length, mid);
        ctx.stroke();
        ctx.strokeStyle = fill;
        ctx.beginPath();
        ctx.moveTo(track, mid);
        ctx.lineTo(track + length * row.final / 99, mid);
        ctx.stroke();
        const gainY = mid + 20;
        text(row.base, x, gainY, "14px " + condensed, muted);
        row.gains.forEach((gain, j) => {
          if (gain > 0) step("+" + gain, x + 22 + j * 27, gainY, j < row.applied);
        });
        const remaining = row.max - row.final;
        text(remaining ? "余 +" + remaining : "已满", x + 205, gainY, "bold 13px " + sans,
          remaining ? gold : muted, "right", 44);
        y += spacing;
      }
    }

    rule(badgeTop);
    text("徽章", 24, badgeTop + 27, "bold 16px " + sans, white);
    text(badges.length, 64, badgeTop + 27, "bold 19px " + condensed, gold);
    let right = 456;
    for (const [i, tier] of tiers.entries()) {
      const count = badges.filter(b => b.tierIndex === i).length;
      text(count, right, badgeTop + 27, "bold 17px " + condensed, tier.color, "right");
      right -= ctx.measureText(count).width + 6;
      text(tier.name, right, badgeTop + 27, "500 14px " + sans, muted, "right");
      right -= ctx.measureText(tier.name).width + 19;
    }
    badges.forEach((badge, i) => {
      drawBadge(ctx, 25 + (i % perRow) * 400 / (perRow - 1), badgeTop + 53 + Math.floor(i / perRow) * 39, badge);
    });
    if (!badges.length) text("暂无达标徽章", 24, badgeTop + 68, "15px " + sans, muted);

    rule(footer);
    const center = footer + 35;
    ctx.letterSpacing = "-1px";
    text("Court", 24, center, "italic 900 24px " + sans, white);
    text("Lab", 24 + ctx.measureText("Court").width, center, "italic 900 24px " + sans, gold);
    ctx.letterSpacing = "0px";
    const used = boost.used + " / " + budget;
    text(used, 456, center, "bold 21px " + condensed, gold, "right", 225);
    text("破帽", 446 - Math.min(ctx.measureText(used).width, 225), center, "bold 15px " + sans, muted, "right");
    preview.alt = title + "，估算总评 " + overall + "，达标徽章 " + badges.length + " 枚，破帽 " + used;
    save.download = "CourtLab-" + body.position + "-" + type + "-" + name + ".png";
    return canvas;
  }

  const scroll = preview.parentElement;
  const hintObserver = new ResizeObserver(() => {
    status.textContent = scroll.scrollHeight > scroll.clientHeight
      ? "上下滚动可预览整张分享卡。"
      : navigator.maxTouchPoints ? "可长按图片保存，或复制后粘贴到聊天中。" : "复制图片后可直接粘贴到聊天中。";
  });
  function reset() {
    hintObserver.disconnect();
    request = null;
    if (png) URL.revokeObjectURL(preview.src);
    png = null;
    preview.hidden = actions.hidden = true;
    preview.removeAttribute("src");
    save.removeAttribute("href");
  }
  byId("open-share").disabled = false;
  byId("open-share").addEventListener("click", () => {
    reset();
    const snapshot = capture();
    dialog.showModal();
    scroll.scrollTop = 0;
    if (!snapshot) {
      status.textContent = "当前没有可分享的分配，请检查体型并等待扫描完成。";
      return;
    }
    status.textContent = "正在生成分享卡…";
    const failure = "无法生成分享卡，请重试或更换浏览器。";
    request = snapshot;
    try {
      const canvas = render(snapshot);
      canvas.toBlob(blob => {
        if (!dialog.open || request !== snapshot) return;
        if (!blob) {
          status.textContent = failure;
          return;
        }
        png = blob;
        preview.src = save.href = URL.createObjectURL(blob);
        preview.width = canvas.width;
        preview.height = canvas.height;
        dialog.style.setProperty("--card-aspect", canvas.width / canvas.height);
        preview.hidden = actions.hidden = false;
        hintObserver.observe(scroll);
      }, "image/png");
    } catch {
      status.textContent = failure;
    }
  });
  byId("close-share").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    if (!dialog.open) reset();
  });
  byId("copy-share").addEventListener("click", async () => {
    hintObserver.disconnect();
    const image = png;
    try {
      await navigator.clipboard.write([new ClipboardItem({"image/png": image})]);
      if (image === png) status.textContent = "图片已复制，可直接粘贴到聊天中。";
    } catch {
      if (image === png) status.textContent = "无法直接复制，请长按图片或保存后分享。";
    }
  });
}
