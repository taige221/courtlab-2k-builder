"""Certify min/max integer attribute-point totals at the requested estimated OVR."""
import json
import math
import time
import warnings
from pathlib import Path

import numpy as np
from scipy.optimize import Bounds, LinearConstraint, milp
from scipy.sparse import csr_matrix, vstack

ROOT = Path(__file__).resolve().parents[1]
DATA = json.loads((ROOT / "data.js").read_text().split("globalThis.BuildData = ")[1].rstrip(";\n"))
SCALE = np.array(DATA["scale"])
AX = np.arange(21)


def endpoint(rows, x):
    (lo, a), (hi, b) = rows
    a, b = np.float32(a), np.float32(b)
    return a + np.float32(np.clip((x-lo)/(hi-lo), 0, 1)) * (b-a)


class Problem:
    def __init__(self, body, target, mode):
        pos = body["position"]
        h, w, span = (body[k] for k in ("height", "weight", "span"))
        if any(type(x) is not int for x in (h, w, span, target)):
            raise ValueError("参数必须是整数")
        bounds = DATA["positions"][pos][str(h)]
        if not (bounds[0] <= w <= bounds[1] and bounds[2] <= span <= bounds[3]
                and 0 <= target < 15 and mode in ("min60","min99","max","maxAny")):
            raise ValueError("参数超出允许范围")
        d = DATA["heights"][str(h)]
        self.weights = np.array(d["weights"])
        if any(np.array_equal(row, self.weights[target]) for row in self.weights[:target]):
            raise ValueError("此类型与编号更小的类型同权重")
        self.mode = mode
        self.low, self.high = {"min60":(60.,60.5), "maxAny":(25.,99.)}.get(mode,(98.5,99.))
        self.target = target
        self.sign = 1 if mode.startswith("min") else -1
        self.factor = 74/(d["lerp"][0][1]-25)
        self.links = d["links"]
        self.caps = np.clip(np.rint(25 + np.float32(74)*np.float32(d["heightMult"])
                            * endpoint(d["weightMult"],w)*endpoint(d["spanMult"],span)),25,99).astype(int)
        # Each high rating has one indicator. Low ratings use a single integer
        # variable because their scale is constant. With an indicator active,
        # these convex-hull inequalities fix r[i] to its selected high rating.
        pairs = [(i,r) for i,cap in enumerate(self.caps) for r in range(75,cap+1)]
        self.ia, self.ra = np.array(pairs).T
        nv = 21+len(pairs)
        self.cost = np.r_[self.sign*np.ones(21),np.zeros(nv-21)]
        self.bounds = Bounds(np.r_[np.full(21,25),np.zeros(nv-21)], np.r_[self.caps,np.ones(nv-21)])
        mat, upper = [], []
        for i in AX:
            indices = np.where(self.ia==i)[0]
            if not len(indices):
                continue
            columns = 21 + indices
            ratings = self.ra[indices]
            one_high = np.zeros(nv)
            one_high[columns] = 1
            lower_rating = np.zeros(nv)
            lower_rating[i] = -1
            lower_rating[columns] = ratings - 25
            upper_rating = np.zeros(nv)
            upper_rating[i] = 1
            upper_rating[columns] = 74 - ratings
            mat.extend([one_high, lower_rating, upper_rating])
            upper.extend([1, -25, 74])
        for i,j,delta in self.links:
            row = np.zeros(nv)
            row[i], row[j] = 1,-1
            mat.append(row)
            upper.append(delta)
        self.base = csr_matrix(np.array(mat))
        self.base_upper = np.array(upper)
        self.dt = SCALE[self.ia,self.ra]-1

    def scores(self, v):
        ws = self.weights * SCALE[AX,v]
        return 25 + self.factor*((ws @ v)/ws.sum(axis=1)-25)

    def winner(self, scores):
        best = 0
        for t in range(1,15):
            if scores[t] > scores[best] + 1e-10*self.factor:
                best = t
        return best

    def legal_ratings(self, v):
        if not isinstance(v,list) or len(v)!=21 or any(type(x) is not int for x in v):
            return False
        a = np.array(v)
        return np.all(a>=25) and np.all(a<=self.caps) and all(a[i]-a[j]<=d for i,j,d in self.links)

    def valid(self, v):
        if not self.legal_ratings(v):
            return False
        scores = self.scores(np.array(v))
        ovr = scores[self.target]
        in_band = self.low <= ovr < self.high if self.mode=="min60" else self.low-1e-10 <= ovr <= self.high+1e-10
        return self.winner(scores)==self.target and in_band

    def score_row(self, ovr, rows):
        raw = 25+(ovr-25)/self.factor
        w = self.weights[rows]
        return np.c_[w, w[:,self.ia]*self.dt*(self.ra-raw)], raw*w.sum(axis=1)

    def constraints(self, lo, hi, incumbent):
        # For any winner whose score lies in [lo,hi], every competitor must
        # score <=hi. Splitting the interval tightens this safe relaxation.
        top, ub = self.score_row(hi+1e-9, np.arange(15))
        bottom, lb = self.score_row(lo-1e-9,[self.target])
        # Also compare the target and rival residuals directly at a common
        # unknown winning score. Baseline denominators cancel after row
        # normalization. Bounding the remaining products by their interval
        # endpoints is a necessary condition and strengthens close matchups.
        norm = self.weights / self.weights.sum(axis=1)[:, None]
        diff = norm - norm[self.target]
        raw = 25+(lo-25)/self.factor
        coeff = diff[:,self.ia]*self.dt
        width = (hi-lo)/self.factor
        compare = np.c_[diff,coeff*(self.ra-raw)-width*np.maximum(coeff,0)]
        mat = vstack([self.base,csr_matrix(top),csr_matrix(-bottom),csr_matrix(compare),
                      csr_matrix(self.cost.reshape(1,-1))],format="csc")
        return LinearConstraint(mat,-np.inf,np.r_[self.base_upper,ub,-lb,np.full(15,1e-8),incumbent-1])


