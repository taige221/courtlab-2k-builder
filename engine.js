/* NBA 2K27 type scanner. See SOURCES.md for score, constraint and budget conventions. */
function createBuildEngine(tables) {
  "use strict";
  const {positions, heights, scale} = tables.BuildData;
  const defaults = { position: "SG", height: 77, weight: 215, span: 80 };
  const names = "近距离投篮 突破上篮 突破扣篮 原地扣篮 背身控制 中距离 三分 罚球 传球准确性 控球 运球速度 内线防守 外线防守 抢断 盖帽 进攻篮板 防守篮板 速度 敏捷 力量 弹跳".split(" ");
  const groups = ["终结","投射","组织","防守","篮板","身体"];
  const attrs = names.map((name, i) => ({name, group:groups[[5,8,11,15,17,21].findIndex(end=>i<end)]}));
  const sgNames = "攻防均衡型 持球进攻型 突破终结型 背身技术型 突投持球型 双投射型 外线投射持球型 三威胁进攻型 运动能力终结型 投射组织型 持球组织型 外线双向型 抢断投射型 双向侧翼型 外线锁防型".split(" ");
  const n = attrs.length;
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const points = v => v.reduce((sum, r) => sum + r - 25, 0);
  const EPS = 1e-10;
  function ranges(body) {
    const rows = positions[body.position] || positions.SG;
    const hs = Object.keys(rows).map(Number);
    const height = [Math.min(...hs), Math.max(...hs)];
    const row = rows[clamp(Math.round(body.height || defaults.height), ...height)];
    return {height, weight:row.slice(0,2), span:row.slice(2)};
  }
  function multiplier(rows, value, i) {
    const [a,b] = rows;
    const f = Math.fround;
    const t = f(clamp((value-a[0])/(b[0]-a[0]), 0, 1));
    return f(a[1][i] + f(t*f(b[1][i]-a[1][i])));
  }
  function bodyCaps(body, d) {
    const f = Math.fround;
    return d.heightMult.map((h,i) => {
      const wi = multiplier(d.weightMult, body.weight, i);
      const sp = multiplier(d.spanMult, body.span, i);
      const x = f(25+f(f(f(74*h)*wi)*sp));
      const rounded = x % 1 === 0.5 ? 2*Math.round(x/2) : Math.round(x);
      return clamp(rounded,25,99);
    });
  }
  // Shortest-path closure of r[a] - r[b] <= delta includes indirect links.
  function distances(links) {
    const dist = names.map((_,i) => names.map((_,j) => i===j ? 0 : Infinity));
    for (const [a,b,d] of links) dist[a][b] = Math.min(dist[a][b],d);
    for (let k=0;k<n;k++) for (let i=0;i<n;i++) for (let j=0;j<n;j++)
      dist[i][j] = Math.min(dist[i][j],dist[i][k]+dist[k][j]);
    return dist;
  }
  function linkedLimits(caps,dist) {
    return caps.map((c,i)=>Math.min(c,...caps.map((x,j)=>x+dist[i][j])));
  }
  const lowerLinked = (m,v,i,r) => v.map((old,j)=>Math.min(old,r+m.dist[j][i]));
  function project(m, ratings) {
    const bounded = ratings.map((r,i) => clamp(Math.round(r),25,m.limits[i]));
    return bounded.map((v,b) => Math.max(v, ...bounded.map((a,i)=>a-m.dist[i][b])));
  }
  function rangeFor(m, v, i) {
    let lo=25, hi=m.limits[i];
    for (let j=0;j<n;j++) if (j!==i) {
      lo=Math.max(lo,v[j]-m.dist[j][i]);
      hi=Math.min(hi,v[j]+m.dist[i][j]);
    }
    return [lo,hi];
  }
  function sums(m,v) {
    const num = new Float64Array(15), den = new Float64Array(15);
    for (let t=0;t<15;t++) for (let i=0;i<n;i++) {
      const w = m.weights[t][i]*scale[i][v[i]];
      num[t]+=w*v[i]; den[t]+=w;
    }
    return {num,den};
  }
  function ranking(m, totals) {
    let type=0, best=-Infinity;
    for (let t=0;t<15;t++) {
      const raw=totals.num[t]/totals.den[t];
      if(raw>best+EPS) {best=raw;type=t;}
    }
    return {type,ovr:25+(best-25)*m.factor};
  }
  function score(m,v) { return ranking(m,sums(m,v)); }
  function relativeWeights(m) {
    const count=m.weights.length;
    // Work in hundredths so equal deviations tie even across different attributes.
    const totals=attrs.map((_,i)=>m.weights.reduce((sum,row)=>sum+Math.round(row[i]*100),0));
    return m.weights.map(row=>row.map((w,i)=>(Math.round(w*100)*count-totals[i])/(100*count)));
  }
  function inspect(m, v) {
    const {type,ovr}=score(m,v);
    const floors=v.map((current,i)=>{
      const [lo]=rangeFor(m,v,i);
      const trial=v.slice();
      for(let r=current-1;r>=lo;r--) {
        trial[i]=r;
        const s=score(m,trial);
        if(s.type!==type || s.ovr>99+EPS) return r+1;
      }
      return lo;
    });
    return {type,ovr,points:points(v),floors};
  }
  function planEdit(m, v, i, wanted, locks) {
    const blockers=[];
    if (!Number.isInteger(i) || i<0 || i>=n || !Number.isFinite(wanted))
      return {values:v.slice(),blockers};
    const goal=clamp(Math.round(wanted),25,m.limits[i]);
    const step=Math.sign(goal-v[i]);
    if(!step) return {values:v.slice(),goal,blockers,overBudget:false};
    const linked=r=>step>0 ? v.map((old,j)=>Math.max(old,r-m.dist[i][j])) : lowerLinked(m,v,i,r);
    const target=linked(goal);
    let allowed=goal;
    for(let j=0;j<n;j++) {
      if(!locks?.[j] || target[j]===v[j]) continue;
      blockers.push({index:j,required:target[j]});
      allowed=step>0 ? Math.min(allowed,v[j]+m.dist[i][j]) : Math.max(allowed,v[j]-m.dist[j][i]);
    }
    const overBudget=score(m,target).ovr>99+EPS;
    if(allowed===goal && !overBudget) return {values:target,goal,blockers,overBudget};
    // Pick the closest feasible rating without moving a locked attribute.
    for(let r=allowed;step*(r-v[i])>0;r-=step) {
      const trial=linked(r);
      if(score(m,trial).ovr<=99+EPS) return {values:trial,goal,blockers,overBudget};
    }
    return {values:v.slice(),goal,blockers,overBudget};
  }
  function edit(m,v,i,wanted,locks) {
    return planEdit(m,v,i,wanted,locks).values;
  }
  function fitToBody(m,previous,locks) {
    // Greatest vector below the previous allocation and the new caps that satisfies every link.
    const ceiling=linkedLimits(previous.map((v,i)=>Math.min(v,m.caps[i])),m.dist);
    let v=ceiling, overall=score(m,v).ovr;
    if(overall<=99+EPS) return v;
    while(overall>99+EPS) {
      let best=null;
      for(let i=0;i<n;i++) {
        if(v[i]<=25) continue;
        const trial=lowerLinked(m,v,i,v[i]-1);
        const next=score(m,trial).ovr;
        const lost=points(v)-points(trial);
        const lockedLoss=v.reduce((sum,r,j)=>sum+(locks[j] ? r-trial[j] : 0),0);
        const gain=(overall-Math.max(99,next))/lost;
        if(!best || lockedLoss<best.lockedLoss || (lockedLoss===best.lockedLoss && gain>best.gain))
          best={trial,next,lockedLoss,gain};
      }
      v=best.trial;
      overall=best.next;
    }
    // Restore any cuts that the final budget can absorb, with locked attributes first.
    const reduced=ceiling.map((_,i)=>i).filter(i=>v[i]<ceiling[i]);
    reduced.sort((a,b)=>Number(locks[b])-Number(locks[a]));
    for(const i of reduced) v=edit(m,v,i,ceiling[i]);
    return v;
  }
  function editRanges(m,base,locks) {
    return base.map((value,i) => locks?.[i] ? [value,value] : [
      edit(m,base,i,25,locks)[i],
      edit(m,base,i,m.limits[i],locks)[i]
    ]);
  }
  // Count joint increases from this allocation. Each candidate keeps locks,
  // linked ratings and all 15 type scores within the 99 OVR budget.
  function remaining(m,base,locks,ranges=editRanges(m,base,locks)) {
    const ceilings=ranges.map(([,high])=>high);
    const total=points(base);
    if(score(m,ceilings).ovr<=99+EPS) {
      const count=points(ceilings)-total;
      return {lower:count,upper:count,values:ceilings};
    }
    // At the 99 boundary each attribute's weighted budget cost increases
    // monotonically in the tuning table. Its individual reachable ceiling
    // therefore also bounds it in any joint increase.
    const upper=points(ceilings)-total;
    const v=base.slice(), totals=sums(m,v);
    const threshold=25+(99+EPS-25)/m.factor;
    while(true) {
      let pick=-1, best=Infinity;
      for(let i=0;i<n;i++) {
        const r=v[i]+1;
        if(r>ceilings[i] || v.some((other,j)=>r-other>m.dist[i][j] && j!==i)) continue;
        const ds=scale[i][r]-scale[i][r-1];
        const dv=r*scale[i][r]-(r-1)*scale[i][r-1];
        let highest=-Infinity;
        for(let t=0;t<m.weights.length;t++) {
          const w=m.weights[t][i];
          highest=Math.max(highest,(totals.num[t]+w*dv)/(totals.den[t]+w*ds));
        }
        if(highest<=threshold && highest<best) {best=highest;pick=i;}
      }
      if(pick<0) break;
      const r=++v[pick];
      const ds=scale[pick][r]-scale[pick][r-1];
      const dv=r*scale[pick][r]-(r-1)*scale[pick][r-1];
      for(let t=0;t<m.weights.length;t++) {
        totals.num[t]+=m.weights[t][pick]*dv;
        totals.den[t]+=m.weights[t][pick]*ds;
      }
    }
    return {lower:points(v)-total,upper,values:v};
  }
  const budgetBand = {low:25, high:99};
  const near99 = {low:98.5, high:99};
  const at60 = {low:60, high:60.5};
  function inBand(ovr,band) {
    if(band===at60) return ovr>=band.low && ovr<band.high;
    return ovr>=band.low-EPS && ovr<=band.high+EPS;
  }
  // Start from a continuous optimum at a neighboring body and admit only
  // legal, reclassified integer allocations in the requested score band.
  function refine(m, seed, t, direction, band = near99) {
    const v=project(m,seed);
    const totals=sums(m,v);
    const weights=m.weights;
    const lo=25+(band.low-25)/m.factor;
    const hi=25+(band.high-25-(band===at60 ? 1e-9 : 0))/m.factor;
    function loss(target,rival) {
      const gap=Math.max(0,lo-target,target-hi);
      const miss=Math.max(0,rival-target+1e-7);
      return gap*gap + miss*miss + .02*(gap+miss);
    }
    const rivals=m.rivals[t];
    function penalty(i, ds, dv) {
      const raw=k=>(totals.num[k]+weights[k][i]*dv)/(totals.den[k]+weights[k][i]*ds);
      const target=raw(t);
      let rival=0;
      for (const k of rivals) rival=Math.max(rival,raw(k));
      return loss(target,rival);
    }
    let best=null;
    for(let sweep=0;sweep<210;sweep++) {
      const current=penalty(0,0,0);
      if(current===0) best=v.slice();
      let next=current, gain=0, move;
      for(let i=0;i<n;i++){
        const [low,high]=rangeFor(m,v,i);
        for(const delta of [-8,-3,-1,1,3,8]){
          const r=clamp(v[i]+delta,low,high);
          if(r===v[i]) continue;
          const ds=scale[i][r]-scale[i][v[i]];
          const dv=scale[i][r]*r-scale[i][v[i]]*v[i];
          const p=penalty(i,ds,dv), g=direction*(r-v[i]);
          if(p<next-1e-14 || (p===0 && next===0 && g>gain)){
            next=p;gain=g;move={i,r,ds,dv};
          }
        }
      }
      if(!move) break;
      const {i,r,ds,dv}=move;
      for(let k=0;k<15;k++){totals.num[k]+=weights[k][i]*dv;totals.den[k]+=weights[k][i]*ds;}
      v[i]=r;
    }
    // At a one-coordinate local minimum, try a two-coordinate exchange.
    if(!best && band!==budgetBand) best=repairPair(m,v,t,band);
    if(best) {
      const s=score(m,best);
      if(s.type===t && inBand(s.ovr,band)) return best;
    }
    return null;
  }
  function repairPair(m,v,t,band) {
    for(let i=0;i<n;i++){
      const [a,b]=rangeFor(m,v,i);
      for(const step of [-2,2,-5,5]) {
        const trial=v.slice();trial[i]=clamp(v[i]+step,a,b);
        if(trial[i]===v[i]) continue;
        for(let j=0;j<n;j++) if(j!==i){
          const [c,d]=rangeFor(m,trial,j);
          for(let r=Math.max(c,v[j]-3);r<=Math.min(d,v[j]+3);r++){
            trial[j]=r;
            const s=score(m,trial);
            if(s.type===t && inBand(s.ovr,band)) return trial;
          }
          trial[j]=v[j];
        }
      }
    }
    return null;
  }
  function auto(m,v,t,mode,locks) {
    const result=m.types[t];
    if(!result || result.alias!==null) return null;
    const floor = mode==="min60" ? at60.low : 25;
    const current=score(m,v);
    if(current.type===t && current.ovr>=floor) return v.slice();
    // Fixing an attribute bounds every linked rating, including indirect links.
    // Respect those bounds before projection so it cannot move a locked value.
    const fixed=m.limits.map((limit,i)=>{
      let low=25, high=limit;
      locks?.forEach((locked,j)=>{
        if(locked) {
          low=Math.max(low,v[j]-m.dist[j][i]);
          high=Math.min(high,v[j]+m.dist[i][j]);
        }
      });
      return [low,high];
    });
    // Move back toward a witness, preserving as much of the user's allocation as feasible.
    let closest=null, distance=Infinity;
    for(const seed of [result.min60,result.min99,result.max,result.maxAny].filter(Boolean)) {
      for(let k=1;k<=50;k++){
        const trial=project(m,v.map((r,i)=>clamp(r+(seed[i]-r)*k/50,...fixed[i])));
        const s=score(m,trial);
        if(s.type===t && s.ovr>=floor && s.ovr<=99+EPS){
          const change=trial.reduce((sum,r,i)=>sum+Math.abs(r-v[i]),0);
          if(change<distance){distance=change;closest=trial;}
          break;
        }
      }
    }
    return closest;
  }
  function scan(body) {
    const limits=ranges(body);
    if(!positions[body.position] || ["height","weight","span"].some(key=>
      !Number.isInteger(body[key]) || body[key]<limits[key][0] || body[key]>limits[key][1]))
      throw new RangeError("体型参数超出当前位置允许的范围");
    const d=heights[body.height], caps=bodyCaps(body,d);
    const dist=distances(d.links), weights=d.weights;
    const m={body:{...body},caps,dist,weights,limits:linkedLimits(caps,dist),
      factor:(d.lerp[1][1]-25)/(d.lerp[0][1]-25)};
    const aliases=weights.map((row,i)=>weights.findIndex((other,j)=>j<i&&row.every((v,k)=>v===other[k])));
    m.rivals=weights.map((row,t)=>weights.map((_,k)=>k).filter(k=>k!==t && aliases[k]<0));
    const anchors=tables.BuildSeeds[body.height].slice().sort((a,b)=>
      Math.hypot((a[0]-body.weight)/65,(a[1]-body.span)/6)-Math.hypot((b[0]-body.weight)/65,(b[1]-body.span)/6));
    m.isDefaultBody=Object.keys(defaults).every(k=>body[k]===defaults[k]);
    m.types=weights.map((row,t)=>{
      const top=row.map((_,i)=>i).sort((a,b)=>row[b]-row[a]);
      const name=body.height===77?sgNames[t]:names[top[0]]+" · "+names[top[1]];
      const type={id:t,name,weights:row,alias:aliases[t]<0?null:aliases[t],max:null,min99:null};
      type.min60=null;
      type.certified={};
      type.maxAny=null;
      if(type.alias!==null) return type;
      const candidates=[];
      for(let mode=0;mode<2;mode++){
        for(const anchor of anchors){
          const v=refine(m,anchor[2][t][mode],t,mode===0?-1:1);
          if(v){candidates.push(v);break;}
        }
      }
      candidates.sort((a,b)=>points(a)-points(b));
      if(candidates.length){type.min99=candidates[0];type.max=candidates[candidates.length-1];}
      // A low-score type witness can seed the high-spend search internally.
      const start=type.max || project(m,d.minimum[t]);
      const wideSeeds=[start,anchors[0][2][t][2] || anchors[0][2][t][1]];
      const wider=[start];
      for (const seed of wideSeeds) {
        const result=refine(m,seed,t,1,budgetBand);
        if(result) wider.push(result);
      }
      type.maxAny=wider.sort((a,b)=>points(b)-points(a))[0];
      const cached = m.isDefaultBody ? tables.DefaultResults?.[t] : null;
      const validCachedSixty=cached?.min60?.values && inBand(score(m,cached.min60.values).ovr,at60);
      if (!(validCachedSixty && cached.min60.certified)) {
        const common=tables.CommonSixtySeeds[body.height][t];
        if(common) {
          const witness=project(m,common);
          const result=score(m,witness);
          if(result.type===t && inBand(result.ovr,at60)) type.min60=witness;
        }
        for (const anchor of anchors) {
          const result=refine(m,anchor[2][t][3],t,-1,at60);
          if (result) {
            if(!type.min60 || points(result)<points(type.min60)) type.min60=result;
            break;
          }
        }
      }
      type.bounds={};
      if(cached) {
        for(const [mode,record] of Object.entries(cached || {})) {
          if (mode==="min60" && !validCachedSixty) continue;
          const v=record.values;
          if((!v && record.infeasible && record.certified) || (v && score(m,v).type===t)) {
            const old=type[mode];
            if (!old || !v || (mode.startsWith("min") ? points(v)<=points(old) : points(v)>=points(old))) {
              type[mode]=v;
            }
            type.bounds[mode]=record.bound;
            type.certified[mode]=record.certified;
          }
        }
      }
      // The unrestricted maximum covers the 99 band. Share witnesses and
      // certificates whenever the same allocation belongs to both domains.
      if(type.max && points(type.max)>points(type.maxAny)) type.maxAny=type.max;
      if(score(m,type.maxAny).ovr>=98.5-EPS && (!type.max || points(type.maxAny)>=points(type.max))) {
        type.max=type.maxAny;
        if(!type.min99 || points(type.maxAny)<points(type.min99)) type.min99=type.maxAny;
        if(type.certified.maxAny) type.certified.max=true;
      }
      for(const mode of ["maxAny","max","min99","min60"]) {
        if(type[mode] && points(type[mode])===type.bounds[mode]) type.certified[mode]=true;
      }
      return type;
    });
    return m;
  }
  const tierNames=["青铜","白银","黄金","名人堂"];
  function qualifies(requirements,values) {
    if(!requirements.length) return true;
    const meets = r => values[r.index]>=r.min;
    let matched=meets(requirements[0]);
    for(let i=1;i<requirements.length;i++) {
      matched=requirements[i-1].next==="OR" ? matched || meets(requirements[i]) : matched && meets(requirements[i]);
    }
    return matched;
  }
  function breakerGain(weight,maxWeight,rating,cap) {
    const weightGap=(maxWeight-weight)/maxWeight;
    const factor=15+Math.trunc((350-14*rating)/74);
    return Math.min(cap-rating,Math.max(1,Math.round(weightGap*factor)));
  }
  function breakers(m,base,selected=[]) {
    const {type}=score(m,base);
    const weights=m.weights[type], maxWeight=Math.max(...weights);
    const rows=base.map((start,i)=>{
      const cap=m.caps[i];
      const requested=Number.isFinite(selected[i]) ? clamp(Math.trunc(selected[i]),0,5) : 0;
      const gains=[];
      let max=start, final=start, applied=0;
      for(let step=0;step<5;step++) {
        const gain=breakerGain(weights[i],maxWeight,max,cap);
        gains.push(gain);
        max+=gain;
        if(step<requested && gain>0) { applied++; final=max; }
      }
      return {base:start,cap,gains,applied,final,max};
    });
    const counts=rows.map(row=>row.applied);
    return {type,rows,counts,values:rows.map(row=>row.final),used:counts.reduce((a,b)=>a+b,0)};
  }
  function badgeReport(height,base,effective=base) {
    const badges=tables.BuildBadges.map(b=>{
      const eligibleHeight=height>=b.height[0] && height<=b.height[1];
      const level=v=>eligibleHeight ? b.tiers.findLastIndex(req=>qualifies(req,v)) : -1;
      const baseTierIndex=level(base), tierIndex=effective===base ? baseTierIndex : level(effective);
      return {...b,eligibleHeight,baseTierIndex,tierIndex,tier:tierNames[tierIndex] || "未达成",
        requirements:b.tiers[tierIndex] || []};
    });
    const table=tables.BuildTokenThresholds[height];
    const tokens=Object.fromEntries(groups.map(g=>[g,table ? 0 : null]));
    if(table) table.forEach((thresholds,i)=>{
      tokens[attrs[i].group]+=thresholds.filter(r=>base[i]>=r).length;
    });
    return {badges,unlocked:badges.filter(b=>b.tierIndex>=0).length,tokens,
      tokenTotal:table ? Object.values(tokens).reduce((a,b)=>a+b,0) : null};
  }
  function badges(height,values) {
    return badgeReport(height,values).badges.filter(b=>b.tierIndex>=0);
  }

  // Named attribute gates from the pinned Build Lab data/takeovers.json.
  const takeoverRules = [
    ["投射","Default Shooting","提升投射属性",[]],
    ["投射","Shot Artist","强化运球后投篮",[[6,89],[5,89]],"OR"],
    ["投射","Calibrated","强化定点投篮",[[6,85],[5,85]],"OR"],
    ["投射","Zip Code","延伸远投射程",[[6,91]]],
    ["终结","Default Finishing","提升终结属性",[]],
    ["终结","Navigator","强化突破及变式上篮",[[1,85]]],
    ["终结","Airspace","强化突破扣篮",[[2,87],[20,75]]],
    ["终结","Inside Touch","强化原地上篮",[[0,85]]],
    ["终结","Detonator","强化原地扣篮",[[3,85]]],
    ["终结","Paint Surgeon","强化背身勾手及后仰投篮",[[0,80],[4,75]]],
    ["组织","Default Playmaking","提升组织属性",[]],
    ["组织","Blur","强化持球过人",[[9,85],[10,80]]],
    ["组织","Cook","提高运球晃开防守者的机会",[[9,90]]],
    ["组织","Dishmaster","提升接球队友的终结与投射",[[8,80]]],
    ["防守","Default Defense","提升防守属性",[]],
    ["防守","Glue","增加迫使对手停球或掉球的机会",[[12,85]]],
    ["防守","Hawk","强化持球抢断",[[13,85]]],
    ["防守","Rim Guardian","强化护筐与背身防守",[[11,80],[14,80]]],
    ["篮板","Default Rebounding","提升篮板属性",[]],
    ["篮板","Demolition","强化掩护",[[19,88]]],
    ["篮板","Muscle","强化卡位对抗",[[15,80],[16,80],[19,80]]],
    ["篮板","Second Chance","显示投篮反馈，强化补篮",[[15,80]]],
    ["篮板","See the Future","显示投失后的落点",[[15,85],[16,85]]],
    ["通用","Hydration Hero","暂时停止消耗体力与爆发力",[]],
  ];
  const combine = (a,b) => a.map((r,i)=>Math.max(r,b[i]));
  // For positive thresholds, each alternative has a least legal allocation.
  // Closing its links and checking all type scores tests the whole conjunction.
  function gateWitnesses(m,requirements) {
    let paths=[[]];
    requirements.forEach((gate,i)=>{
      if(i && requirements[i-1].next==="OR") paths.push([gate]);
      else paths=paths.map(path=>[...path,gate]);
    });
    return paths.flatMap(path=>{
      const floor=Array(n).fill(25);
      for(const {index,min} of path) {
        if(min>m.limits[index]) return [];
        floor[index]=Math.max(floor[index],min);
      }
      const v=project(m,floor);
      return score(m,v).ovr<=99+EPS ? [v] : [];
    });
  }
  function bodyPotential(m) {
    const base=Array(n).fill(25);
    const ceilings=editRanges(m,base,[]).map(range=>range[1]);
    const badges=tables.BuildBadges.map(badge=>{
      const fits=m.body.height>=badge.height[0] && m.body.height<=badge.height[1];
      const tiers=badge.tiers.map(req=>fits ? gateWitnesses(m,req) : []);
      const tierIndex=tiers.findLastIndex(options=>options.length);
      return {...badge,tierIndex,tier:tierNames[tierIndex] || "不可达",options:tiers.flat()};
    });
    // A stronger witness for the same badge can never improve a count objective.
    const available=badges.filter(b=>b.tierIndex>=0).map(b=>{
      const minimal=[];
      for(const v of b.options.sort((a,c)=>points(a)-points(c))) {
        if(!minimal.some(other=>other.every((r,i)=>r<=v[i]))) minimal.push(v);
      }
      return minimal;
    }).sort((a,b)=>a.length-b.length);
    let bestCount=0, joint=base;
    function search(index,count,v) {
      if(count>bestCount) { bestCount=count; joint=v; }
      if(count+available.length-index<=bestCount) return;
      const options=available[index];
      if(options.some(option=>option.every((r,i)=>r<=v[i]))) {
        search(index+1,count+1,v);
        return;
      }
      for(const option of options) {
        const next=combine(v,option);
        if(score(m,next).ovr<=99+EPS) search(index+1,count+1,next);
        if(bestCount===available.length) return;
      }
      search(index+1,count,v);
    }
    search(0,0,base);
    const jointReport=badgeReport(m.body.height,joint);
    const takeovers=takeoverRules.map(([group,name,effect,gates,operator="AND"])=>{
      const requirements=gates.map(([index,min])=>({index,min,next:operator}));
      return {group,name,effect,requirements,reachable:gateWitnesses(m,requirements).length>0};
    });
    return {ceilings,badges,joint,jointReport,takeovers};
  }
  return {defaults,attrs,ranges,scan,inspect,auto,edit,planEdit,editRanges,fitToBody,score,relativeWeights,badges,breakerGain,breakers,badgeReport,remaining,bodyPotential};
}
globalThis.BuildEngine = createBuildEngine(globalThis);
