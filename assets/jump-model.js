// Offline 2K27 jump-shot measurements and same-base width references. See SOURCES.md.
((library) => {
  "use strict";
  const {shots} = library;

  function fits(shot, height, mid, three) {
    return Number.isInteger(height) && height >= 69 && height <= 88 &&
      (shot.minHeight == null || height >= shot.minHeight) &&
      (shot.maxHeight == null || height < shot.maxHeight) &&
      ((Number.isInteger(mid) && mid <= 99 && mid >= shot.mid) ||
       (Number.isInteger(three) && three <= 99 && three >= shot.three));
  }

  function stats(shot) {
    const {holds, low, high} = shot;
    const total = holds.reduce((n, h) => n + h.n, 0);
    const green = holds.filter(h => h.greens > 0);
    const peak = Math.max(...holds.map(h => h.greens / h.n));
    const peaks = holds.filter(h => h.greens / h.n === peak);
    // Never bridge a missing 5 ms sample. A lone point has no observed span.
    const runs = [];
    for (const h of holds) {
      if (h.greens / h.n < 0.8) continue;
      const prev = runs[runs.length - 1];
      if (prev && h.ms === prev.high + 5) {
        prev.high = h.ms;
        prev.width = prev.high - prev.low;
      } else {
        runs.push({low: h.ms, high: h.ms, width: 0});
      }
    }
    const longest = Math.max(...runs.map(r => r.width));
    return {low, high, width: high - low, total, peaks,
      bands: runs.filter(r => r.width === longest),
      observedLow: green[0].ms, observedHigh: green[green.length - 1].ms};
  }

  // Applying the reported relative speed effects to ms is a modeling assumption.
  // https://www.nba2klab.com/release-speed-test gives no precise slow coefficients.
  const factors = new Map([[50, 1], [75, 0.95], [100, 0.90]]);
  function scaleWidth(width, fromSpeed, toSpeed) {
    if (!Number.isFinite(width) || width <= 0 || !factors.has(fromSpeed) || !factors.has(toSpeed)) return null;
    const scaled = width * (factors.get(toSpeed) / factors.get(fromSpeed));
    return Number.isFinite(scaled) ? scaled : null;
  }

  function sameBlend(a, b) {
    // Canonicalize the effective mix, including a single release entered twice.
    function mix({release1, release2, blend}) {
      if (blend === 0) return [release2];
      if (blend === 100 || release1 === release2) return [release1];
      return release1 < release2 ? [release1, release2, blend] : [release2, release1, 100 - blend];
    }
    const x = mix(a), y = mix(b);
    return x.length === y.length && x.every((value, i) => value === y[i]);
  }

  function evaluate(recipe) {
    const {base, release1, release2, blend, speed} = recipe;
    const references = [];
    if (release1 && release2 && Number.isInteger(blend) && blend >= 0 && blend <= 100) {
      for (const shot of shots) {
        if (shot.base !== base) continue;
        // Unknown speeds identify only the original sample, never a shared setting.
        if (speed === null && recipe.id !== shot.id) continue;
        if (shot.speed === speed && sameBlend(shot, recipe)) return {measured: shot, references: []};
        // Other blends can reference width only, never the sample's clock or grades.
        const width = scaleWidth(shot.high - shot.low, shot.speed, speed);
        if (width !== null) references.push({id: shot.id, width});
      }
    }
    return {measured: null, references};
  }

  Object.assign(library, {fits, stats, evaluate, scaleWidth});
})(globalThis.JumpShots);
