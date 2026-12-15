"use strict";
const assert = require("node:assert/strict");
require("../assets/jump-data.js");
require("../assets/jump-model.js");
const {shots, fits, stats, evaluate, scaleWidth} = JumpShots;
const byId = id => shots.find(s => s.id === id);
const ray = byId("lab-2k27-2"), melo = byId("lab-2k27-13"), wnba = byId("lab-2k27-16");
const unavailable = {measured: null, references: []};

assert.equal(shots.length, 29);
assert.equal(new Set(shots.map(s => s.base)).size, 24);
assert.equal(shots.filter(s => s.speed === null).length, 2);
assert.equal(shots.filter(s => s.cue === null).length, 7);
assert.equal(shots.reduce((n, s) => n + s.holds.length, 0), 391);
assert.equal(shots.reduce((n, s) => n + stats(s).total, 0), 5183);
for (const s of shots) {
  for (const h of s.holds) assert.equal(h.n, h.greens + h.early + h.late);
  const expected = {measured: s, references: []};
  assert.deepEqual(evaluate(s), expected);
  assert.deepEqual(evaluate({...s, release1: s.release2, release2: s.release1, blend: 100 - s.blend}), expected);
}

for (const three of [92, 93]) assert.equal(shots.filter(s => fits(s, 77, 25, three)).length, 14);
assert(!fits(ray, 76, 99, 99));
assert(!fits(ray, 77, 91, 91));
assert(fits(ray, 77, 92, 25));
assert(fits(ray, 81, 25, 92));
assert(!fits(ray, 82, 99, 99));
assert(!fits(byId("lab-2k27-9"), 77, 99, 99)); // Curry, under 6′5″
assert(fits(wnba, 82, 25, 67));
assert(fits(wnba, 88, 25, 67));

const actual = stats(ray);
assert.deepEqual([actual.low, actual.high, actual.width, actual.total], [555, 605, 50, 175]);
assert.deepEqual(actual.peaks.map(h => [h.ms, h.greens, h.n]), [[580, 15, 15], [585, 15, 15]]);
assert.deepEqual(actual.bands, [{low: 575, high: 590, width: 15}]);
assert.deepEqual(stats(melo).bands, [{low: 575, high: 585, width: 10}]);
assert.equal(stats(wnba).observedLow, 500);
assert.equal(stats(wnba).low, 505);
assert.equal(stats(wnba).width, 55);
const sparse = {low: 500, high: 510, holds: [500, 510].map(ms => ({ms, greens: 4, n: 5}))};
assert.deepEqual(stats(sparse).bands, [{low: 500, high: 500, width: 0}, {low: 510, high: 510, width: 0}]);
assert.deepEqual(stats({...sparse, holds: [{ms: 500, greens: 3, n: 5}]}).bands, []);

assert.equal(scaleWidth(60, 50, 100), 54);
assert.equal(scaleWidth(60, 50, 75), 57);
assert.equal(scaleWidth(54, 100, 50), 60);
assert.equal(scaleWidth(55, 100, 100), 55);
for (const speed of [0, 25, 99, null, undefined, "50"]) {
  assert.equal(scaleWidth(60, speed, 100), null);
  assert.equal(scaleWidth(60, 100, speed), null);
  assert.deepEqual(evaluate({...melo, speed}), unavailable);
}
for (const width of [0, -1, "50", NaN, Infinity]) assert.equal(scaleWidth(width, 50, 100), null);
for (const blend of [-1, 0.1, 101, null]) assert.deepEqual(evaluate({...melo, blend}), unavailable);
assert.deepEqual(evaluate({...ray, speed: 100}), unavailable);
assert.deepEqual(evaluate({...ray, blend: 41}), unavailable);
assert.deepEqual(evaluate({...ray, id: undefined}), unavailable);
assert.deepEqual(evaluate({...ray, id: "lab-2k27-1"}), unavailable);
assert.equal(evaluate({...melo, id: undefined}).measured, melo);
assert.deepEqual(evaluate({...melo, base: "Unknown"}), unavailable);
assert.deepEqual(evaluate({...melo, blend: 59}), {measured: null,
  references: [{id: melo.id, width: 60}, {id: "pc-2k27-78", width: 50}]});
