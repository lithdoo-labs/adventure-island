/** Only bundled into an explicitly modified test executable. Never a production import. */
import { contactPairIntersection, shrinkMobContactRect, sweptContactRect } from '../systems/adventure-map/combat/contact/contact-geometry.mjs';

const copy = value => structuredClone(value);
const cast = p => p.activeCast && ({serial:p.activeCast.serial,skillId:p.activeCast.skillId,
  elapsedMs:p.activeCast.elapsedMs,durationMs:p.activeCast.body.durationMs,facing:p.activeCast.facing});
const presentation = p => ({cast:cast(p),elapsedMs:p.elapsedMs,morphRemainingMs:p.morphRemainingMs,
  reuse:copy(p.reuseDeadlineBySkill),effects:p.effects.map(e=>({key:e.key,elapsedMs:e.elapsedMs}))});
export function createWorkerContactFixture(settings) {
  const config=Object.freeze({...settings,resultWords:Object.freeze([...settings.resultWords])});
  const fixture = {
    version:2, config, ticks:[], command:null, limit:2048, overflow:false,
    arm(action, {emptyFirst=false,sourcePlacementId=null,actionFilter=null}={}) {
      if (!['demolition','snatch','stand'].includes(action)) throw Error('unsupported fixture action');
      if (this.command && !this.command.completed) throw Error('previous fixture command not completed');
      if(sourcePlacementId!==null&&typeof sourcePlacementId!=='string')throw Error('invalid placement selector');
      if(actionFilter!==null&&typeof actionFilter!=='string')throw Error('invalid action filter');
      this.command={action,emptyFirst,sourcePlacementId,actionFilter,sawEmpty:false,completed:false,acceptedCount:0};
      return copy(this.command);
    },
    prepare({base,frame,candidates,movement,presentation:p,skillPlan,ready}) {
      const original = copy(candidates), command=this.command;
      const target = command && !command.completed && (!command.actionFilter||frame.action===command.actionFilter)
        && (config.candidateMode==='all'||(config.candidateMode==='morph'
        ? frame.bodyKind==='morph' : frame.action===command.action));
      // Isolate contact input only. Never write readiness, protection, cast, outcome or movement.
      candidates.splice(0);
      let referenceIntersection=null;
      if (target && (!command.emptyFirst || command.sawEmpty || frame.mainRect===null)) {
        const sourceCandidate=original.find(c=>c.frame.eligible && c.frame.mainRect
          && (!command.sourcePlacementId||c.sourcePlacementId===command.sourcePlacementId));
        if (!sourceCandidate) throw Error('fixture requires a real eligible main-box mob');
        const candidate=copy(sourceCandidate);
        const reference=frame.mainRect ? frame : {...frame,mainRect:skillPlan.contact.morph[frame.action].find(f=>f.mainRect)?.mainRect};
        if (!reference.mainRect) throw Error('fixture requires a real nonempty reference frame');
        const position={worldX:movement.worldX,worldY:movement.worldY};
        const playerMotion={previous:position,current:position,discontinuous:true};
        const pr=sweptContactRect(reference.mainRect,reference.facing,playerMotion);
        const zero={worldX:0,worldY:0};
        const mr=shrinkMobContactRect(sweptContactRect(candidate.frame.mainRect,candidate.frame.facing,{previous:zero,current:zero,discontinuous:true}));
        const centered={worldX:(pr.left+pr.right-mr.left-mr.right)/2,worldY:(pr.top+pr.bottom-mr.top-mr.bottom)/2};
        candidate.motion={previous:centered,current:centered,discontinuous:true};
        referenceIntersection=contactPairIntersection(reference,playerMotion,candidate.frame,candidate.motion);
        if (!referenceIntersection) throw Error('fixture nonempty geometric control failed');
        candidates.push(candidate);
        if (frame.mainRect===null && ready && base.protectionRemainingMs===0) command.sawEmpty=true;
      }
      return {tick:base.nextTick,ready,frame:copy(frame),before:{protectionMs:base.protectionRemainingMs,
        randomCursor:base.resultRandom.cursor,eventSequence:base.eventSequence,movement:copy(movement),presentation:presentation(p)},
        command:copy(command),originalCandidates:original,candidates:copy(candidates),referenceIntersection};
    },
    record(probe,{result,nextMovement,presentation:p}) {
      probe.reason=result.reason; probe.outcome=copy(result.outcome);
      probe.afterContact={protectionMs:result.state.protectionRemainingMs,randomCursor:result.state.resultRandom.cursor,
        eventSequence:result.state.eventSequence,movement:copy(nextMovement),presentation:presentation(p)};
      if (result.outcome && this.command) {
        this.command.acceptedCount++;
        this.command.completed=this.command.acceptedCount>=config.maxAcceptedEvents;
      }
      if(this.ticks.length>=this.limit){this.overflow=true;throw Error('fixture trace limit exceeded');}
      this.ticks.push(probe);
    },
    afterTick(p,movement) {
      const latest=this.ticks.at(-1);
      if(latest) latest.afterTick={presentation:presentation(p),movement:copy(movement)};
    },
  };
  globalThis.__m83ContactFixture=fixture;
  return fixture;
}
