// Run with the public dataset checkout to also compare against independently measured values.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
for (const file of ["data","seeds","badges-data","default-results","engine"]) require("../"+file+".js");
const e=BuildEngine;
function verify(scan,v,t) {
  assert.equal(v.length,21);
  v.forEach((r,i)=>assert(Number.isInteger(r)&&r>=25&&r<=scan.caps[i]));
  for(const [a,b,d] of BuildData.heights[scan.body.height].links) assert(v[a]-v[b]<=d);
  const s=e.score(scan,v);
  assert.equal(s.type,t);
  assert(s.ovr<=99+1e-9);
  return s;
}
const m=e.scan(e.defaults);
const potential=e.bodyPotential(m);
verify(m,potential.joint,e.score(m,potential.joint).type);
assert.equal(e.badges(m.body.height,potential.joint).length,50);
assert.equal(potential.badges.filter(b=>b.tierIndex>=0).length,50);
assert.deepEqual(potential.ceilings,e.editRanges(m,Array(21).fill(25),[]).map(([,hi])=>hi));
assert.equal(potential.takeovers.length,24);
assert.equal(potential.takeovers.filter(t=>t.reachable).length,18);
assert.equal(potential.takeovers.find(t=>t.name==="Muscle").reachable,false);
assert.equal(potential.takeovers.find(t=>t.name==="Airspace").reachable,true);
// Independent measurement used for regression, outside the selectable templates.
const measuredSG=[70,67,76,30,32,85,93,71,57,82,83,65,86,88,41,65,50,95,86,54,80];
const actual=e.inspect(m,measuredSG);
assert.equal(actual.type,6);
assert.equal(actual.points,931);
assert(Math.abs(actual.ovr-98.99778354)<1e-7);
assert.equal(m.types[6].weights[9],10.97);
assert.equal(actual.floors[6],93);
const changed=e.edit(m,measuredSG,6,92);
assert.equal(e.score(m,changed).type,9);
verify(m,e.auto(m,changed,6),6);
for(const [i,floor] of actual.floors.entries()){
  const v=measuredSG.slice();
  for(let r=v[i];r>=floor;r--){v[i]=r;verify(m,v,6);}
  v[i]=floor-1;
  assert.throws(()=>verify(m,v,6));
}
for(const type of m.types) {
  const raw=verify(m,type.min60,type.id).ovr;
  assert(raw>=60 && raw<60.5);
  const restored=e.auto(m,Array(21).fill(25),type.id,"min60");
  assert(verify(m,restored,type.id).ovr>=60);
  assert.equal(type.certified.min60,true);
}
assert.equal(m.types[6].bounds.min60,285);
assert.equal(e.badges(77,measuredSG).length,31);
assert.equal(e.badges(77,m.types[6].min60).length,10);
const ratings=Array(21).fill(25);
assert.deepEqual(e.badges(77,ratings),[]);
const badgeTier=(id,height=77)=>e.badges(height,ratings).find(b=>b.id===id)?.tierIndex;
ratings[2]=99; ratings[20]=90;
assert.equal(badgeTier(18),3);
ratings[20]=89; assert(badgeTier(18)<3);
ratings[4]=99; assert.notEqual(badgeTier(30),3);
ratings[9]=97; assert.equal(badgeTier(30),3);
ratings[6]=99; assert.equal(badgeTier(44,76),3);
assert.equal(badgeTier(44,77),undefined);
// A base lock must also hold when the requested edit affects a linked attribute.
const minimum=m.types[6].min60;
const taller=e.scan({...e.defaults,height:78});
const unlocked=Array(21).fill(false);
assert.deepEqual(e.fitToBody(m,minimum,unlocked),minimum);
const longer=e.scan({...e.defaults,span:83});
const clipped=minimum.slice();
clipped[5]=90; clipped[6]=87;
assert.deepEqual(e.fitToBody(longer,minimum,Array(21).fill(true)),clipped);
const full=m.types[6].maxAny;
const locksOnShot=unlocked.slice();
locksOnShot[5]=true;
for(const fixed of [unlocked,locksOnShot,Array(21).fill(true)]) {
  const fitted=e.fitToBody(taller,full,fixed);
  verify(taller,fitted,e.score(taller,fitted).type);
  assert(fitted.every((r,i)=>r<=full[i]));
  assert.deepEqual(e.fitToBody(taller,fitted,fixed),fitted);
  for(let i=0;i<21;i++) if(fitted[i]<full[i]){
    const trial=e.edit(taller,fitted,i,fitted[i]+1);
    assert(trial[i]===fitted[i] || trial.some((r,j)=>r>full[j]));
  }
}
assert.equal(e.fitToBody(taller,full,locksOnShot)[5],full[5]);
const locks=Array(21).fill(false);
locks[1]=true;
assert.deepEqual(e.edit(m,minimum,1,99,locks),minimum);
assert(e.edit(m,minimum,0,99)[1]>minimum[1]);
assert.equal(e.edit(m,minimum,0,99,locks)[1],minimum[1]);
const speedLock=Array(21).fill(false);
speedLock[17]=true;
const restored=e.auto(m,changed,6,"min99",speedLock);
verify(m,restored,6);
assert.equal(restored[17],changed[17]);
assert.equal(e.auto(m,changed,6,"min99",Array(21).fill(true)),null);

