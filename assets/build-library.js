"use strict";

// Each name owns one storage key, so saving in another tab cannot replace the whole list.
function initBuildLibrary({capture, restore, feet}) {
  const prefix = "courtlab:build:v1:";
  const byId = id => document.getElementById(id);
  const dialog = byId("build-library");
  const open = byId("open-library");
  const input = byId("build-name");
  const status = byId("library-status");
  const unavailable = "无法访问浏览器存储，仍可载入内置方案。";
  const invalid = "存档数据不完整或与当前建模规则不兼容，未载入。";

  // Store base ratings and breaker counts, never the post-breaker ratings.
  function centerBuild({height, weight, span, owner}, values, allocation, budget = 28) {
    return {
      body: {position: "C", height, weight, span},
      owner, mode: "max", edited: true,
      values, locks: values.map(() => false), steps: values.map((_, i) => allocation[i] ?? 0), budget
    };
  }
  function center(pass, body, variant, values, rebounds, threes = 0) {
    const allocation = {6: threes, 16: rebounds};
    if (pass === 89) allocation[8] = allocation[14] = 1;
    return {group: String(pass), variant, build: centerBuild(body, values, allocation)};
  }
  function tenCenter(body, variant, values, allocation) {
    return {group: "ten", variant, build: centerBuild(body, values, allocation, 10)};
  }
  const compact = {height: 82, weight: 237, span: 88, owner: 13};
  const quick = {...compact, weight: 235};
  const tall = {height: 84, weight: 234, span: 89, owner: 11};
  const tallT1 = {...tall, owner: 1};
  const light = {height: 84, weight: 231, span: 88};
  const highlightIndex = {上篮: 1, 突扣: 2, 原扣: 3, 背控: 4, 中投: 5, 罚球: 7, 内防: 11, 抢断: 13, 前板: 15};
  function lowHandle(variant, count, highlight, values, owner = tall.owner) {
    // These builds gain one point per defensive rebound breaker.
    const rebounds = 99 - values[16];
    const preset = center(77, {...tall, owner}, variant, values, rebounds, count - rebounds);
    return {...preset, group: "low", highlight};
  }
  const presets = new Map([
    ["ten-balanced", tenCenter(tallT1, "T1 均衡版 双板 91",
      [94,75,87,90,91,75,80,63,77,67,61,66,33,25,74,91,91,63,60,85,83], {11: 3, 14: 5, 17: 2})],
    ["ten-finish", tenCenter(tallT1, "T1 终结版 近投 96",
      [94,70,87,90,91,75,80,59,77,67,61,65,41,25,74,90,90,71,60,85,83], {0: 2, 11: 3, 14: 5})],
    ["ten-rebound", tenCenter(tallT1, "T1 篮板版 双板 93",
      [94,70,87,90,91,75,80,87,77,61,61,69,31,25,67,93,93,58,60,85,83], {11: 2, 14: 5, 17: 3})],
    ["ten-post", tenCenter(tall, "T11 背控进阶",
      [86,63,83,90,83,70,80,55,77,43,31,77,41,38,93,86,94,71,60,85,83], {0: 2, 2: 2, 4: 3, 15: 1})],
    ["ten-three", tenCenter({...light, owner: 5}, "T5 原生三分 82",
      [90,67,87,90,90,72,82,59,77,47,25,77,30,38,93,86,94,54,36,85,83], {15: 1, 17: 4, 18: 3})],
    ["ten-close", tenCenter({...light, owner: 1}, "T1 近投 94",
      [94,70,87,90,91,75,82,62,77,67,62,69,33,25,74,86,94,63,61,85,83], {11: 2, 14: 5, 15: 1, 17: 2})],
    ["pass77-1", center(77, compact, "",
      [75,50,68,65,50,70,80,57,77,52,41,77,41,48,93,90,98,71,70,85,83], 1)],
    ["pass77-2", center(77, quick, "",
      [75,50,70,65,50,70,80,61,77,52,46,77,46,48,93,90,97,76,71,85,83], 2)],
    ["pass77-balanced", center(77, tall, "均衡",
      [85,60,73,90,65,70,80,59,77,48,32,77,42,38,93,90,95,72,62,85,83], 4)],
    ["pass77-drive80", center(77, tall, "突扣增强",
      [85,60,80,90,60,70,80,55,77,48,31,77,41,38,93,90,95,71,60,85,83], 4)],
    ["pass77-close86", center(77, tall, "近投增强",
      [86,61,73,90,65,70,80,57,77,48,31,77,41,38,93,90,95,71,62,85,83], 4)],
    ["pass77-paint", center(77, tall, "篮下强化",
      [90,65,75,90,65,70,80,60,77,45,31,77,41,38,93,90,94,71,62,85,83], 5)],
    ["pass77-drive87", center(77, tall, "省帽突扣",
      [85,67,87,90,60,66,76,52,77,52,31,77,41,38,93,90,94,71,59,85,83], 5, 1)],
    ["pass77-fast87", center(77, tall, "突扣强化",
      [85,67,87,90,60,61,71,71,77,52,32,77,42,38,93,90,94,72,62,85,83], 5, 2)],
    ["pass77-all", center(77, tall, "全能终结",
      [90,67,87,90,65,55,65,58,77,52,31,77,41,38,93,90,94,71,62,85,83], 5, 3)],
    ["center-3", center(89, compact, "",
      [75,50,68,63,50,70,80,57,87,52,41,77,41,47,92,90,98,71,63,85,83], 1)],
    ["center-4", center(89, quick, "",
      [75,50,68,63,50,70,80,59,87,52,45,77,45,47,92,90,97,75,71,85,83], 2)],
    ["center-7", center(89, tall, "",
      [85,60,73,90,65,70,80,59,87,52,32,77,42,37,92,90,94,72,62,85,83], 5)],
    ["center-7-drive", center(89, tall, "突扣增强",
      [85,60,80,90,60,70,80,55,87,52,31,77,41,37,92,90,94,71,60,85,83], 5)],
    ["center-7-close", center(89, tall, "近投增强",
      [86,61,73,90,65,70,80,57,87,52,31,77,41,37,92,90,94,71,62,85,83], 5)],
    ["center-9-paint", center(89, tall, "篮下强化",
      [90,65,75,90,65,61,71,60,87,52,31,77,41,37,92,90,94,71,62,85,83], 5, 2)],
    ["center-9-drive", center(89, tall, "省帽突扣",
      [85,67,87,90,60,61,71,49,87,52,31,77,41,37,92,90,94,71,57,85,83], 5, 2)],
    ["center-10-drive", center(89, tall, "突扣强化",
      [85,67,87,90,60,55,65,65,87,52,32,77,42,38,92,90,94,72,62,85,83], 5, 3)],
    ["center-11", center(89, tall, "全能终结",
      [90,67,87,90,65,50,59,51,87,52,31,77,41,37,92,90,94,71,62,85,83], 5, 4)],
    ["low-4", lowHandle("篮下省帽", 4, "突扣",
      [90,65,75,90,65,70,80,65,77,42,32,77,42,38,90,90,95,72,62,85,83])],
    ["low-5", lowHandle("极限省帽", 5, "突扣",
      [90,67,87,90,65,70,80,59,77,47,31,77,41,38,88,90,94,71,62,85,83])],
    ["low-6", lowHandle("高性价比", 6, "突扣",
      [90,67,87,90,65,66,76,58,77,47,31,77,41,37,90,90,94,71,62,85,83])],
    ["low-7", lowHandle("推荐均衡", 7, "罚球",
      [90,67,87,90,65,61,71,85,77,47,32,77,42,38,90,90,94,72,62,85,83])],
    ["low-rebound", lowHandle("双板强化", 8, "前板",
      [90,67,87,90,65,55,65,59,77,47,32,77,42,38,90,93,94,72,62,85,83])],
    ["low-dunk", lowHandle("原扣强化", 8, "原扣",
      [90,67,87,93,65,55,65,66,77,47,32,77,42,38,90,90,94,72,62,85,83])],
    ["low-rim", lowHandle("保留护框", 8, "罚球",
      [90,67,87,90,65,55,65,75,77,47,31,77,41,38,93,90,94,71,62,85,83])],
    ["low-light", lowHandle("轻度调整", 8, "内防",
      [90,67,87,90,65,55,65,59,77,47,32,80,42,38,92,90,94,72,62,85,83])],
    ["low-defense", lowHandle("内防强化", 8, "内防",
      [90,70,87,90,65,55,65,70,77,47,32,82,42,38,90,90,94,72,62,85,83])],
    ["low-layup", lowHandle("突破强化", 8, "上篮",
      [90,83,87,90,65,55,65,61,77,47,32,77,42,38,90,90,94,72,62,85,83])],
    ["low-post", lowHandle("背身强化", 8, "背控",
      [90,67,87,90,80,55,65,59,77,47,31,77,41,38,90,90,94,71,62,85,83], 5)],
    ["low-steal", lowHandle("抢断强化", 8, "抢断",
      [90,67,87,90,65,55,65,69,77,47,31,77,41,60,90,90,94,71,62,85,83])],
    ["low-mid", lowHandle("投射强化", 8, "中投",
      [90,67,87,90,65,70,65,71,77,47,31,77,41,38,90,90,94,71,62,85,83])]
  ]);

  function notify(text, error = false) {
    status.classList.toggle("error", error);
    status.textContent = text;
  }
  let pending;
  function setPending(request) {
    pending = request;
    open.disabled = !!request;
    byId("library-loading").hidden = !request;
    for (const section of dialog.querySelectorAll("section")) section.inert = !!request;
  }
  async function load(build) {
    if (pending) return;
    const request = new AbortController();
    setPending(request);
    let loaded;
    try {
      loaded = await restore(build, request.signal);
    } finally {
      if (pending === request) setPending(null);
    }
    if (request.signal.aborted) return;
    if (!loaded) {
      if (dialog.open) notify(invalid, true);
      return;
    }
    if (dialog.open) {
      dialog.close();
      byId("tab-editor").focus({preventScroll: true});
    }
  }
  function read(name) {
    const raw = localStorage.getItem(prefix + name);
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  function entry(name, build, preset = null) {
    const row = byId("build-entry").content.firstElementChild.cloneNode(true);
    const button = row.querySelector(".load-build");
    const remove = row.querySelector(".delete-build");
    const {body, steps, values} = build || {};
    const summary = row.querySelector("small");
    const validSummary = body && typeof body.position === "string" &&
      [body.height, body.weight, body.span].every(Number.isInteger) &&
      [steps, values].every(a => Array.isArray(a) && a.length === 21 && a.every(Number.isInteger));
    row.querySelector("strong").textContent = name;
    if (validSummary) {
      const size = body.weight + " 磅 · 臂展 " + feet(body.span);
      if (preset?.group === "ten") {
        const left = build.budget - steps.reduce((a,b) => a+b, 0);
        summary.textContent = size + " · 三分 " + values[6] + " · 余 " + left + " 枚";
      } else if (preset) {
        const speed = "速度 " + values[17];
        const mobility = speed + " · 敏捷 " + values[18];
        if (body.height === 84) {
          const {highlight} = preset;
          summary.textContent = highlight
            ? "控球 " + values[9] + " · 盖帽 " + values[14]
            : "近投 " + values[0] + " · 突扣 " + values[2] + " · 原扣 " + values[3];
          const span = document.createElement("span");
          span.className = "preset-mobility";
          span.textContent = highlight
            ? speed + " · " + highlight + " " + values[highlightIndex[highlight]]
            : mobility;
          summary.append(span);
        } else {
          summary.textContent = size + " · " + mobility;
        }
      } else {
        summary.textContent = body.position + " " + feet(body.height) + " · " + size + " · 破帽 " + steps.reduce((a,b) => a+b, 0) + " 枚";
      }
    } else {
      summary.textContent = "无法读取此存档";
      button.disabled = true;
    }
    if (preset) {
      remove.remove();
      button.addEventListener("click", () => load(build));
    } else {
      button.addEventListener("click", () => {
        let saved;
        try {
          saved = read(name);
        } catch {
          return notify(unavailable, true);
        }
        load(saved);
      });
      remove.setAttribute("aria-label", "删除存档 " + name);
      remove.addEventListener("click", () => {
        if (!confirm("删除本地存档「" + name + "」？")) return;
        try {
          localStorage.removeItem(prefix + name);
        } catch {
          return notify("无法删除此存档，请检查浏览器存储权限。", true);
        }
        notify("已删除「" + name + "」。");
        listSaved();
        input.focus();
      });
    }
    return row;
  }
  function listSaved() {
    const list = byId("saved-builds");
    list.replaceChildren();
    byId("library-empty").hidden = true;
    try {
      const names = Object.keys(localStorage)
        .filter(key => key.startsWith(prefix))
        .map(key => key.slice(prefix.length)).sort((a,b) => a.localeCompare(b, "zh-CN"));
      for (const name of names) list.append(entry(name, read(name)));
      byId("library-empty").hidden = names.length > 0;
    } catch {
      notify(unavailable, true);
    }
  }
  byId("save-build").addEventListener("submit", event => {
    event.preventDefault();
    const name = input.value.trim();
    if (!name) {
      input.focus();
      return notify("请输入存档名称。", true);
    }
    const build = capture();
    if (!build) return notify("当前没有可保存的分配，请检查体型并等待扫描完成。", true);
    try {
      const key = prefix + name;
      if (localStorage.getItem(key) !== null && !confirm("覆盖已有本地存档「" + name + "」？")) return;
      localStorage.setItem(key, JSON.stringify(build));
    } catch {
      return notify("保存失败，请检查浏览器存储权限和可用空间。", true);
    }
    input.value = "";
    notify("已保存「" + name + "」。");
    listSaved();
  });
  const groupButtons = dialog.querySelectorAll("[data-preset-group]");
  function showPresets(selectedGroup) {
    for (const button of groupButtons) {
      button.setAttribute("aria-pressed", button.dataset.presetGroup === selectedGroup);
    }
    byId("low-preset-note").hidden = selectedGroup !== "low";
    byId("ten-preset-note").hidden = selectedGroup !== "ten";
    const list = byId("preset-builds");
    list.replaceChildren();
    for (const preset of presets.values()) {
      if (preset.group !== selectedGroup) continue;
      const {build, variant} = preset;
      const count = build.steps.reduce((a,b) => a+b, 0);
      const title = [feet(build.body.height) + " 中锋", variant, count + " 枚破帽"].filter(Boolean).join(" · ");
      list.append(entry(title, build, preset));
    }
  }
  for (const button of groupButtons) {
    button.addEventListener("click", () => showPresets(button.dataset.presetGroup));
  }
  open.disabled = false;
  open.addEventListener("click", () => {
    notify("");
    listSaved();
    dialog.showModal();
    dialog.scrollTop = 0;
  });
  function cancelLoad() {
    pending?.abort();
    setPending(null);
  }
  dialog.addEventListener("cancel", cancelLoad);
  byId("close-library").addEventListener("click", () => {
    cancelLoad();
    dialog.close();
  });
  window.addEventListener("storage", event => {
    if (dialog.open && (event.key === null || event.key.startsWith(prefix))) listSaved();
  });

  const linked = presets.get(new URLSearchParams(location.search).get("build"));
  showPresets(linked?.group ?? "77");
  if (linked) load(linked.build);
  return !!linked;
}
