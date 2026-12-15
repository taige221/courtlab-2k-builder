"use strict";

// Local measurements and sensitivity checks. No browser, network or live game required.
const {parseArgs} = require("node:util");
require("../assets/jump-data.js");
require("../assets/jump-model.js");
const {source, shots, stats, fits, evaluate, scaleWidth} = globalThis.JumpShots;
const byId = new Map(shots.map(s => [s.id, s]));

function audit() {
  // A repeated base is only a controlled comparison if the test conditions match.
  const pairs = [];
  for (const [i, a] of shots.entries()) {
    if (a.speed == null) continue;
    for (const b of shots.slice(i + 1)) {
      if (a.base !== b.base || a.speed !== b.speed) continue;
      const different = [], unknown = [];
      function compare(key, left, right) {
        if (left == null || right == null) unknown.push(key);
        else if (left !== right) different.push(key);
      }
      for (const key of ["height", "weight", "three", "difficulty", "platform", "spot", "contest", "shotType"])
        compare(key, a.test[key], b.test[key]);
      compare("cue", a.cue, b.cue);
      const widths = [stats(a).width, stats(b).width];
      pairs.push({base:a.base, ids:[a.id, b.id], widths, differenceMs:Math.abs(widths[0]-widths[1]), different, unknown});
    }
  }
  return {
    source, recipes:shots.length, bases:new Set(shots.map(s => s.base)).size,
    attempts:shots.reduce((n, s) => n + stats(s).total, 0),
    unknownSpeed:shots.filter(s => s.speed == null).map(s => s.id),
    sameBaseAndSpeed:pairs, noKnownDifferences:pairs.filter(p => !p.different.length).length,
  };
}

function query(args) {
  const recipeFields = ["id", "base", "release1", "release2", "blend", "speed", "normal-ms"];
  const options = Object.fromEntries(["height", "mid", "three", ...recipeFields].map(k => [k, {type:"string"}]));
  options.audit = {type:"boolean"};
  const {values:v} = parseArgs({args, options});
  if (v.audit) {
    if (args.length !== 1) throw Error("--audit 需单独使用");
    return audit();
  }
  function integer(key, fallback, min, max) {
    if (v[key] == null) return fallback;
    const n = Number(v[key]);
    if (!/^\d+$/.test(v[key]) || !Number.isInteger(n) || n < min || n > max)
      throw Error("--" + key + " 应为 " + min + " 至 " + max + " 的整数");
    return n;
  }
  const height = integer("height", 77, 69, 88);
  const three = integer("three", 92, 25, 99);
  const mid = integer("mid", null, 25, 99);
  const eligible = s => fits(s, height, mid, three);
  const result = {source, build:{height, mid, three}};
  if (!recipeFields.some(key => v[key] !== undefined)) {
    const matches = shots.filter(eligible).map(s => {
      const {holds, ...summary} = s;
      return {...summary, stats:stats(s)};
    });
    return {...result, count:matches.length, matches};
  }
  const preset = byId.get(v.id);
  if (v.id != null && !preset) throw Error("未找到配方 " + v.id);
  const recipe = {
    base:(v.base ?? preset?.base)?.trim(),
    release1:(v.release1 ?? preset?.release1)?.trim(),
    release2:(v.release2 ?? preset?.release2)?.trim(),
    blend:integer("blend", preset?.blend, 0, 100),
    speed:integer("speed", preset?.speed, 0, 100)
  };
  if (!recipe.base || !recipe.release1 || !recipe.release2 || recipe.blend === undefined)
    throw Error("请用 --id 选择样本，或同时指定 --base --release1 --release2 --blend --speed");
  if (![0, 25, 50, 75, 100, null].includes(recipe.speed))
    throw Error("--speed 仅支持 0、25、50、75、100");

  const normal = v["normal-ms"] == null ? null : Number(v["normal-ms"]);
  if (normal !== null && (!/^\d+(\.\d+)?$/.test(v["normal-ms"]) || !Number.isFinite(normal) || normal <= 0))
    throw Error("--normal-ms 需要该底座在普通速度下的正数毫秒基准");
  const {measured, references} = evaluate({...recipe, id: preset?.id});
  if (measured) {
    if (normal !== null) throw Error("已匹配原始样本，请移除 --normal-ms 后查询实测");
    return {...result, status:"measured", eligible:eligible(measured), measured, stats:stats(measured)};
  }
  if (recipe.speed === null) throw Error("原始速度标注冲突，改配方时需指定 --speed");
  const widths = normal === null
    ? references.map(({id,width}) => {
        const ref = byId.get(id);
        return {id, test:ref.test, speed:ref.speed, originalMs:stats(ref).width, widthMs:width};
      })
    : [{normalMs:normal, widthMs:scaleWidth(normal, 50, recipe.speed)}].filter(r => r.widthMs !== null);
  const note = widths.length ? "仅参考底座宽度，缺少该融合的出手时刻、进绿率与装备条件"
    : recipe.speed < 50 ? "慢档缺少换算系数"
    : shots.some(s => s.base === recipe.base) ? "同底座样本速度不明" : "缺少该底座的毫秒基准";
  return {...result, source:normal === null ? source : "user-normal-ms", recipe,
    status:widths.length ? "estimate" : "unavailable", eligible:null, widths, note};
}

if (require.main === module) {
  try {
    console.log(JSON.stringify(query(process.argv.slice(2)), null, 2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
module.exports = query;
