/** Bounds from the adopted nodes and actual scaled body/reuse clips. No gameplay execution. */
import {ATTACK_PRESENTATIONS,attackClipAtSpeed,PRESENTATION_ATTACK_SPEED} from '../../systems/adventure-map/presentation/combat/skill-presentation.mjs';
import {validatePlayerAttackContentPlan} from '../../systems/adventure-map/combat/player/player-attack-content-plan.mjs';

export function auditAttackFeedbackSlots(skillPlan,input) {
  const attack=validatePlayerAttackContentPlan(input),tick=t=>Math.ceil(t/20)*20;
  const rows=Object.entries(attack.policy.skills).map(([skillId,p])=>{
    const spec=ATTACK_PRESENTATIONS[skillId],clip=attackClipAtSpeed(skillPlan.morph.actions[spec.action],PRESENTATION_ATTACK_SPEED);
    const bodyMs=clip.frames.reduce((n,f)=>n+f.durationMs,0),nodes=p.nodeTimesMs.map(tick);
    const numbersPeak=Math.max(...nodes.map(t=>nodes.filter(n=>n<=t&&n+1000>t).length))*p.maxTargets;
    return {skillId,bodyMs,reuseMs:bodyMs+spec.extraReuseMs,nodes,maxTargets:p.maxTargets,numbersPeak,
      numberEndMs:nodes.at(-1)+1000,hitEndMs:nodes.at(-1)+attack.skills[skillId].effects.hit.durationMs,
      markerEndMs:nodes.at(-1)+700};
  });
  const pairs=[];let hitPeak=0;
  for(const a of rows)for(const b of rows) {
    const nextStartMs=tick(a.skillId===b.skillId?a.reuseMs:a.bodyMs),nextHitMs=nextStartMs+b.nodes[0];
    if(a.numberEndMs>nextHitMs||a.markerEndMs>nextHitMs)throw new Error('feedback overlap bound changed; re-derive capacities');
    const hits=(a.hitEndMs>nextHitMs?a.maxTargets:0)+b.maxTargets;hitPeak=Math.max(hitPeak,hits);
    pairs.push({from:a.skillId,to:b.skillId,nextStartMs,nextHitMs,hitPeak:hits});
  }
  // No tail can reach beyond one subsequent body: otherwise pairs alone would be insufficient.
  if(rows.some(a=>a.hitEndMs>tick(a.bodyMs)+Math.min(...rows.map(b=>tick(b.bodyMs)))+Math.min(...rows.map(b=>b.nodes[0]))))
    throw new Error('third-cast overlap needs a new bound');
  const peaks={numbers:Math.max(...rows.map(r=>r.numbersPeak)),hits:hitPeak,markers:Math.max(...rows.map(r=>r.maxTargets))};
  if(Object.values(peaks).some(n=>n>8))throw new Error('attack feedback capacity exceeded');
  return {capacity:{numbers:8,hits:8,markers:8},peaks,rows,pairs,
    assumptions:['Single body busy; per-skill reuse; 20ms rounding; MISS/death/clear only reduce counts.',
      'Pairs assume distinct live targets and latest first positive X node; absence of a third overlapping cast is checked.']};
}
