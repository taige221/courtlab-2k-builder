"""Build continuous starting points for the OVR integer search. Run after compile_data.py."""
import json
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from scipy.optimize import Bounds, LinearConstraint, milp, minimize

ROOT = Path(__file__).resolve().parents[1]
DATA = json.loads((ROOT / "data.js").read_text().split("globalThis.BuildData = ")[1].rstrip(";\n"))
SCALE = np.array(DATA["scale"])
AX = np.arange(21)


def interpolate(rows, x):
    (lo, a), (hi, b) = rows[0], rows[-1]
    return np.array(a) + np.clip((x-lo)/(hi-lo), 0, 1)*(np.array(b)-a)


def seeds(task):
    height, weight, span = task
    d = DATA["heights"][height]
    caps = np.clip(np.rint(25+74*np.array(d["heightMult"])*interpolate(d["weightMult"], weight)
                           *interpolate(d["spanMult"], span)), 25, 99)
    ws = np.array(d["weights"])
    ws /= ws.sum(axis=1)[:, None]
    links = np.zeros((len(d["links"]), 21))
    for i, (a, b, _) in enumerate(d["links"]):
        links[i, a], links[i, b] = 1, -1
    linked = LinearConstraint(links, -np.inf, [v[2] for v in d["links"]])
    def raw_for(ovr):
        return 25 + (ovr-25)/74*(d["lerp"][0][1]-25)
    out = []
    for t in range(15):
        if d["minimum"][t] is None:
            out.append(None)
            continue
        raw = raw_for(98.75)
        rival = ws[~np.all(ws == ws[t], axis=1)]
        # A common separating score turns all 14 rival comparisons into
        # separable functions of the continuous ratings.
        rows = np.vstack([ws[t], -ws[t], -rival])
        slack = np.array([0, .08]+[-.10]*len(rival))

        def scaled(x):
            lo = np.minimum(x.astype(int), 98)
            delta = SCALE[AX, lo+1]-SCALE[AX, lo]
            scale = SCALE[AX, lo]+(x-lo)*delta
            return scale*(x-raw), scale+delta*(x-raw)

        def con(x):
            return rows @ scaled(x)[0] + slack

        def jac(x):
            return rows * scaled(x)[1]

        pair = []
        for direction in (1, -1):
            x0 = np.minimum(caps, raw)
            res = minimize(lambda x: direction*x.sum(), x0,
                           jac=lambda x: np.full(21, float(direction)),
                           method="SLSQP", bounds=Bounds(np.full(21,25), caps),
                           constraints=[linked, {"type":"ineq","fun":con,"jac":jac}],
                           options={"maxiter":100,"ftol":.00001})
            pair.append(np.rint(res.x).astype(int).tolist())
        # Allow the common winning score to vary for the unrestricted high
        # template. Some short-body combinations can form a type at low OVR
        # but cannot support that type in the near-99 band.
        rows = np.vstack([ws[t], -ws[t], -rival])
        pad = np.array([.00001,.00001]+[-.003]*len(rival))
        def free_components(v):
            x, q = v[:21], v[21]
            lo = np.clip(x.astype(int),25,98)
            delta = SCALE[AX,lo+1]-SCALE[AX,lo]
            sc = SCALE[AX,lo]+(x-lo)*delta
            return rows @ (sc*(x-q))+pad, np.c_[rows*(sc+delta*(x-q)), -rows@sc]
        lo = np.r_[np.full(21,25),25]
        hi = np.r_[caps, d["lerp"][0][1]]
        start = np.r_[pair[1],raw]
        res = minimize(lambda v: -v[:21].sum(),start,jac=lambda v: np.r_[-np.ones(21),0],
                       method="SLSQP",bounds=Bounds(lo,hi),
                       constraints=[LinearConstraint(np.c_[links,np.zeros(len(links))],-np.inf,linked.ub),
                                    {"type":"ineq","fun":lambda v: free_components(v)[0],
                                     "jac":lambda v: free_components(v)[1]}],
                       options={"maxiter":120,"ftol":.00001})
        pair.append(np.rint(res.x[:21]).astype(int).tolist())
        # Aim just inside the 60 band to leave room for integer rounding.
        raw = raw_for(60.15)
        start = np.clip(25+(np.array(pair[0])-25)*.5,25,caps)
        res = minimize(np.sum,start,jac=lambda x: np.ones(21),method="SLSQP",
                       bounds=Bounds(np.full(21,25),caps),
                       constraints=[linked,{"type":"ineq","fun":con,"jac":jac}],
                       options={"maxiter":120,"ftol":.00001})
        pair.append(np.rint(res.x).astype(int).tolist())
        out.append(pair)
    return height, weight, span, out


def common_sixty(height):
    """Find integer seeds under the tightest caps at this height across all bodies."""
    d = DATA["heights"][height]
    caps = np.full(21,74)
    for limits in (rows[height] for rows in DATA["positions"].values() if height in rows):
        for w in limits[:2]:
            for span in limits[2:]:
                raw_cap = (25+74*np.array(d["heightMult"])*interpolate(d["weightMult"],w)
                           *interpolate(d["spanMult"],span))
                caps = np.minimum(caps,np.maximum(25,np.floor(raw_cap)))
    # Up to rating 74, all rating scales are 1, so each type score and
    # comparison is linear. Leave a small margin between the winning scores.
    ws = np.array(d["weights"])
    ws /= ws.sum(axis=1)[:,None]
    factor = 74/(d["lerp"][0][1]-25)
    links = np.zeros((len(d["links"]),21))
    for i,(a,b,_) in enumerate(d["links"]):
        links[i,a],links[i,b]=1,-1
    linked = LinearConstraint(links,-np.inf,[v[2] for v in d["links"]])
    out = []
    for t,w in enumerate(ws):
        if d["minimum"][t] is None:
            out.append(None)
            continue
        competitors = ws[~np.all(ws==w,axis=1)]
        conditions = [linked,LinearConstraint(w,25+35.001/factor,25+35.499/factor),
                      LinearConstraint(w-competitors,.00001,np.inf)]
        solved = milp(np.ones(21),integrality=np.ones(21),bounds=Bounds(np.full(21,25),caps),
                      constraints=conditions,options={"time_limit":2})
        out.append(None if solved.x is None else np.rint(solved.x).astype(int).tolist())
    return out


if __name__ == "__main__":
    jobs = []
    for h in DATA["heights"]:
        ranges = [v[h] for v in DATA["positions"].values() if h in v]
        for w in (min(v[0] for v in ranges), max(v[1] for v in ranges)):
            for span in (min(v[2] for v in ranges), max(v[3] for v in ranges)):
                jobs.append((h, w, span))
    result = {}
    with ProcessPoolExecutor(max_workers=4) as pool:
        for height, weight, span, values in pool.map(seeds, jobs):
            result.setdefault(height, []).append([weight, span, values])
    common = {h:common_sixty(h) for h in DATA["heights"]}
    (ROOT/"seeds.js").write_text("// Search starting points, generated by scripts/seed_templates.py\n"
                                 + "globalThis.BuildSeeds = " + json.dumps(result,separators=(",",":")) + ";\n"
                                 + "globalThis.CommonSixtySeeds = " + json.dumps(common,separators=(",",":")) + ";\n")