assert.deepEqual(evaluate({...melo, speed: 50}), {measured: null,
  references: [{id: melo.id, width: 60 / 0.9}, {id: "pc-2k27-78", width: 50 / 0.9}]});
const bertans = byId("lab-2k27-14");
assert.equal(evaluate({...bertans, release2: "Unused"}).measured, bertans);
assert.equal(evaluate({...bertans, release2: "Beluba", blend: 20}).measured, bertans);
assert.equal(evaluate({...bertans, release1: "Unused", release2: "Beluba", blend: 0}).measured, bertans);
assert.equal(evaluate({...bertans, blend: 99}).measured, null);
const query = require("./jump_shots.cjs");
const audit = query(["--audit"]);
assert.deepEqual(audit.sameBaseAndSpeed.map(p => p.differenceMs).sort((a, b) => a-b), [0, 0, 5, 10]);
assert.equal(audit.noKnownDifferences, 0);
const meloPair = audit.sameBaseAndSpeed.find(p => p.ids.includes(melo.id));
assert.deepEqual(meloPair.unknown, ["platform", "cue"]);
assert.deepEqual(meloPair.different, ["height", "weight", "three", "difficulty"]);
const curryPair = audit.sameBaseAndSpeed.find(p => p.ids.includes("lab-2k27-9"));
assert.deepEqual(curryPair.unknown, ["platform"]);
assert.deepEqual(curryPair.different, ["weight", "three", "difficulty", "cue"]);
const flaggPair = audit.sameBaseAndSpeed.find(p => p.ids.includes("pc-2k27-27"));
assert.deepEqual(flaggPair.unknown, []);
assert.deepEqual(flaggPair.different, ["height", "three"]);
for (const three of ["92", "93"]) {
  const result = query(["--height", "77", "--three", three]);
  assert.equal(result.count, 14);
  assert.equal(new Set(result.matches.map(s => s.base)).size, 11);
  assert(!result.matches.some(s => s.test.height === 77 && s.test.three === Number(three)));
}
assert.equal(query(["--id", ray.id, "--three", "91"]).eligible, false);
assert.equal(query(["--id", ray.id, "--speed", "100"]).status, "unavailable");
assert.equal(query(["--id", ray.id, "--release1", ray.release2, "--release2", ray.release1,
  "--blend", "58"]).measured.id, ray.id);
const changedBase = ["--id", "lab-2k27-1", "--base", "Ray Allen", "--release2", "Beluba", "--blend", "42"];
assert.throws(() => query(changedBase), /指定 --speed/);
assert.equal(query([...changedBase, "--speed", "100"]).status, "unavailable");
assert.equal(query(["--base", melo.base, "--release1", melo.release1, "--release2", melo.release2,
  "--blend", "60", "--speed", "100"]).measured.id, melo.id);
for (let i = 0; i <= 100; i++) {
  const result = query(["--id", melo.id, "--blend", String(i)]);
  if (i === 60) {
    assert.equal(result.status, "measured");
    assert.equal(result.stats.width, 60);
  } else {
    assert.equal(result.status, "estimate");
    assert.equal(result.eligible, null);
    assert(!("measured" in result || "stats" in result));
    assert.deepEqual(result.widths.map(r => r.widthMs), [60, 50]);
  }
}
const custom = ["--base", "Ray Allen", "--release1", "Beluba", "--release2", "Brandon Ingram", "--blend", "74"];
for (const [speed, width] of [[50, 37], [75, 35.15], [100, 33.3]]) {
  const result = query([...custom, "--speed", String(speed), "--normal-ms", "37"]);
  assert.equal(result.source, "user-normal-ms");
  assert(Math.abs(result.widths[0].widthMs - width) < 1e-9);
}
assert.equal(query([...custom, "--speed", "25", "--normal-ms", "37"]).status, "unavailable");
assert.throws(() => query(["--id", "missing"]));
assert.throws(() => query(["--id", melo.id, "--speed", "42"]));
assert.throws(() => query(["--id", melo.id, "--blend", ""]));
assert.throws(() => query(["--height", "196"]));
assert.throws(() => query(["--id", ray.id, "--blend", "39"]));
assert.throws(() => query([...custom, "--speed", "50", "--normal-ms", "0"]));
console.log("Jump shots: 29 measurements, 391 hold samples, 5183 attempts, matching and width estimates OK.");