def remaining_points(body, base, locks, seed, timeout=2):
    p = Problem(body,0,"maxAny")
    if (not p.legal_ratings(base) or max(p.scores(np.array(base)))>99+1e-10
            or not isinstance(locks,list) or len(locks)!=21 or any(type(x) is not bool for x in locks)):
        raise ValueError("基础分配或属性锁无效")
    current = np.array(base)
    ceilings = np.where(locks,current,p.caps)
    def reachable(v):
        if not p.legal_ratings(v):
            return False
        a = np.array(v)
        return np.all(current<=a) and np.all(a<=ceilings) and max(p.scores(a))<=99+1e-10
    if not reachable(seed):
        raise ValueError("余量候选无效")
    # The winning score is the maximum of all 15 scores. A single fixed
    # upper bound on every score is sufficient when the final type may vary.
    top, top_bound = p.score_row(99+1e-10,np.arange(15))
    lower, upper = p.bounds.lb.copy(), p.bounds.ub.copy()
    lower[:21], upper[:21] = current, ceilings
    upper[21:] = (current[p.ia]<=p.ra) & (p.ra<=ceilings[p.ia])
    known = sum(seed)
    constraints = LinearConstraint(vstack([p.base,csr_matrix(top),csr_matrix(p.cost.reshape(1,-1))]),
                                   -np.inf,np.r_[p.base_upper,top_bound,-known-1])
    with warnings.catch_warnings():
        warnings.filterwarnings("ignore",message="Unrecognized options.*")
        res = milp(p.cost,integrality=np.ones(len(p.cost)),bounds=Bounds(lower,upper),constraints=constraints,
                   options={"time_limit":timeout,"mip_rel_gap":0,"threads":1,"mip_feasibility_tolerance":1e-9})
    best = seed
    if res.x is not None:
        candidate = np.rint(res.x[:21]).astype(int).tolist()
        if reachable(candidate) and sum(candidate)>known:
            best = candidate
    bound = int(sum(ceilings))
    dual = getattr(res,"mip_dual_bound",None)
    if res.status==2:  # No strictly better allocation than the verified seed.
        bound = known
    elif dual is not None and np.isfinite(dual):
        bound = min(bound,math.floor(-dual+1e-5))
    return {"values":best,"upper":max(sum(best),bound)-sum(base)}


def optimize(p, initial, timeout, publish=lambda update: None):
    if initial is not None and not p.valid(initial):
        raise ValueError("初始模板未通过校验")
    best = initial[:] if initial is not None else None
    incumbent = p.sign*sum(best) if best is not None else (sum(p.caps)+1 if p.sign==1 else -524)
    # Keep all unclosed subproblems. Dual bounds and the incumbent form the
    # certificate even if the time budget expires before optimality.
    root_bound = 525 if p.sign==1 else -int(sum(p.caps))
    pending = [(root_bound,p.low,p.high)]
    start = time.monotonic()
    def report(done=False):
        lower = min([incumbent]+[bound for bound,_,_ in pending])
        return dict(values=best,points=sum(best)-525 if best else None, bound=int(p.sign*lower-525),
                    infeasible=bool(best is None and lower>=incumbent),
                    certified=bool(lower>=incumbent),done=done,elapsed=round(time.monotonic()-start,1))
    while pending:
        remaining = timeout-(time.monotonic()-start)
        if remaining<.05: break
        pending.sort(reverse=True)
        bound,lo,hi = pending.pop()
        if bound>=incumbent: continue
        with warnings.catch_warnings():
            warnings.filterwarnings("ignore",message="Unrecognized options.*")
            res = milp(p.cost,integrality=np.ones(len(p.cost)),bounds=p.bounds,
                       constraints=p.constraints(lo,hi,incumbent),
                       options={"time_limit":remaining,"mip_rel_gap":0,"threads":1,
                                "mip_feasibility_tolerance":1e-8})
        if res.status==2: continue
        dual = getattr(res,"mip_dual_bound",None)
        if dual is not None and np.isfinite(dual):
            bound = max(bound, math.ceil(dual-1e-5))
        if res.x is not None:
            v = np.rint(res.x[:21]).astype(int).tolist()
            value = p.sign*sum(v)
            if value<incumbent and p.valid(v):
                best,incumbent = v,value
            if res.success:
                bound=max(bound,value)
        if bound>=incumbent: continue
        if res.success and res.x is not None:
            scores = p.scores(np.array(v))
            split = (scores[p.target]+max(scores))/2
            if lo+1e-9 < split < hi-1e-9:
                pending.extend([(bound,lo,split),(bound,split,hi)])
                publish(report())
                continue
        pending.append((bound,lo,hi))
        break
    return report(True)
