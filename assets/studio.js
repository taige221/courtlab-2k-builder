(() => {
  "use strict";
  const byId = (id) => document.getElementById(id);
  const engine = window.BuildEngine;
  const icon = (id) => '<svg aria-hidden="true"><use href="#' + id + '"/></svg>';
  const escape = (value) =>
    String(value).replace(
      /[&<>"']/g,
      (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch])
    );
  const positions = { PG: "控球后卫", SG: "得分后卫", SF: "小前锋", PF: "大前锋", C: "中锋" };
  const templateModes = [
    { key: "min60", label: "成型最省点 · 60 总评" },
    { key: "maxAny", label: "成型高投入" },
    { key: "min99", label: "99 省点" },
    { key: "max", label: "99 高投入" },
  ];
  let scan, selected, values, mode, edited, report;
  let draftInput = null;
  let locks = [],
    steps = [],
    budget = 28,
    boost;
  const blankLocks = () => engine.attrs.map(() => false);
  const blankSteps = () => engine.attrs.map(() => 0);
  let scanOrder = [];
  let notice = "";
  const memory = new Map();
  const editOwnerByCard = new Map();
  let exactService = false;
  let remainingService = false, remainingState, remainingTimer;
  const jobs = new Map();
  const exactModes = ["min60", "maxAny", "min99", "max"];
  const minimizesPoints = (key) => key === "min60" || key === "min99";
  const solverKey = (type, key) => type.id + ":" + key;
  const feet = (inches) => Math.floor(inches / 12) + "′" + (inches % 12) + "″";
  const currentBody = () => ({
    position: byId("position").value,
    height: Number(byId("height").value),
    weight: byId("weight").valueAsNumber,
    span: Number(byId("span").value),
  });
  const label = (type) => type.name || "类型 T" + type.id;
  const topAttribute = (type) => type.weights.indexOf(Math.max(...type.weights));
  const validTemplate = (vector) => Array.isArray(vector) && vector.length === engine.attrs.length;
  let workspaceScrollY, workspaceAligned = false, draftVisible = false;
  function alignWorkspace() {
    byId("workspace").scrollIntoView({behavior:"instant",block:"start"});
    workspaceScrollY = window.scrollY;
    workspaceAligned = true;
  }
  function showTab(tab, scrollToWorkspace = false) {
    const pinned = bodyPanel.getBoundingClientRect().top <= 0;
    const editing = tab.id === "tab-editor";
    const compact = tab.id === "tab-types" || editing;
    for (const button of byId("workspace-tabs").querySelectorAll('[role="tab"]')) {
      const active = button === tab;
      button.setAttribute("aria-selected", String(active));
      button.tabIndex = active ? 0 : -1;
      byId(button.getAttribute("aria-controls")).hidden = !active;
    }
    byId("view-title").textContent = tab.textContent;
    bodyPanel.classList.toggle("ranking", compact);
    bodyPanel.classList.toggle("editing", editing);
    byId("body-toggle").hidden = !compact || (editing && wideEditor.matches);
    setBodyExpanded(byId("body-toggle").hidden || !form.checkValidity());
    byId("type-picker").open = false;
    if (pinned || compact || scrollToWorkspace) alignWorkspace();
  }
  function renderPotential({ceilings,badges,joint,jointReport,takeovers}) {
    const witnessOpen = byId("potential-view").querySelector(".joint-build")?.open;
    const available = takeovers.filter(t=>t.reachable).length;
    const groups = attrGroups();
    const groupBlock = (title,body) => `<section class="potential-group"><h4>${escape(title)}</h4>${body}</section>`;
    const bars = groups.map(group => groupBlock(group, '<dl class="cap-bars">' + engine.attrs.map((attr,i) => {
      if (attr.group !== group) return "";
      const cap = ceilings[i];
      return `<div><dt>${escape(attr.name)}</dt><dd><i aria-hidden="true" style="--fill:${100*(cap-25)/74}%"></i><b>${cap}</b></dd></div>`;
    }).join("") + "</dl>")).join("");
    const badgeGroups = groups.map(group => groupBlock(group, '<div class="potential-chips">' +
      badges.filter(b=>b.group===group).map(b=>`<span class="badge-chip tier-${b.tierIndex}">${escape(b.name)} <b>${escape(b.tier)}</b></span>`).join("") + "</div>")).join("");
    const witness = joint.map((r,i)=>`<div><dt>${escape(engine.attrs[i].name)}</dt><dd>${r}</dd></div>`).join("");
    const jointTiers = ["青铜","白银","黄金","名人堂"].map((tier,i)=>
      tier + " " + jointReport.badges.filter(b=>b.tierIndex===i).length + " 枚").join(" · ");
    const takeoverGroups = [...new Set(takeovers.map(t=>t.group))].map(group => groupBlock(group,
      '<ul class="takeover-list">' + takeovers.filter(t=>t.group===group).map(t=>{
        const gates = t.requirements.map(r=>engine.attrs[r.index].name + " ≥ " + r.min)
          .join(t.requirements[0]?.next === "OR" ? " 或 " : " 且 ");
        return `<li><div><strong lang="en">${escape(t.name)}</strong><span class="takeover-status ${t.reachable ? "reachable" : ""}">${t.reachable ? "可达" : "不可达"}</span></div>
          <p>${escape(t.effect)}</p><small>${escape(gates || "无属性门槛")}</small></li>`;
      }).join("") + "</ul>")).join("");
    byId("potential-view").innerHTML = `
      <div class="potential-columns">
        <section class="panel potential-card">
          <header><h3>${icon("sliders")}最大属性</h3><b>${ceilings.length} 项</b></header>
          <p>从 25 起分配，计入体型、联动和 99 总评预算。每项单独取最高值。</p>
          ${bars}
        </section>
        <section class="panel potential-card">
          <header><h3>${icon("shield")}最多徽章</h3><b id="potential-badge-count">${jointReport.unlocked} 枚</b></header>
          <p>同一套基础分配最多可达 ${jointReport.unlocked} 枚。下表显示各枚徽章单独可达的最高等级。</p>
          <details class="joint-build"${witnessOpen ? " open" : ""}><summary>查看同时达成 ${jointReport.unlocked} 枚的分配</summary><p>${jointTiers}</p><dl>${witness}</dl></details>
          ${badgeGroups}
        </section>
      </div>
      <section class="panel potential-card takeover-card">
        <header><h3>${icon("bolt")}主宰潜能</h3><b>${available} / ${takeovers.length} 项可达</b></header>
        <p>按当前体型分别检查每项主宰的基础属性门槛。</p>
        <div class="takeover-grid">${takeoverGroups}</div>
      </section>`;
  }
  function showEditMessage(message) {
    const box = byId("edit-message");
    if (!box) return;
    box.textContent = box.title = message;
    box.hidden = !message;
    box.scrollTop = 0;
  }
  function rowFeedback(index, message) {
    const row = index == null ? null : byId("link-note-" + index);
    const previous = byId("detail").querySelector(".link-note:not([hidden])");
    if (previous && previous !== row) {
      previous.hidden = true;
      previous.textContent = "";
    }
    if (row) {
      row.textContent = message;
      row.hidden = !message;
      // Desktop reserves one line above the grid so a linked edit never displaces its controls.
      if (wideEditor.matches) showEditMessage(message && !notice.startsWith(message) ? message : notice);
    }
  }
  function setNotice(message) {
    rowFeedback(null, "");
    notice = message;
    byId("live").textContent = message;
    showEditMessage(message);
  }
  function setFormNote(message) {
    byId("form-note").hidden = !message;
    byId("form-note").textContent = message;
  }
  function updateLength(key, [low, high], requested) {
    const field = byId(key);
    const previous = requested ?? (field.value ? Number(field.value) : engine.defaults[key]);
    if (field.options[0]?.value !== String(low) || field.options[field.length - 1]?.value !== String(high)) {
      field.replaceChildren(...Array.from({ length: high - low + 1 }, (_, i) => new Option(feet(low + i), low + i)));
    }
    const inches = Math.min(high, Math.max(low, previous));
    field.value = inches;
    field.title = feet(low) + " – " + feet(high);
    byId(key + "-equiv").textContent = (inches * 2.54).toFixed(1) + " cm";
    return inches;
  }
  function updateFields(adjustWeight, body) {
    const position = byId("position").value;
    const height = updateLength("height", engine.ranges({ position }).height, body?.height);
    const ranges = engine.ranges({ position, height });
    updateLength("span", ranges.span, body?.span);
    const weight = byId("weight");
    const [low, high] = ranges.weight;
    weight.min = low;
    weight.max = high;
    if (adjustWeight && Number.isFinite(weight.valueAsNumber)) {
      weight.value = Math.min(high, Math.max(low, weight.valueAsNumber));
    }
    weight.title = low + "–" + high + " lb";
    byId("weight-equiv").textContent = weight.value ? (weight.valueAsNumber * 0.45359237).toFixed(1) + " kg" : "";
  }
  const iconFor = (type) =>
    [
      "target",
      "bolt",
      "shield",
      "nodes",
      "court",
      "ball",
      "nodes",
      "layers",
      "shield",
      "court",
      "bolt",
      "target",
      "layers",
      "ball",
      "court",
    ][type.id % 15];
  function typeHint(type) {
    let text = "60 总评 · 暂无模板";
    if (type.alias != null) text = "与 T" + type.alias + " 同权重";
    else if (type.min60) {
      const points = type.min60.reduce((sum, r) => sum + r - 25, 0);
      text = "60 总评 · " + (type.certified.min60 ? "最低 " : "候选 ") + points + " 点";
    } else if (type.certified.min60) text = "60 总评 · 已证无解";
    const pending = templateModes.find((m) => jobs.get(solverKey(type, m.key))?.pending);
    return pending ? text + " · " + pending.label + "精算中" : text;
  }
  function refreshTypeHint(type) {
    const hint = byId("type-list").querySelector('[data-type="' + type.id + '"] .type-hint');
    if (hint) hint.textContent = "T" + type.id + " · " + typeHint(type);
  }
  function renderTypes() {
    byId("type-choice").textContent = "T" + selected.id + (selected.name ? " · " + selected.name : "");
    const found = scanOrder.filter((type) =>
      templateModes.some((m) => validTemplate(type[m.key]))
    ).length;
    byId("type-count").textContent = found + " / " + scanOrder.length;
    byId("type-count").title = "找到模板的类型 / 权重去重后的类型";
    const types = byId("rank-types").checked ? rankedTypes() : scanOrder;
    byId("type-list").innerHTML = types
      .map((type) => {
        const text = typeHint(type);
        return (
          '<button type="button" class="type-item" data-type="' +
          type.id +
          '" aria-pressed="' +
          (type.id === selected.id) +
          '"><span class="type-ico">' +
          icon(iconFor(type)) +
          '</span><span><span class="type-name">' +
          escape(label(type)) +
          '</span><span class="type-hint">T' +
          type.id +
          " · " +
          escape(text) +
          "</span></span>" +
          icon("chev") +
          "</button>"
        );
      })
      .join("");
  }
  function loadWeightTypes(uniqueTypes) {
    const picker = byId("weight-type");
    const previous = picker.value === "" ? null : scan.types[Number(picker.value)];
    picker.replaceChildren(new Option("跟随所选类型", ""), ...uniqueTypes.map(type =>
      new Option("单独查看 T" + type.id + (type.name ? " · " + type.name : ""), type.id)
    ));
    if (previous) picker.value = String(previous.alias ?? previous.id);
    byId("weight-panel").hidden = !uniqueTypes.length;
    byId("weight-export").hidden = true;
    byId("weight-copy-label").textContent = "复制完整权重矩阵";
  }
  function signedWeight(value) {
    const magnitude = Math.abs(value).toFixed(2);
    return magnitude === "0.00" ? magnitude : (value > 0 ? "+" : "-") + magnitude;
  }
  function referenceGains(weights) {
    const maximum = Math.max(...weights);
    return weights.map(weight => engine.breakerGain(weight, maximum, 25, 99));
  }
  function weightOrder(weights, order) {
    const indices = weights.map((_, i) => i);
    if (order === "original") return indices;
    const direction = order === "asc" ? 1 : -1;
    return indices.sort((a,b) => direction * (weights[a] - weights[b]) || a - b);
  }
  function weightTier(weight) {
    return weight >= 7 ? "weight-high" : weight >= 3 ? "weight-mid" : "weight-low";
  }
  function weightBar(weight, maximum) {
    const percent = maximum ? 100 * weight / maximum : 0;
    return `<i class="weight-track" aria-hidden="true"><i style="width:${percent}%"></i></i>`;
  }
  function rankedTypes() {
    const attribute = Number(byId("rank-attribute").value);
    const weights = scan.types.map(type => type.weights[attribute]);
    return weightOrder(weights, byId("rank-weight-order").value)
      .map(index => scan.types[index])
      .filter(type => type.alias == null);
  }
  function renderTypeRanking() {
    const attribute = Number(byId("rank-attribute").value);
    const types = rankedTypes();
    const maximum = Math.max(...types.map(type => type.weights[attribute]));
    byId("weight-basis").textContent = engine.attrs[attribute].name + "原始权重 · " + types.length + " 种类型";
    byId("weight-ranking").innerHTML = types.map(type => {
      const weight = type.weights[attribute];
      return `<li class="type-rank">
        <button type="button" class="ranked-type ${weightTier(weight)}" data-ranked-type="${type.id}" aria-pressed="${type.id === selected.id}">
          <b>T${type.id}</b>
          <span class="rank-type-name">${escape(type.name)}</span>
          <strong class="rank-weight">${weight.toFixed(2)}</strong>
          ${weightBar(weight, maximum)}
        </button>
      </li>`;
    }).join("");
  }
  function renderWeightRanking(viewed) {
    const current = byId("rank-current");
    current.disabled = viewed.id !== report?.type;
    if (current.disabled && current.checked)
      byId("weight-panel").querySelector('[name="breaker-ranking"][value="weight"]').checked = true;

    const byType = byId("rank-types").checked;
    byId("type-ranking-tools").hidden = !byType;
    byId("weight-basis").hidden = byType;
    if (byType) return renderTypeRanking();

    let basis, gains;
    if (current.checked) {
      gains = boost.rows.map(row => row.gains[row.applied] ?? 0);
      basis = "当前分配 · 下一枚增量从小到大";
      if (budget === boost.used) basis += "。预算已用完，以下为再获得一枚时的增量";
    } else {
      gains = referenceGains(viewed.weights);
      basis = "统一从 25 起，上限 99 · 首枚增量从小到大";
      if (current.disabled) basis += report ? "。查看成型 T" + report.type + " 可比较实际增量。" : "。载入基础分配后可比较实际增量。";
    }
    const maximum = Math.max(...gains);
    byId("weight-basis").textContent = basis + " · 最高 +" + maximum;
    const rows = viewed.weights.map((weight,index) => ({weight, index, gain:gains[index]}));
    rows.sort((a,b) => (current.checked ? a.gain - b.gain : 0) || b.weight - a.weight || a.index - b.index);
    byId("weight-ranking").innerHTML = rows.map(({weight, index, gain}) => {
      const best = gain > 0 && gain === maximum;
      const from = current.checked ? boost.rows[index].final : null;
      return `<li${best ? ' class="best-gain"' : ""}>
        <span class="rank-name">${escape(engine.attrs[index].name)}</span>
        <strong class="rank-gain">+${gain}</strong>
        <small>权重 ${weight.toFixed(2)}</small>
        ${from == null ? "" : `<small class="rank-next">${from} → ${from + gain}</small>`}
        <span class="gain-track" aria-hidden="true"><i style="width:${maximum ? 100 * gain / maximum : 0}%"></i></span>
      </li>`;
    }).join("");
  }
  async function copyWeightMatrix() {
    const model = scan;
    const relative = engine.relativeWeights(model);
    const header = ["属性", ...model.types.map(t => "T" + t.id)].join("\t");
    const matrix = (rows, format) => engine.attrs.map((attr,i) =>
      [attr.name, ...rows.map(row => format(row[i]))].join("\t"));
    const text = [
      feet(model.body.height) + " 原始权重", header, ...matrix(model.weights, w => w.toFixed(2)),
      "", "首枚破帽增量（统一从 25 起算，上限 99）", header, ...matrix(model.weights.map(referenceGains), gain => "+" + gain),
      "", feet(model.body.height) + " 相对权重（原始权重 − 同身高全部类型均值）", header, ...matrix(relative, signedWeight)
    ].join("\n");
    const output = byId("weight-export"), label = byId("weight-copy-label");
    try {
      await navigator.clipboard.writeText(text);
      if (model !== scan) return;
      output.hidden = true;
      label.textContent = "已复制完整权重矩阵";
    } catch {
      if (model !== scan) return;
      output.value = text;
      output.hidden = false;
      output.focus({preventScroll:true});
      output.select();
      label.textContent = "已选中矩阵，可手动复制";
    }
  }
  function renderWeightPanel() {
    const picker = byId("weight-type");
    const actual = report ? scan.types[report.type] : null;
    picker.options[0].textContent = "跟随所选类型 · T" + selected.id;
    const viewed = picker.value === "" ? selected : scan.types[Number(picker.value)];
    const context = byId("weight-context");
    const notes = [];
    if (viewed.id !== selected.id) notes.push("单独查看 T" + viewed.id);
    if (actual && actual.id !== selected.id) notes.push("当前成型 T" + actual.id);
    context.hidden = !notes.length;
    context.textContent = notes.join(" · ");
    renderWeightRanking(viewed);
    const compare = byId("weight-compare");
    compare.disabled = !actual || viewed.id === actual.id;
    if (compare.disabled) compare.checked = false;
    byId("weight-height").textContent = feet(scan.body.height);
    byId("weight-compare-label").textContent = actual ? "与实际成型 T" + actual.id + " 对比" : "当前尚无成型分配";

    const order = byId("weight-panel").querySelector('input[name="weight-sort"]:checked').value;
    const indices = weightOrder(viewed.weights, order);
    const columns = compare.checked ? [viewed, actual] : [viewed];
    // A common scale keeps bar lengths comparable across types at this height.
    const max = Math.max(1, ...scan.types.map(type => Math.max(...type.weights)));
    const cell = weight => `<td class="${weightTier(weight)}"><span>${weight.toFixed(2)}</span>${weightBar(weight, max)}</td>`;
    const rows = indices.map(i => `<tr><th scope="row">${escape(engine.attrs[i].name)}</th>${columns.map(t => cell(t.weights[i])).join("")}</tr>`);
    const headers = columns.map(t => `<th scope="col">T${t.id}</th>`).join("");
    const totals = columns.map(t => `<td>${t.weights.reduce((sum,w) => sum + w, 0).toFixed(2)}</td>`).join("");
    byId("weight-table").innerHTML = `<thead><tr><th scope="col">${indices.length} 项属性</th>${headers}</tr></thead><tbody>${rows.join("")}</tbody><tfoot><tr><th scope="row">原始权重合计</th>${totals}</tr></tfoot>`;
  }
  function selectType(type, originalId = editOwnerByCard.get(type.id) ?? type.id, preserveInputs = false) {
    selected = type;
    editOwnerByCard.set(type.id, originalId);
    const saved = memory.get(originalId);
    if (saved) {
      ({ mode, edited, notice } = saved);
      values = saved.values?.slice() || type[mode]?.slice() || null;
      locks = saved.locks.slice();
      steps = saved.steps.slice();
      budget = saved.budget;
      if (saved.body !== scan.body) {
        const messages = [];
        if (saved.values) {
          values = engine.fitToBody(scan, saved.values, locks);
          edited = saved.edited || !sameValues(values, type[mode]);
          const cuts = values.flatMap((value,i) => value < saved.values[i] ? [ratingChange(i,saved.values[i],value)] : []);
          if (cuts.length) messages.push("按新体型约束调低了" + cuts.join("、") + "。");
          const dropped = normalizeBreakers();
          if (dropped) messages.push("已退回 " + dropped + " 个破帽点。");
        }
        notice = messages.join(" ");
      }
    } else {
      locks = blankLocks();
      steps = blankSteps();
      budget = 28;
      mode = "min60";
      values = type[mode]?.slice() || null;
      edited = false;
      notice = "";
    }
    renderTypes();
    renderDetail(preserveInputs);
    storeSelection();
    solveMissingMinimum();
  }
  function solveMissingMinimum() {
    if (
      exactService &&
      selected &&
      selected.alias == null &&
      mode === "min60" &&
      !values &&
      !selected.certified.min60 &&
      !jobs.has(solverKey(selected, mode))
    )
      solve();
  }
  function allocation() {
    return {
      values: values?.slice(),
      mode,
      edited,
      budget,
      locks: locks.slice(),
      steps: steps.slice(),
    };
  }
  function storeSelection() {
    memory.set(editOwnerByCard.get(selected.id), {body: scan.body, notice, ...allocation()});
  }
  const attrGroups = () => [...new Set(engine.attrs.map((a) => a.group))];
  function budgetControls() {
    return (
      '<section class="breaker-controls" aria-labelledby="breaker-title"><div class="breaker-head"><h3 id="breaker-title">' +
      icon("bolt") +
      '破帽</h3><button class="utility" type="button" data-clear-breakers>清空破帽</button></div>' +
      '<div class="budget-values"><label for="breaker-budget">本类型预算 <input id="breaker-budget" type="number" min="0" step="1"></label>' +
      '<span>已用 <b id="breaker-used"></b></span><span>剩余 <b id="breaker-left"></b></span></div>' +
      "</section>"
    );
  }
  function normalizeBreakers() {
    const requested = steps.reduce((total, count) => total + count, 0);
    boost = engine.breakers(scan, values, steps);
    steps = boost.counts.slice();
    return Math.max(0, requested - boost.used);
  }
  function syncRails() {
    const remaining = budget - boost.used;
    byId("breaker-used").textContent = boost.used;
    byId("breaker-left").textContent = remaining;
    byId("detail").querySelector("[data-clear-breakers]").disabled = boost.used === 0;
    for (const [i, row] of boost.rows.entries()) {
      const name = engine.attrs[i].name;
      const lock = byId("detail").querySelector('[data-lock="' + i + '"]');
      const lockLabel = (locks[i] ? "解锁" : "锁定") + name + "基础值";
      lock.innerHTML = icon(locks[i] ? "lock" : "unlock");
      lock.setAttribute("aria-label", lockLabel);
      lock.setAttribute("aria-pressed", String(locks[i]));
      lock.title = lockLabel;
      const result = byId("detail").querySelector('[data-result="' + i + '"]');
      result.innerHTML = "<span>" + row.base + "</span> → <b>" + row.final + "</b>";
      result.setAttribute("aria-label", "基础 " + row.base + "，破帽后 " + row.final);
      result.classList.toggle("boosted", row.applied > 0);
      const overview = byId("overview-" + i);
      overview.querySelector("b").textContent = row.final;
      overview.querySelector("small").textContent = "/" + scan.caps[i];
      overview.classList.toggle("boosted", row.applied > 0);
      overview.style.setProperty("--fill", 100 * (row.final - 25) / 74 + "%");
      overview.setAttribute("aria-label", `调整${name}，破帽后 ${row.final}，体型上限 ${scan.caps[i]}`);
      byId("detail").querySelector('[data-max="' + i + '"]').textContent = "最高 " + row.max;
      byId("detail")
        .querySelectorAll('[data-attr="' + i + '"]')
        .forEach((button, j) => {
          const level = j + 1;
          const gain = row.gains[j];
          const active = level <= row.applied;
          const blocked = gain <= 0 || level - row.applied > remaining;
          button.disabled = blocked && !active;
          button.setAttribute("aria-pressed", String(active));
          button.textContent = gain ? "+" + gain : "—";
          button.title =
            name +
            " · 第 " +
            level +
            " 段 · " +
            (gain ? "+" + gain : "已达上限") +
            " · " +
            (active ? "从此段撤回" : blocked ? "不可分配" : "分配至此段");
          button.setAttribute("aria-label", button.title);
        });
    }
  }
  function toggleLock(index) {
    locks[index] = !locks[index];
    syncRails();
    refreshAllocation();
    const text = engine.attrs[index].name + "基础值已" + (locks[index] ? "锁定" : "解锁") + "。";
    setNotice(text);
    storeSelection();
  }
  function updateBreakerSelection(message) {
    normalizeBreakers();
    if (byId("rank-current").checked) renderWeightPanel();
    syncRails();
    refreshBadges(byId("badge-details")?.open);
    setNotice(message);
    storeSelection();
  }
  function applyStep(index, level) {
    const applied = steps[index];
    const wanted = level <= applied ? level - 1 : level;
    if (!boost.rows[index].gains[level - 1] || boost.used + wanted - applied > budget) return;
    steps[index] = wanted;
    updateBreakerSelection(engine.attrs[index].name + "已分配 " + wanted + " 个破帽点。");
  }
  function setBudget(input) {
    const amount = input.valueAsNumber;
    if (!Number.isSafeInteger(amount) || amount < 0 || amount < boost.used) {
      input.value = budget;
      setNotice(
        amount < boost.used
          ? "当前已用 " + boost.used + " 点，请先撤回部分破帽再降低预算。"
          : "预算应为非负整数。"
      );
      storeSelection();
      return;
    }
    budget = amount;
    if (byId("rank-current").checked) renderWeightPanel();
    syncRails();
    setNotice("当前类型的破帽预算已更新。");
    storeSelection();
  }
  function groupLabel(group, index) {
    const colors = ["#de7335", "#638866", "#7489ad", "#a77995", "#8f825d", "#8b77a4"];
    return `<span class="group-label"><i style="--group-color:${colors[index]}"></i>${escape(group)}</span>`;
  }
  function renderOverview(reason) {
    const title = reason
      ? `<p class="empty-state">${escape(reason)}<span>类型权重 / 体型上限</span></p>`
      : '<p>点选属性进行调整<span>破帽后 / 体型上限</span></p>';
    const groups = attrGroups().map((group, g) => {
      const label = groupLabel(group, g);
      const rows = engine.attrs.map((attr, i) => {
        if (attr.group !== group) return "";
        const name = escape(attr.name);
        if (reason)
          return `<tr class="attr-row" data-readonly="${i}"><th scope="row">${name}</th><td class="weight">${selected.weights[i]}</td><td>${scan.caps[i]}</td></tr>`;
        return `<button type="button" data-jump="${i}" id="overview-${i}"><span>${name}</span><b></b><small></small></button>`;
      }).join("");
      return reason
        ? `<table><thead><tr><th scope="col">${label}</th><th scope="col">权重</th><th scope="col">上限</th></tr></thead><tbody>${rows}</tbody></table>`
        : `<section><h4>${label}</h4>${rows}</section>`;
    });
    return `<div class="attribute-overview${reason ? " readonly" : ""}">${title}<div class="overview-groups grouped-grid">${groups.join("")}</div></div>`;
  }
  function renderMatrix() {
    const groups = attrGroups()
      .map((group, g) => {
        const label = groupLabel(group, g);
        const rows = engine.attrs
          .map((attr, i) => {
            if (attr.group !== group) return "";
            const name = escape(attr.name);
            const stepButton = (direction, symbol, action) =>
              `<span class="base-step-wrap"><button type="button" class="base-step" data-base-step="${direction}" data-index="${i}" aria-label="${name}${action} 1 点" aria-describedby="link-note-${i}">${symbol}</button></span>`;
            const buttons = Array.from(
              { length: 5 },
              (_, j) => `<button type="button" data-step="${j + 1}" data-attr="${i}"></button>`
            ).join("");
            return `<tr class="attr-row base-row">
          <th scope="row"><button type="button" class="attr-lock" data-lock="${i}"></button><span>${name}</span></th>
          <td class="weight"></td>
          <td><div class="val-editor">
            ${stepButton(-1,"−","减少")}
            <span class="rating-scale">
              <input type="range" min="25" max="99" step="1" data-slider="${i}" aria-label="调整${name}" aria-describedby="link-note-${i}">
              <span class="scale-labels" aria-hidden="true"><span>25</span><span>99</span></span>
            </span>
            ${stepButton(1,"+","增加")}
            <input type="number" step="1" data-number="${i}" aria-label="${name}数值" aria-describedby="link-note-${i}">
          </div></td><td data-floor="${i}"></td><td class="cap"></td></tr>
          <tr class="rail-row"><td colspan="5"><div class="rail-inner">
            <span class="rail-label">破帽阶梯</span><div class="step-rail" role="group" aria-label="${name}五段破帽">${buttons}</div>
            <span class="rail-result" data-result="${i}"></span><small class="rail-max" data-max="${i}"></small>
          </div><p class="link-note" id="link-note-${i}" hidden></p></td></tr>`;
          })
          .join("");
        return `<tbody><tr class="group-row"><th colspan="5" scope="rowgroup">
          <div class="group-title">${label}<button class="medal-toggle" type="button" aria-label="${escape(group)}达标徽章" aria-expanded="false" aria-controls="medals-${g}">徽章 <b></b>${icon("down")}</button></div>
          <span aria-hidden="true">权重</span><span aria-hidden="true">基础分配</span><span aria-hidden="true" title="维持下限">下限</span><span aria-hidden="true" title="体型上限">上限</span>
        </th></tr><tr class="group-medals-row" id="medals-${g}" hidden><td colspan="5"><div class="group-medals" data-ledger-group="${escape(
          group
        )}" aria-label="${escape(group)}达标徽章"></div></td></tr>${rows}</tbody>`;
      })
      .join("");
    return (
      renderOverview() +
      '<table class="matrix breaker-matrix grouped-grid"><thead><tr><th scope="col"><span class="sr-only">属性</span><button class="back-overview utility" type="button">' +
      icon("down") + '返回总览</button></th><th scope="col"><span>类型</span><span>权重</span></th><th scope="col"><span>基础</span><span>分配</span></th><th scope="col"><span>维持</span><span>下限</span></th><th scope="col"><span>体型</span><span>上限</span></th></tr></thead>' +
      groups +
      "</table>"
    );
  }
  const formatFloor = (number) => (Number.isFinite(number) ? number : "—");
  function refreshFloors() {
    byId("floor-caption").textContent =
      "权重对应 T" + selected.id + "。维持下限按基础属性形成的 T" + report.type + " 逐项计算，其余属性固定。";
    byId("detail").querySelectorAll("[data-floor]").forEach(cell => {
      cell.textContent = formatFloor(report.floors[Number(cell.dataset.floor)]);
    });
  }
  function showRemaining(state) {
    const output = byId("remaining-points");
    if (!output || state !== remainingState) return;
    const exact = state.lower === state.upper;
    output.textContent = exact ? String(state.lower) : state.lower + "–" + state.upper;
    const statusText = {pending:"精算中", busy:"精算繁忙，稍后重试"};
    byId("remaining-detail").textContent = exact ? "模型上限" : statusText[state.status] || "可行下界–理论上界";
  }
  function refreshRemaining(ranges) {
    const key = JSON.stringify([scan.body, values, locks]);
    if (remainingState?.key !== key) {
      clearTimeout(remainingTimer);
      remainingState = {key, ...engine.remaining(scan, values, locks, ranges)};
    }
    const state = remainingState;
    if (remainingService && !state.status && state.lower < state.upper) {
      state.status = "pending";
      const model = scan, base = values.slice(), fixed = locks.slice();
      let retryDelay = 500;
      const requestRemaining = async () => {
        if (state !== remainingState) return;
        state.status = "pending";
        showRemaining(state);
        try {
          const response = await fetch("/api/remaining", {
            method: "POST", headers: {"Content-Type":"application/json"},
            body: JSON.stringify({body:model.body, base, locks:fixed, seed:state.values}),
          });
          if (response.status === 429 && state === remainingState) {
            state.status = "busy";
            remainingTimer = setTimeout(requestRemaining, retryDelay);
            retryDelay = Math.min(8000, retryDelay * 2);
            return;
          }
          if (!response.ok) return;
          const result = await response.json();
          const v = result.values;
          if (!validTemplate(v) || !v.every((r,i)=>Number.isInteger(r) && r>=base[i] && r<=model.caps[i] &&
            (!fixed[i] || r===base[i]) && v.every((other,j)=>r-other<=model.dist[i][j]))) return;
          if (engine.score(model,v).ovr > 99+1e-10) return;
          const lower = v.reduce((s,r,i)=>s+r-base[i],0);
          if (!Number.isInteger(result.upper) || result.upper<lower || result.upper<state.lower || lower>state.upper) return;
          state.lower=Math.max(lower,state.lower);
          state.upper=Math.min(result.upper,state.upper);
        } catch {
          // The verified browser bounds remain available offline.
        } finally {
          if (state.status === "pending") state.status = "done";
          showRemaining(state);
        }
      };
      remainingTimer = setTimeout(requestRemaining, 250);
    }
    showRemaining(state);
  }
  function refreshOverall() {
    const output = byId("ovr"), score = report.ovr;
    // Keep 60.499… in the 60 tier even when rounding to two decimals.
    output.textContent = Math.min(score, Math.round(score) + 0.49).toFixed(2);
    output.title = String(score);
  }
  function modeControls(hasValues) {
    const modes = templateModes
      .map((m) => {
        const has = validTemplate(selected[m.key]);
        const available =
          has || (exactModes.includes(m.key) && (exactService || selected.certified?.[m.key]));
        return (
          '<button data-mode="' +
          m.key +
          '" type="button" aria-pressed="' +
          (mode === m.key && !edited) +
          '"' +
          (available ? "" : ' disabled title="暂无此模板"') +
          ">" +
          m.label +
          "</button>"
        );
      })
      .join("");
    const actions = hasValues
      ? '<div class="edit-actions"><button type="button" data-auto class="utility">' +
        icon("lock") +
        "自动调回 T" +
        selected.id +
        '</button><button type="button" data-reset class="utility">' +
        icon("reset") +
        "重置模板</button></div>"
      : "";
    return (
      '<div class="mode-line"><div class="modes" aria-label="选择属性模板" role="group">' +
      modes +
      "</div>" +
      actions +
      "</div>"
    );
  }
  const sameValues = (a, b) => a && b && a.length === b.length && a.every((v, i) => v === b[i]);
  function description(type, key, vector) {
    const scope = {
      min60: "成型总评达到 60（60.00 ≤ 估值 < 60.50）时",
      maxAny: "总评预算内",
      min99: "估算总评 98.50–99.00 内",
      max: "估算总评 98.50–99.00 内",
    }[key];
    const cert = type.certified?.[key] && sameValues(vector, type[key]);
    if (cert) return scope + "的" + (minimizesPoints(key) ? "最低" : "最高") + "总点数，已由模型证明。";
    return scope + "的" + (minimizesPoints(key) ? "低" : "高") + "投入候选。";
  }
  function refreshSolver() {
    const panel = byId("solver-panel");
    if (!panel) return;
    panel.replaceChildren();
    if (!exactModes.includes(mode) || selected.alias != null) return;
    const entry = jobs.get(solverKey(selected, mode));
    const result = entry?.result;
    const cert = selected.certified?.[mode];
    const ready = validTemplate(selected[mode]);
    const parts = [];
    if (entry?.pending)
      parts.push("求解中" + (result?.elapsed ? " · " + Math.floor(result.elapsed) + " 秒" : "…"));
    if (result?.infeasible && result?.certified) parts.push("已证明此区间无解。");
    else if (result && !result.error) {
      if (Number.isFinite(result.points))
        parts.push((result.certified ? "已证最值 " : "已找到 ") + result.points + " 点");
      if (Number.isFinite(result.bound) && !result.certified)
        parts.push((minimizesPoints(mode) ? "理论下界 " : "理论上界 ") + result.bound + " 点");
    }
    if (!result && !cert && Number.isFinite(selected.bounds?.[mode]))
      parts.push((minimizesPoints(mode) ? "理论下界 " : "理论上界 ") + selected.bounds[mode] + " 点");
    if (result?.error) parts.push("精算未完成，请重试。");
    const load = ready && !sameValues(values, selected[mode]) && result?.done && !result.error;
    const canStart = exactService && !cert && !entry?.pending;
    if (!parts.length && !canStart && !load) return;
    panel.innerHTML =
      (parts.length ? "<span>" + escape(parts.join(" · ")) + "</span>" : "") +
      (canStart
        ? '<button class="utility" type="button" data-solve>' +
          icon("scan") +
          (result ? "再次精算" : "精算最值") +
          "</button>"
        : "") +
      (load ? '<button class="utility" type="button" data-load-result>载入精算模板</button>' : "");
  }
  function validRatings(model, vector) {
    return validTemplate(vector) && engine.attrs.every((_, i) =>
      Number.isInteger(vector[i]) && vector[i] >= 25 && vector[i] <= model.caps[i] &&
      vector.every((r, j) => vector[i] - r <= model.dist[i][j]));
  }
  function validateSolution(model, type, key, vector) {
    if (!validRatings(model, vector)) return false;
    const score = engine.score(model, vector);
    if (score.type !== type.id || score.ovr > 99 + 1e-8) return false;
    if (key === "min60") return score.ovr >= 60 && score.ovr < 60.5;
    return key === "maxAny" || score.ovr >= 98.5 - 1e-8;
  }
  async function solve() {
    const model = scan,
      type = selected,
      key = mode;
    const id = solverKey(type, key);
    if (!exactService || !exactModes.includes(key) || jobs.get(id)?.pending || type.certified?.[key]) return;
    const entry = { pending: true };
    jobs.set(id, entry);
    const refresh = () => {
      if (scan === model) refreshTypeHint(type);
      if (scan === model && selected === type && mode === key) refreshSolver();
    };
    refresh();
    try {
      const response = await fetch("/api/optimize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          body: model.body,
          type: type.id,
          mode: key,
          seed: type[key] || null,
        }),
      });
      if (!response.ok) throw Error("start");
      const { job } = await response.json();
      if (typeof job !== "string") throw Error("job");
      while (scan === model) {
        const poll = await fetch("/api/jobs/" + encodeURIComponent(job), { cache: "no-store" });
        if (!poll.ok) throw Error("poll");
        const result = await poll.json();
        if (scan !== model) return;
        entry.result = result;
        if (result.error) throw Error("result");
        if (result.done) {
          if (result.values != null) {
            if (!validateSolution(model, type, key, result.values)) throw Error("validation");
            const candidatePoints = result.values.reduce((s, n) => s + n - 25, 0);
            const seedPoints = type[key]?.reduce((s, n) => s + n - 25, 0);
            if (
              seedPoints == null ||
              (minimizesPoints(key) ? candidatePoints <= seedPoints : candidatePoints >= seedPoints)
            )
              type[key] = result.values.slice();
            else if (result.certified) throw Error("optimum");
          }
          if (result.certified) {
            if (!validTemplate(type[key]) && !result.infeasible) throw Error("empty");
            if (result.infeasible && validTemplate(type[key])) throw Error("infeasible");
            type.certified ||= {};
            type.certified[key] = true;
          }
          if (!result.certified && result.values == null && result.bound == null) entry.result.error = true;
          break;
        }
        refresh();
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    } catch {
      entry.result = { done: true, error: true };
    } finally {
      entry.pending = false;
      if (scan === model) refreshTypeHint(type);
      if (scan === model && key === "min60") {
        renderTypes();
        if (selected === type && mode === key && !values && !entry.result?.error) {
          values = type.min60?.slice() || null;
          storeSelection();
          renderDetail();
        }
      }
      if (scan === model && selected === type && mode === key) {
        // Preserve uncommitted numeric input, keyboard focus and edits while the solver finishes.
        const note = byId("detail").querySelector(".template-note");
        if (!edited && values && note) note.textContent = description(type, key, values);
        refreshSolver();
      }
    }
  }
  function badgeRequirements(requirements) {
    if (!requirements.length) return "此等级无属性门槛";
    const terms = requirements.map(({ index, min }) => {
      const current = boost.values[index];
      return (
        '<span class="badge-condition ' +
        (current >= min ? "met" : "unmet") +
        '">' +
        escape(engine.attrs[index].name) +
        " ≥ " +
        min +
        "<small>当前 " +
        current +
        "</small></span>"
      );
    });
    // The source evaluates from left to right, including mixed OR/AND chains.
    return terms.slice(1).reduce((expression, term, i) => {
      const operator = requirements[i].next === "OR" ? "或" : "且";
      const left =
        i > 0 && requirements[i - 1].next !== requirements[i].next ? "（" + expression + "）" : expression;
      return left + '<span class="badge-join">' + operator + "</span>" + term;
    }, terms[0]);
  }
  function refreshBadges(expanded) {
    const panel = byId("badge-panel");
    if (!panel) return;
    const data = engine.badgeReport(scan.body.height, values, boost.values);
    const tiers = ["青铜", "白银", "黄金", "名人堂"];
    const available = data.badges.filter((b) => b.tierIndex >= 0).sort((a, b) => b.tierIndex - a.tierIndex);
    byId("detail")
      .querySelectorAll("[data-ledger-group]")
      .forEach((strip) => {
        const members = available.filter((b) => b.group === strip.dataset.ledgerGroup);
        strip.closest("tbody").querySelector(".medal-toggle b").textContent = members.length;
        strip.innerHTML = members.length
          ? '<span class="strip-label">达标徽章</span>' +
            members
              .map((b) => {
                const upgraded = b.tierIndex > b.baseTierIndex;
                const mark = upgraded
                  ? '<strong class="strip-boost" title="破帽提升" aria-label="破帽提升">↑</strong>'
                  : "";
                return (
                  '<span class="badge-chip tier-' +
                  b.tierIndex +
                  '" data-ledger-badge="' +
                  b.id +
                  '">' +
                  escape(b.tier) +
                  " " +
                  escape(b.name) +
                  mark +
                  "</span>"
                );
              })
              .join("")
          : '<span class="strip-label">本组暂无达标徽章</span>';
      });
    const token = (value) => (Number.isFinite(value) ? value : "待核实");
    const groups = [...new Set(data.badges.map((b) => b.group))];
    const chosen = byId("badge-group")?.value || "";
    const filter = byId("badge-filter")?.value || "";
    const groupOptions = groups
      .map((g) => '<option value="' + escape(g) + '">' + escape(g) + "</option>")
      .join("");
    const preview = available
      .slice(0, 3)
      .map(
        (b) =>
          '<span class="badge-chip tier-' +
          b.tierIndex +
          '"><b>' +
          escape(b.tier) +
          "</b>" +
          escape(b.name) +
          "</span>"
      )
      .join("");
    const groupSections = groups
      .map((g) => {
        const members = data.badges.filter((b) => b.group === g).sort((a, b) => b.tierIndex - a.tierIndex);
        const reached = members.filter((b) => b.tierIndex >= 0).length;
        const entries = members
          .map((b) => {
            const level = b.tierIndex,
              qualified = level >= 0,
              upgraded = level > b.baseTierIndex;
            const badgeLabel = qualified ? b.tier : b.eligibleHeight ? "未达标" : "身高不符";
            const heightRule = b.eligibleHeight
              ? ""
              : '<p class="gate-line">身高要求 ' +
                feet(b.height[0]) +
                "–" +
                feet(b.height[1]) +
                "，当前 " +
                feet(scan.body.height) +
                "</p>";
            const current = qualified
              ? '<div class="gate-line"><strong>当前门槛</strong><div class="badge-gates">' +
                badgeRequirements(b.tiers[level]) +
                "</div></div>"
              : "";
            const next =
              level < 3
                ? '<div class="gate-line"><strong>' +
                  tiers[level + 1] +
                  '门槛</strong><div class="badge-gates">' +
                  badgeRequirements(b.tiers[level + 1]) +
                  "</div></div>"
                : "";
            return (
              '<li data-badge="' +
              escape(b.id) +
              '" data-qualified="' +
              qualified +
              '" data-upgraded="' +
              upgraded +
              '">' +
              '<div class="badge-description"><div><b>' +
              escape(b.name) +
              '</b> <span lang="en">' +
              escape(b.english) +
              "</span></div>" +
              '<span class="badge-rank">' +
              (upgraded ? '<small class="upgrade-indicator">破帽提升</small>' : "") +
              '<span class="badge-chip tier-' +
              level +
              '">' +
              escape(badgeLabel) +
              "</span></span></div>" +
              heightRule +
              current +
              next +
              "</li>"
            );
          })
          .join("");
        return (
          '<section class="badge-category" data-group="' +
          escape(g) +
          '"><h4>' +
          escape(g) +
          " <small>" +
          reached +
          " / " +
          members.length +
          " 达标 · 潜力代币 " +
          token(data.tokens[g]) +
          "</small></h4><ul>" +
          entries +
          "</ul></section>"
        );
      })
      .join("");
    const scroll = byId("badge-list")?.scrollTop || 0;
    const tokenNote = data.tokenTotal == null ? "当前身高的代币换算数据待核实。" : "代币潜力按基础属性计算。";
    panel.innerHTML =
      '<details id="badge-details" class="badge-box"' +
      (expanded ? " open" : "") +
      "><summary>" +
      '<span class="badge-title">' +
      icon("shield") +
      "达标徽章 <b>" +
      data.unlocked +
      " / " +
      data.badges.length +
      "</b></span>" +
      '<span class="token-total">潜力代币 <b>' +
      token(data.tokenTotal) +
      "</b></span>" +
      '<span class="badge-action"><span class="when-closed">查看全部</span><span class="when-open">收起</span>' +
      icon("down") +
      "</span>" +
      '<span class="badge-preview">' +
      preview +
      '</span></summary><p class="badge-explain">每枚显示破帽后达到的最高等级，实际装备还需对应槽位。' +
      tokenNote +
      "</p>" +
      '<div class="badge-filters"><select aria-label="徽章类别" id="badge-group"><option value="">全部类别</option>' +
      groupOptions +
      "</select>" +
      '<select aria-label="徽章状态" id="badge-filter"><option value="">全部状态</option><option value="achieved">已达标</option><option value="locked">未达标</option><option value="upgraded">破帽提升</option></select></div>' +
      '<div id="badge-list" aria-label="完整徽章目录" tabindex="0">' +
      groupSections +
      '<p class="filter-empty" hidden>此筛选条件下没有徽章。</p></div></details>';
    byId("badge-group").value = chosen;
    byId("badge-filter").value = filter;
    filterBadges();
    if (expanded) byId("badge-list").scrollTop = scroll;
  }
  function filterBadges() {
    const group = byId("badge-group").value,
      state = byId("badge-filter").value;
    let count = 0;
    byId("badge-list")
      .querySelectorAll(".badge-category")
      .forEach((section) => {
        let matches = 0;
        section.querySelectorAll("li").forEach((li) => {
          const reached = li.dataset.qualified === "true";
          const show =
            (!group || section.dataset.group === group) &&
            (!state ||
              (state === "achieved" && reached) ||
              (state === "locked" && !reached) ||
              (state === "upgraded" && li.dataset.upgraded === "true"));
          li.hidden = !show;
          if (show) matches++;
        });
        section.hidden = !matches;
        count += matches;
      });
    byId("badge-list").querySelector(".filter-empty").hidden = count !== 0;
  }
  function renderDetail(preserveInputs = false) {
    const expandBadges = byId("badge-details")?.open || false;
    const high = topAttribute(selected);
    report = values ? engine.inspect(scan, values) : null;
    if (report) normalizeBreakers();
    if (!preserveInputs || !report) draftInput = null;
    renderWeightPanel();
    const statusClass = report && report.type !== selected.id ? " changed" : "";
    const statusText = !report ? "待验证" : report.type === selected.id ? "类型成立" : "当前 T" + report.type;
    const owner = editOwnerByCard.get(selected.id);
    const ownerHint = owner === selected.id ? "" : `<small id="edit-owner">同权重 · 继续编辑 T${owner}</small>`;
    const head =
      '<div class="detail-head"><div class="identity"><div class="type-monogram">T' +
      selected.id +
      '</div><div><div class="detail-kicker">BUILD PROFILE</div><h2>' +
      escape(label(selected)) +
      '</h2>' + ownerHint + '</div></div><span id="type-status" class="tiny-status' +
      statusClass +
      '">' +
      statusText +
      "</span></div>";
    if (!report) {
      clearTimeout(remainingTimer);
      remainingState = null;
      const reason =
        selected.alias != null
          ? "与 T" + selected.alias + " 同权重，并列归 T" + selected.alias
          : selected.certified?.[mode]
          ? "已证实此区间无合法分配"
          : "此区间暂未找到合法模板";
      byId("detail").innerHTML =
        '<div class="editor-profile">' + head + '</div>' + renderOverview(reason) +
        (selected.alias == null ? modeControls(false) + '<div id="solver-panel"></div>' : "");
      refreshSolver();
      return;
    }
    const primaryAttr = engine.attrs[high].name;
    const origin = edited ? "自定义分配" : description(selected, mode, values);
    const detail = byId("detail");
    // Keep native editing state (caret, uncommitted text and pointer capture) across a body rescan.
    if (!preserveInputs || !byId("detail-overview")) {
      detail.innerHTML =
        '<div id="detail-overview"></div>' + budgetControls() + '<div id="badge-panel"></div>' +
        renderMatrix() + '<p class="explainer" id="floor-caption"></p>' +
        '<p class="explainer">点击阶梯连续分配，点击已选阶梯可从该段撤回。基础锁固定手动、联动与自动加点，破帽可单独调整。</p>';
    }
    byId("detail-overview").innerHTML =
      '<div class="editor-profile">' + head +
      '<div class="facts"><div class="fact"><span class="fact-label">估算总评</span><strong class="fact-value" id="ovr"></strong></div>' +
      '<div class="fact"><span class="fact-label">已用属性点</span><strong class="fact-value" id="points">' +
      report.points +
      '</strong></div><div class="fact"><span class="fact-label">剩余可加属性点</span><strong class="fact-value" id="remaining-points"></strong><small id="remaining-detail"></small></div><div class="fact"><span class="fact-label">最高权重属性</span><strong class="fact-value attribute">' +
      escape(primaryAttr) +
      "<small>×" +
      escape(selected.weights[high]) +
      "</small></strong></div></div></div>" +
      '<p class="points-note">剩余点数按只加基础属性、维持锁定且总评不超过 99 计算。类型可随加点变化。</p>' +
      modeControls(true) +
      '<p class="template-note">' +
      escape(origin) +
      '</p><div id="solver-panel"></div>' +
      '<div class="status-message" id="edit-message" tabindex="0"></div>';
    refreshOverall();
    showEditMessage(notice);
    const budgetInput = byId("breaker-budget");
    if (draftInput !== budgetInput && budgetInput.value !== String(budget)) budgetInput.value = budget;
    detail.querySelectorAll(".base-row").forEach((row, i) => {
      const weight = row.querySelector(".weight");
      weight.textContent = selected.weights[i];
      weight.classList.toggle("zero", !selected.weights[i]);
      row.querySelector(".cap").textContent = scan.caps[i];
    });
    refreshFloors();
    rowFeedback(null, "");
    syncRails();
    refreshAllocation();
    refreshBadges(expandBadges);
    refreshSolver();
  }
  function templateClick(key, restoring = false) {
    const vector = selected[key];
    if (!validTemplate(vector) && !exactModes.includes(key)) return;
    mode = key;
    values = validTemplate(vector) ? vector.slice() : null;
    edited = false;
    const cleared = steps.some(Boolean) || locks.some(Boolean);
    steps = blankSteps();
    locks = blankLocks();
    setNotice(
      restoring
        ? "已恢复当前模板，清空基础锁和破帽。"
        : cleared
        ? "已载入模板，清空原分配的基础锁和破帽。"
        : ""
    );
    storeSelection();
    renderDetail();
    byId("detail")
      .querySelector('[data-mode="' + key + '"]')
      ?.focus({ preventScroll: true });
  }
  const ratingChange = (i, from, to) => engine.attrs[i].name + "（" + from + " → " + to + "）";
  function describeEdit(index, requested, previous, plan) {
    const name = engine.attrs[index].name;
    const decreasing = plan.goal < previous[index];
    const messages = [];
    if (requested !== plan.goal)
      messages.push(name + "的基础分配范围为 25–" + scan.limits[index] + "。");
    if (plan.blockers.length) {
      const required = plan.blockers.map(b => ratingChange(b.index, previous[b.index], b.required)).join("、");
      messages.push("要把" + name + (decreasing ? "降至 " : "升至 ") + plan.goal +
        "，请先解锁并" + (decreasing ? "降低" : "提高") + required + "。");
    }
    if (plan.overBudget) messages.push("目标分配会超过 99 总评预算。");
    if (requested !== plan.values[index]) messages.push(name + "当前可调至 " + plan.values[index] + "。");
    const linked = [];
    plan.values.forEach((value,i) => {
      if (i !== index && value !== previous[i]) linked.push(ratingChange(i,previous[i],value));
    });
    if (linked.length) messages.push((decreasing ? "同步降低" : "同步提高") + linked.join("、") + "。");
    return messages.join(" ");
  }
  function boundaryHint(index, direction, vector) {
    const name = engine.attrs[index].name, value = vector[index];
    if (locks[index]) return name + "已锁定在 " + value + "。";
    if (direction < 0 && value === 25) return name + "已达基础下限 25。";
    if (direction > 0 && value === scan.limits[index])
      return name + (value === scan.caps[index] ? "已达体型上限 " : "已达联动上限 ") + value + "。";
    const wanted = value + direction;
    return describeEdit(index, wanted, vector, engine.planEdit(scan, vector, index, wanted, locks));
  }
  function sliderEdgeHint(slider, vector) {
    if (!slider?.hasAttribute("data-slider")) return "";
    const index = Number(slider.dataset.slider), value = vector[index];
    if (value === Number(slider.getAttribute("aria-valuemin")) && value > 25) return boundaryHint(index, -1, vector);
    if (value === Number(slider.getAttribute("aria-valuemax")) && value < 99) return boundaryHint(index, 1, vector);
    return "";
  }
  function syncBaseControls(vector, active, baseRanges) {
    // Linked controls follow the draft. The active control keeps its starting
    // bounds, refreshed from the committed allocation when the body changes.
    const ranges = vector === values && baseRanges ? baseRanges : engine.editRanges(scan, vector, locks);
    byId("detail").querySelectorAll(".val-editor").forEach((editor, i) => {
      const value = vector[i];
      const slider = editor.querySelector("[data-slider]");
      const number = editor.querySelector("[data-number]");
      const percent = rating => (100 * (rating - Number(slider.min)) / (Number(slider.max) - Number(slider.min))) + "%";
      const editing = slider === active || number === active;
      if (baseRanges || !editing) {
        const [low, high] = editing ? baseRanges[i] : ranges[i];
        number.min = low;
        number.max = high;
        slider.setAttribute("aria-valuemin", low);
        slider.setAttribute("aria-valuemax", high);
        slider.style.setProperty("--low", percent(low));
        slider.style.setProperty("--high", percent(high));
        slider.disabled = low === high;
        number.disabled = locks[i];
        slider.title = number.title = "可调范围 " + low + "–" + high;
      }
      if (slider.valueAsNumber !== value) slider.value = value;
      if (number !== active && number.value !== String(value)) number.value = value;
      const low = Number(number.min), high = Number(number.max);
      slider.style.setProperty("--pct", percent(value));
      for (const button of editor.querySelectorAll("[data-base-step]")) {
        const direction = Number(button.dataset.baseStep);
        button.disabled = direction < 0 ? value <= low : value >= high;
        button.parentElement.title = button.disabled ? boundaryHint(i, direction, vector) : button.getAttribute("aria-label");
      }
    });
  }
  function refreshAllocation() {
    const ranges = engine.editRanges(scan, values, locks);
    if (draftInput?.matches("[data-number], [data-slider]"))
      previewEdit(draftInput, Number(draftInput.dataset.number ?? draftInput.dataset.slider), ranges);
    else syncBaseControls(values, null, ranges);
    refreshRemaining(ranges);
  }
  function previewEdit(input, index, newRanges) {
    const wanted = input.valueAsNumber;
    if (!Number.isInteger(wanted) || wanted < 25) {
      syncBaseControls(values, input, newRanges);
      rowFeedback(index, "");
      return;
    }
    const plan = engine.planEdit(scan, values, index, wanted, locks);
    syncBaseControls(plan.values, input, newRanges);
    const edge = wanted === plan.values[index] ? sliderEdgeHint(input, plan.values) : "";
    rowFeedback(index, [describeEdit(index, wanted, values, plan), edge].filter(Boolean).join(" "));
  }
  function applyEdit(index, requested, control) {
    if (!Number.isInteger(requested)) {
      syncBaseControls(values);
      rowFeedback(index, "");
      return;
    }
    const previous = values;
    const plan = engine.planEdit(scan, previous, index, requested, locks);
    const feedback = [describeEdit(index, requested, previous, plan), sliderEdgeHint(control, plan.values)].filter(Boolean).join(" ");
    values = plan.values;
    if (values[index] !== previous[index]) edited = true;
    const messages = feedback ? [feedback] : [];
    const dropped = normalizeBreakers();
    if (dropped) messages.push("随基础属性变更，已退回 " + dropped + " 个破帽点。");
    const next = engine.inspect(scan, values);
    if (next.type !== selected.id)
      messages.push("当前为 T" + next.type + "，可自动调回目标 T" + selected.id + "。");
    setNotice(messages.join(" "));
    rowFeedback(index, feedback);
    storeSelection();
    const previousType = report.type;
    report = next;
    if (report.type !== previousType || byId("rank-current").checked) renderWeightPanel();
    byId("points").textContent = report.points;
    refreshAllocation();
    refreshOverall();
    const status = byId("type-status");
    status.classList.toggle("changed", report.type !== selected.id);
    status.textContent = report.type === selected.id ? "类型成立" : "当前 T" + report.type;
    refreshFloors();
    if (edited) {
      byId("detail").querySelector(".template-note").textContent = "自定义分配";
      byId("detail")
        .querySelectorAll("[data-mode]")
        .forEach((button) => button.setAttribute("aria-pressed", "false"));
    }
    refreshSolver();
    syncRails();
    refreshBadges(byId("badge-details")?.open);
  }
  function autoAdjust() {
    const before = engine.inspect(scan, values);
    if (before.type === selected.id && (mode !== "min60" || before.ovr >= 60)) {
      setNotice("当前分配已维持 T" + selected.id + "，无需调整。");
    } else {
      const fixed = engine.auto(scan, values.slice(), selected.id, mode, locks);
      if (fixed && engine.inspect(scan, fixed).type === selected.id) {
        const changes = fixed.flatMap((v,i) => v === values[i] ? [] : [ratingChange(i,values[i],v)]);
        values = fixed;
        edited = true;
        const dropped = normalizeBreakers();
        setNotice(
          "已恢复 T" + selected.id + "，调整了" + changes.join("、") + "。" +
            (dropped ? "随属性变更，已退回 " + dropped + " 个破帽点。" : "")
        );
      } else {
        const alternative = locks.some(Boolean) && engine.auto(scan,values,selected.id,mode);
        const lockedChanges = alternative ? alternative.flatMap((r,i) =>
          locks[i] && r !== values[i] ? [(r < values[i] ? "降低" : "提高") + ratingChange(i,values[i],r)] : []) : [];
        setNotice(lockedChanges.length
          ? "当前锁定条件下未找到恢复方案。有一组可行分配需要先解锁并" + lockedChanges.join("、") + "。"
          : "当前分配下未找到恢复方案，可载入模板重新调整。");
      }
    }
    storeSelection();
    renderDetail();
    byId("detail").querySelector("[data-auto]")?.focus({ preventScroll: true });
  }
  let scanTimer, activeScan, activeRestore, scanWorkerURL;
  function stopScanWorker() {
    activeScan?.cancel();
    activeScan = null;
  }
  function stopRestore() {
    activeRestore?.cancel();
    activeRestore = null;
  }
  function scanInWorker({data}) {
    const engine = createBuildEngine(data.tables);
    const model = engine.scan(data.body);
    self.postMessage({model, potential:engine.bodyPotential(model)});
  }
  function scanTask(body) {
    let worker, cancel;
    const result = new Promise(resolve => {
      // A cancelled request must never run the main-thread fallback.
      cancel = () => resolve(null);
      try {
        // A blob worker also runs when index.html is opened directly from disk.
        if (!scanWorkerURL) {
          const source = new Blob([createBuildEngine.toString(), "\nself.onmessage = ", scanInWorker.toString()], {type:"text/javascript"});
          scanWorkerURL = URL.createObjectURL(source);
        }
        worker = new Worker(scanWorkerURL);
        worker.onmessage = ({data}) => resolve(data);
        worker.onerror = event => {
          event.preventDefault();
          resolve({});
        };
        const {BuildData, BuildSeeds, CommonSixtySeeds, DefaultResults, BuildBadges, BuildTokenThresholds} = window;
        worker.postMessage({body, tables:{BuildData, BuildSeeds, CommonSixtySeeds, DefaultResults, BuildBadges, BuildTokenThresholds}});
      } catch {
        resolve({});
      }
    });
    return {body, cancel, result: result.finally(() => worker?.terminate())};
  }
  async function startScan(body) {
    const task = scanTask(body);
    activeScan = task;
    const data = await task.result;
    if (task !== activeScan) return;
    activeScan = null;
    runScan(body, data);
  }
  function queueScan(delay) {
    stopRestore();
    clearTimeout(scanTimer);
    const workspace = byId("workspace");
    if (!form.checkValidity()) {
      stopScanWorker();
      const weight = byId("weight");
      setFormNote("体重需为 " + weight.min + "–" + weight.max + " lb 的整数");
      workspace.setAttribute("aria-busy", "false");
      return;
    }
    const submitted = currentBody();
    const matches = body => body && Object.keys(submitted).every(key => submitted[key] === body[key]);
    if (matches(activeScan?.body)) return;
    stopScanWorker();
    if (matches(scan?.body)) {
      setFormNote("");
      workspace.setAttribute("aria-busy", "false");
      return;
    }
    workspace.setAttribute("aria-busy", "true");
    setFormNote("更新中…");
    scanTimer = setTimeout(() => startScan(submitted), delay);
  }
  function capture() {
    if (!values || !form.checkValidity() || byId("workspace").getAttribute("aria-busy") === "true") return null;
    const fields = currentBody();
    if (Object.keys(fields).some(key => fields[key] !== scan.body[key])) return null;
    if (draftInput) commitDraft(draftInput);
    return {body: fields, owner: editOwnerByCard.get(selected.id), ...allocation()};
  }
  async function restore(snapshot, signal) {
    stopRestore();
    if (!snapshot?.body || signal?.aborted) return false;
    const {position, height, weight, span} = snapshot.body;
    const body = {position, height, weight, span};
    const {owner, mode, edited, values, locks, steps, budget} = snapshot;
    if (
      typeof position !== "string" || !Object.hasOwn(positions, position) ||
      !Number.isInteger(owner) || !exactModes.includes(mode) || typeof edited !== "boolean" ||
      !validTemplate(locks) || !engine.attrs.every((_, i) => typeof locks[i] === "boolean") ||
      !validTemplate(steps) || !validTemplate(values) || !Number.isSafeInteger(budget) || budget < 0 ||
      ![height, weight, span].every(Number.isInteger)
    ) return false;
    // Keep the current build and its pending scan until the whole save is verified.
    const task = scanTask(body);
    activeRestore = task;
    signal?.addEventListener("abort", task.cancel, {once:true});
    try {
      const data = await task.result;
      if (task !== activeRestore || !data || signal?.aborted) return false;
      if (!data.model) {
        try {
          data.model = engine.scan(body);
          data.potential = engine.bodyPotential(data.model);
        } catch {
          return false;
        }
      }
      const {model} = data;
      if (!model.types[owner] || !validRatings(model, values) || engine.score(model, values).ovr > 99 + 1e-10)
        return false;
      const applied = engine.breakers(model, values, steps);
      if (!sameValues(applied.counts, steps) || applied.used > budget) return false;
      clearTimeout(scanTimer);
      stopScanWorker();
      draftInput = null;
      byId("position").value = position;
      byId("weight").value = weight;
      updateFields(false, body);
      byId("weight-type").value = "";
      if (!runScan(body, data, snapshot)) return false;
      showTab(byId("tab-editor"), true);
      return true;
    } finally {
      signal?.removeEventListener("abort", task.cancel);
      if (activeRestore === task) {
        activeRestore = null;
        // A failed initial deep link has no previous build to fall back to.
        if (!scan && !byId("workspace").hasAttribute("aria-busy")) queueScan(0);
      }
    }
  }
  function runScan(submitted, completed, snapshot) {
    setFormNote("");
    try {
      const results = completed?.model ?? engine.scan(submitted);
      const samePosition = scan?.body.position === submitted.position;
      const owner = snapshot?.owner ?? (samePosition ? editOwnerByCard.get(selected?.id) : null);
      scan = results;
      const uniqueTypes = results.types.filter(type => type.alias == null);
      loadWeightTypes(uniqueTypes);
      renderPotential(completed?.potential ?? engine.bodyPotential(scan));
      const seed =
        (results.isDefaultBody && results.types[6].min60 && results.types[6]) ||
        uniqueTypes.find((t) => validTemplate(t.min60)) ||
        uniqueTypes[0];
      scanOrder = seed ? [seed, ...uniqueTypes.filter((t) => t.id !== seed.id)] : [];
      if (samePosition) {
        for (const [card, owner] of editOwnerByCard) {
          if ((results.types[owner].alias ?? owner) !== card) editOwnerByCard.delete(card);
        }
      } else {
        memory.clear();
        editOwnerByCard.clear();
      }
      if (snapshot) memory.set(owner, {...snapshot, body: results.body, notice: ""});
      const target = owner == null ? seed : results.types[results.types[owner].alias ?? owner];
      jobs.clear();
      const b = results.body;
      byId("body-summary").textContent =
        b.position + " · " + feet(b.height) + " / " + b.weight + " lb / " + feet(b.span);
      byId("compact-body-summary").textContent = byId("body-summary").textContent;
      if (target) {
        selectType(target, owner ?? target.id, owner != null && !snapshot);
      } else {
        byId("type-count").textContent = "0";
        byId("type-list").replaceChildren();
        byId("detail").innerHTML =
          '<div class="empty-state"><h3>未找到类型</h3><p>请调整体型参数。</p></div>';
      }
      byId("live").textContent = "完成扫描，共显示 " + uniqueTypes.length + " 种不同权重的类型。";
      byId("workspace").hidden = false;
      byId("workspace-tabs").hidden = false;
      return true;
    } catch (err) {
      setFormNote("更新失败，请检查体型参数。");
      console.error("Build scan failed", err);
      return false;
    } finally {
      byId("workspace").setAttribute("aria-busy", "false");
    }
  }
  byId("rules-content").innerHTML =
    '<div class="rule"><h3>规则来源</h3><p>按 NBA 2K27 社区整理的建模数据计算体型上限、联动属性、T0–T14 权重及估算总评。参考调校日期为 2026-08-22。</p><p><a href="https://github.com/lightmatmul/nba2k27-builder-dataset" target="_blank" rel="noopener noreferrer">查看建模数据集 ↗</a> · <a href="https://github.com/souledxxout/NBA2K27-MyPlayer-Build-Lab/blob/d70060cd635268a789e97b16ffa878b576f4e307/data/max-potential-native-tuning.json" target="_blank" rel="noopener noreferrer">体型上限数据 ↗</a></p></div>' +
    '<div class="rule"><h3>类型名称与权重</h3><p>6′5″ 身高使用原讨论中的类型说明，其余身高按主权重描述倾向。表格显示该身高下的原始权重，最终得分还受当前属性值影响。同分时按模型顺序判定，临界数值可能与游戏内显示有差异。</p></div>' +
    '<div class="rule"><h3>模板与已用点数</h3><p>属性从 25 起算，已用点数为 21 项增量的总和。每个类型的成型最省点都从未取整估算总评 60.00 起算，上限低于 60.50。成型高投入在整个可用预算范围内寻找高投入方案，99 省点和 99 高投入只在估算总评 98.50–99.00 内计算。精算完成后显示模型证明状态和点数界限。游戏内实际预算边界仍需核对。</p></div>' +
    '<div class="rule"><h3>破帽与基础锁</h3><p>每项属性最多分配五段破帽，按阶梯顺序消耗预算。每个类型单独保留基础锁、预算和破帽点，默认 28 点，可按实际拥有数量修改。基础锁固定该项基础值，切换模板或重置会清空该类型的基础锁与破帽。</p></div>' +
    '<div class="rule"><h3>徽章达标条件</h3><p>按当前身高与破帽后的属性计算青铜、白银、黄金和名人堂的徽章门槛，基础属性决定代币潜力。实际装备还受游戏内槽位等条件限制。</p><p><a href="https://github.com/lightmatmul/nba2k27-builder-dataset/blob/main/badges/tier_requirements.json" target="_blank" rel="noopener noreferrer">查看徽章门槛数据 ↗</a></p></div>' +
    '<div class="rule"><h3>维持当前类型的下限</h3><p>每行从当前值逐点下调，其他属性固定，直到再降一点会改变类型、超出预算或违反联动约束。表格显示这段连续区间的最低值。修改一项会重新计算整表，逐行下限不能直接组合成一套模板。</p></div>';
  const dialog = byId("rules-dialog");
  const openRules = () => dialog.showModal();
  byId("help-button").addEventListener("click", openRules);
  byId("source-button").addEventListener("click", openRules);
  byId("close-dialog").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (e) => {
    const r = dialog.getBoundingClientRect();
    if (
      e.target === dialog &&
      (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
    )
      dialog.close();
  });
  if (!engine) {
    byId("workspace").hidden = true;
    byId("load-error").hidden = false;
    byId("load-error").textContent = "建模数据未能载入，请确认数据文件完整后刷新页面。";
    for (const field of byId("scan-form").elements) field.disabled = true;
    return;
  }
  byId("position").innerHTML = Object.entries(positions)
    .map(([key, name]) => '<option value="' + key + '">' + key + " · " + name + "</option>")
    .join("");
  byId("position").value = engine.defaults.position;
  byId("weight").value = engine.defaults.weight;
  updateFields(true);
  const form = byId("scan-form");
  const bodyPanel = form.closest(".body-section");
  const wideEditor = matchMedia("(min-width: 1120px) and (min-height: 600px)");
  function controlVisible(input) {
    const box = input.getBoundingClientRect();
    const header = input.closest("table")?.tHead;
    const top = Math.max(bodyPanel.getBoundingClientRect().bottom, header?.getBoundingClientRect().bottom ?? 0);
    return box.top >= top && box.bottom <= window.innerHeight;
  }
  // WebKit can clamp scrollY before resize when rotating a short read-only
  // page. Remember whether the user was at the overview or editing a visible row.
  window.addEventListener("scroll", () => {
    workspaceAligned = window.scrollY === workspaceScrollY;
    if (draftInput) draftVisible = controlVisible(draftInput);
  });
  window.addEventListener("resize", () => {
    if (!bodyPanel.classList.contains("editing")) return;
    const toggle = byId("body-toggle");
    if (toggle.hidden !== wideEditor.matches) {
      toggle.hidden = wideEditor.matches;
      setBodyExpanded(toggle.hidden || form.contains(document.activeElement) || !form.checkValidity());
    } else updateStickyOffset();
    if (draftInput && draftInput === document.activeElement) {
      if (draftVisible && !controlVisible(draftInput))
        draftInput.scrollIntoView({behavior:"instant",block:"center"});
    } else if (workspaceAligned && (toggle.hidden || form.hidden) && !byId("detail").contains(document.activeElement)) {
      alignWorkspace();
    }
  });
  const updateStickyOffset = () => {
    document.documentElement.style.setProperty("--body-panel-height", bodyPanel.offsetHeight + "px");
  };
  function setBodyExpanded(expanded) {
    form.hidden = !expanded;
    byId("body-toggle").setAttribute("aria-expanded", String(expanded));
    updateStickyOffset();
  }
  byId("body-toggle").addEventListener("click", () => setBodyExpanded(form.hidden));
  document.querySelector('a[href="#scan-form"]').addEventListener("click", () => setBodyExpanded(true));
  updateStickyOffset();
  new ResizeObserver(updateStickyOffset).observe(bodyPanel);
  const tabs = byId("workspace-tabs");
  tabs.addEventListener("click", e => {
    const tab = e.target.closest('[role="tab"]');
    if (tab) showTab(tab);
  });
  tabs.addEventListener("keydown", e => {
    const buttons = Array.from(tabs.querySelectorAll('[role="tab"]'));
    const i = buttons.indexOf(e.target);
    if (i < 0) return;
    const indices = {ArrowRight:(i+1)%buttons.length, ArrowLeft:(i+buttons.length-1)%buttons.length, Home:0, End:buttons.length-1};
    const next = buttons[indices[e.key]];
    if (next) {
      e.preventDefault();
      next.focus({preventScroll:true});
      showTab(next);
    }
  });
  byId("rank-attribute").replaceChildren(...engine.attrs.map((attr, index) =>
    new Option(attr.name, index, false, attr.name === "抢断")
  ));
  byId("weight-panel").addEventListener("change", e => {
    if (e.target.matches('[name="breaker-ranking"], #type-ranking-tools select')) renderTypes();
    renderWeightPanel();
  });
  byId("weight-ranking").addEventListener("click", e => {
    const item = e.target.closest("[data-ranked-type]");
    if (!item) return;
    selectType(scan.types[Number(item.dataset.rankedType)]);
    byId("weight-ranking").querySelector('[aria-pressed="true"]').focus({preventScroll:true});
  });
  byId("copy-weight-matrix").addEventListener("click", copyWeightMatrix);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    queueScan(0);
  });
  function onBodyInput(e) {
    const key = e.target.name;
    updateFields(key === "position" || key === "height");
    queueScan(key === "weight" && e.type === "input" ? 250 : 80);
  }
  form.addEventListener("input", onBodyInput);
  form.addEventListener("change", onBodyInput);
  byId("type-list").addEventListener("click", (e) => {
    const item = e.target.closest("[data-type]");
    if (!item) return;
    selectType(scan.types[Number(item.dataset.type)]);
    byId("type-picker").open = false;
    byId("type-picker").querySelector("summary").focus({preventScroll:true});
  });
  const typePicker = byId("type-picker");
  document.addEventListener("click", e => {
    if (typePicker.open && !typePicker.contains(e.target)) typePicker.open = false;
  });
  typePicker.addEventListener("keydown", e => {
    if (e.key === "Escape" && typePicker.open) {
      typePicker.open = false;
      typePicker.querySelector("summary").focus({preventScroll:true});
    }
  });
  byId("detail").addEventListener("click", (e) => {
    const item = e.target.closest("button");
    if (item?.matches(".medal-toggle")) {
      const medals = byId(item.getAttribute("aria-controls"));
      medals.hidden = !medals.hidden;
      item.setAttribute("aria-expanded", String(!medals.hidden));
    }
    if (item?.hasAttribute("data-jump")) {
      const lock = byId("detail").querySelector('[data-lock="' + item.dataset.jump + '"]');
      lock.focus({preventScroll:true});
      lock.scrollIntoView({behavior:"instant", block:"center"});
    }
    if (item?.matches(".back-overview")) {
      byId("tab-editor").focus({preventScroll:true});
      showTab(byId("tab-editor"));
    }
    if (item?.hasAttribute("data-mode")) templateClick(item.dataset.mode);
    if (item?.hasAttribute("data-auto")) autoAdjust();
    if (item?.hasAttribute("data-reset")) {
      templateClick(mode, true);
      byId("detail").querySelector("[data-reset]")?.focus({ preventScroll: true });
    }
    if (item?.hasAttribute("data-lock")) toggleLock(Number(item.dataset.lock));
    if (item?.hasAttribute("data-base-step") && !item.disabled) {
      const index = Number(item.dataset.index);
      applyEdit(index, values[index] + Number(item.dataset.baseStep));
    }
    if (item?.hasAttribute("data-step")) applyStep(Number(item.dataset.attr), Number(item.dataset.step));
    if (item?.hasAttribute("data-clear-breakers")) {
      steps = blankSteps();
      updateBreakerSelection("已清空当前类型的破帽分配。");
    }
    if (item?.hasAttribute("data-solve")) solve();
    if (item?.hasAttribute("data-load-result")) templateClick(mode);
  });
  byId("detail").addEventListener("input", (e) => {
    const input = e.target;
    if (input.matches("[data-number], [data-slider], #breaker-budget")) {
      draftInput = input;
      draftVisible = true;
    }
    if (input.hasAttribute("data-slider") || input.hasAttribute("data-number"))
      previewEdit(input, Number(input.dataset.slider ?? input.dataset.number));
  });
  byId("detail").addEventListener("change", (e) => {
    const input = e.target;
    if (input.id === "badge-group" || input.id === "badge-filter") filterBadges();
    // Removing a focused control on a position change can dispatch a final change for the old build.
    if (draftInput === input) commitDraft(input);
  });
  function commitDraft(input) {
    draftInput = null;
    if (input.id === "breaker-budget") setBudget(input);
    else applyEdit(Number(input.dataset.slider ?? input.dataset.number), input.valueAsNumber, input);
  }
  byId("detail").addEventListener("focusout", (e) => {
    if (draftInput === e.target) commitDraft(e.target);
  });
  function announceBoundary(index, message) {
    rowFeedback(index, message);
    byId("live").textContent = message;
  }
  byId("detail").addEventListener("pointerdown", (e) => {
    const wrap = e.target.closest(".base-step-wrap");
    if (wrap?.firstElementChild.disabled)
      announceBoundary(Number(wrap.firstElementChild.dataset.index), wrap.title);
    if (e.target.hasAttribute("data-slider")) {
      const hint = sliderEdgeHint(e.target, values);
      if (hint) announceBoundary(Number(e.target.dataset.slider), hint);
    }
  });
  byId("detail").addEventListener("keydown", (e) => {
    const slider = e.target;
    if (slider.hasAttribute("data-slider")) {
      const atLow = ["ArrowLeft","ArrowDown","PageDown","Home"].includes(e.key) && slider.value === slider.getAttribute("aria-valuemin");
      const atHigh = ["ArrowRight","ArrowUp","PageUp","End"].includes(e.key) && slider.value === slider.getAttribute("aria-valuemax");
      if (atLow || atHigh) {
        e.preventDefault();
        const index = Number(slider.dataset.slider);
        announceBoundary(index, boundaryHint(index, atLow ? -1 : 1, values));
      }
    }
    if (e.key === "Enter" && (e.target.hasAttribute("data-number") || e.target.id === "breaker-budget"))
      e.target.blur();
  });
  byId("workspace").hidden = true;
  const linked = window.initBuildLibrary?.({capture, restore, feet});
  window.initShareCard?.({capture, feet, getModel: () => scan});
  if (!linked || !activeRestore) queueScan(0);
  if (location.protocol === "https:" || location.protocol === "http:") {
    fetch("/api/capabilities")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.exact !== true) return;
        exactService = true;
        remainingService = data.remaining === true;
        if (selected) {
          if (values) refreshRemaining();
          const inactive = byId("detail").querySelectorAll("[data-mode]:disabled");
          inactive.forEach((button) => {
            if (exactModes.includes(button.dataset.mode) && selected.alias == null) button.disabled = false;
          });
          refreshSolver();
          solveMissingMinimum();
        }
      })
      .catch(() => {});
  }
})();