// Lowering layup to 50 requires both close shot and midrange to follow.
const lockedShooters=Array(21).fill(false);
lockedShooters[0]=lockedShooters[5]=true;
const blocked=e.planEdit(m,minimum,1,50,lockedShooters);
assert.deepEqual(blocked.blockers,[{index:0,required:75},{index:5,required:90}]);
assert.deepEqual(blocked.values,minimum);
assert.equal(blocked.overBudget,false);
const lowered=e.planEdit(m,minimum,1,50,[]);
assert.deepEqual(lowered.blockers,[]);
assert.deepEqual([lowered.values[0],lowered.values[1],lowered.values[5]],[75,50,90]);
const raised=e.planEdit(m,minimum,0,85,locks);
assert.deepEqual(raised.blockers,[{index:1,required:60}]);
assert.deepEqual(raised.values,minimum);
const slack=minimum.slice();
slack[1]=58;
const partial=e.planEdit(m,slack,1,50,lockedShooters);
assert.equal(partial.values[1],53);
assert.deepEqual(partial.blockers,blocked.blockers);
const budgetOnly=e.planEdit(m,measuredSG,9,85,[]);
assert(budgetOnly.overBudget);
assert.deepEqual(budgetOnly.blockers,[]);

// Editable intervals include legal cascades and stop at locks and the 99 budget.
assert.deepEqual(e.editRanges(m,minimum,locks)[0],[38,78]);
assert.deepEqual(e.editRanges(m,minimum,locks)[1],[53,53]);
assert.deepEqual(e.editRanges(m,minimum,lockedShooters)[1],[53,93]);
for(const [base,fixedLocks] of [[minimum,[]],[slack,lockedShooters],[measuredSG,[]]]) {
  e.editRanges(m,base,fixedLocks).forEach(([low,high],i)=>{
    for(let wanted=24;wanted<=100;wanted++) {
      assert.equal(e.edit(m,base,i,wanted,fixedLocks)[i],Math.max(low,Math.min(high,wanted)));
    }
  });
}
assert.deepEqual(e.editRanges(m,measuredSG,[]).map(([,high])=>high),measuredSG);

// Individual reachable ceilings bound all joint extensions only while the
// per-rating budget cost at the 99 OVR boundary is non-decreasing.
for(const h of Object.values(BuildData.heights)) {
  const threshold=h.lerp[0][1];
  for(const s of BuildData.scale) for(let r=26;r<=99;r++) {
    assert(s[r]*(r-threshold)>=s[r-1]*(r-1-threshold));
  }
}
const headroom=e.remaining(m,minimum,locks);
verify(m,headroom.values,e.score(m,headroom.values).type);
assert(headroom.values.every((r,i)=>r>=minimum[i] && (!locks[i] || r===minimum[i])));
assert.equal(headroom.lower,headroom.values.reduce((sum,r,i)=>sum+r-minimum[i],0));
assert(headroom.upper>=headroom.lower);
const fixed=e.remaining(m,minimum,Array(21).fill(true));
assert.deepEqual([fixed.lower,fixed.upper],[0,0]);
const atBudget=e.remaining(m,measuredSG,Array(21).fill(false));
assert.deepEqual([atBudget.lower,atBudget.upper],[0,0]);

// User's 6′10″ C screenshot. The right-hand column shows every sequential gain.
const center=e.scan({position:"C",height:82,weight:237,span:88});
const deviations=e.relativeWeights(center);
assert.deepEqual(deviations[6].map(v=>Number(v.toFixed(2))), [
  1.20,-0.41,0.18,2.12,2.40,-1.69,-3.21,0,0.13,-1.76,-1.76,
  0.83,-1.22,-0.51,0.92,2.88,0.42,-0.42,-0.79,0.90,-0.22
]);
for(let i=0;i<21;i++) assert(Math.abs(deviations.reduce((sum,row)=>sum+row[i],0))<1e-10);
const centerBase=[87,62,68,63,54,61,71,49,79,44,42,88,40,77,92,90,95,70,67,85,83];
const selections=[0,0,0,0,5,0,2,0,0,0,0,0,0,0,1,0,4,0,1,0,0];
assert.equal(center.dist[0][4],25);
const boosted=e.breakers(center,centerBase,selections);
assert.equal(boosted.type,10);
assert.equal(boosted.used,13);
assert.deepEqual(boosted.rows.map(r=>r.gains),[
  [2,1,1,1,1],[5,5,4,4,3],[4,4,3,3,3],[3,3,3,3,2],[8,6,5,5,4],
  [6,6,4,4,2],[5,4,0,0,0],[10,8,7,5,5],[2,2,2,2,2],[8,6,6,5,4],[9,9,7,0,0],
  [1,1,1,1,1],[6,5,5,4,4],[2,2,2,1,0],[1,1,1,1,1],[1,1,1,1,1],
  [1,1,1,1,0],[2,2,2,0,0],[3,0,0,0,0],[1,1,1,1,0],[1,1,1,1,1]
]);
assert.deepEqual(boosted.values,[87,62,68,63,82,61,80,49,79,44,42,88,40,77,93,90,99,70,70,85,83]);
const after=e.badgeReport(82,centerBase,boosted.values);
assert.equal(after.unlocked,36);
assert.equal(after.badges.filter(b=>b.baseTierIndex>=0).length,30);
assert.equal(after.badges.length,53);
assert.equal(after.tokenTotal,null);
const atCap=e.breakers(center,boosted.values,Array(21).fill(5));
assert.equal(atCap.rows[6].applied,0);
assert(atCap.rows.every(r=>r.applied<=5 && r.base<=r.final && r.final<=r.max && r.max<=r.cap));
const baseBadges=e.badgeReport(77,measuredSG);
assert.deepEqual(baseBadges.tokens,e.badgeReport(77,measuredSG,e.breakers(m,measuredSG,Array(21).fill(5)).values).tokens);
let checked=0;
for(const [position,rows] of Object.entries(BuildData.positions)) {
  for(const h of Object.keys(rows)) {
    const [a,b,c,d]=rows[h];
    for(const [weight,span] of [[a,c],[b,d]]) {
      const scan=e.scan({position,height:+h,weight,span});
      for(const type of scan.types) {
        if(type.alias!==null){assert.deepEqual(type.weights,scan.types[type.alias].weights);continue;}
        if(type.min60) {
          const raw=verify(scan,type.min60,type.id).ovr;
          assert(raw>=60 && raw<60.5);
        }
        verify(scan,type.maxAny,type.id);
        for(const v of [type.min99,type.max].filter(Boolean)) assert(verify(scan,v,type.id).ovr>=98.5-1e-9);
        checked++;
      }
    }
  }
}
if(process.argv[2]){
  const data=file=>JSON.parse(fs.readFileSync(path.join(process.argv[2],file))).data;
  const ref=e.scan({position:"PG",height:75,weight:198,span:78});
  assert.deepEqual(ref.caps,data("bodies/attribute_caps_sample.json").map(row=>row.cap));
  for(const row of data("overall/mixed_vectors.json")) {
    const s=e.score(ref,row.values);
    assert.equal(s.type,row.player_type);assert(Math.abs(s.ovr-row.uncapped)<1e-4);
  }
  for(const row of data("overall/uniform_ratings.json")){
    const {ovr}=e.score(ref,Array(21).fill(row.rating));
    assert(Math.abs(Math.min(99,ovr)-row.detailed)<1e-4);
  }
  let previous, gains;
  const measured=data("cap_breakers/gains_by_rating.json");
  for(const row of measured) {
    const key=row.scenario+"/"+row.attribute+"/"+row.rating;
    if(key!==previous) {
      const base=row.scenario==="isolated" ? Array(21).fill(25) : ref.caps.slice();
      base[row.attribute]=row.rating;
      gains=e.breakers(ref,base).rows[row.attribute].gains;
      previous=key;
    }
    assert.equal(gains[row.application],row.gain,key);
  }
  for(const row of data("badges/token_contributions.json")) {
    const table=BuildTokenThresholds[row.height_inches];
    if(!table) continue;
    const count=table[row.attribute].filter(value=>value<=row.rating).length;
    assert.equal(count,row.tokens.reduce((a,b)=>a+b,0));
  }
  console.log("Verified 21 measured caps, 256 mixed and 75 uniform OVR fixtures,",measured.length,"cap-breaker gains, and available token tables.");
}
console.log("Verified C screenshot, SG reference, locks, type transitions, all 21 floors and",checked,"boundary type/body combinations.");
