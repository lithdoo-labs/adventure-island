import { avatarBodyContext } from './avatar-execution-writes.mjs';
import { admitSkill, applyAdmission, SKILL_BY_BUTTON } from '../presentation/combat/skill-presentation.mjs';
import { admitPlayerAttack, cancelPlayerAttackRuntime } from '../combat/player/player-attack-runtime.mjs';

/** Product writes retain the original owners and each original commit boundary. */
export function avatarSkillWrites(host) {
  return {
    applyAdmission(admission) {
      applyAdmission(host.presentation, admission, host.skillPlan, avatarBodyContext(host.fieldState));
    },
    admitAttack() {
      const {attackOwner,combat,presentation,sceneGate,fieldState}=host;
      if (!attackOwner) return;
      const admission={ready:sceneGate.ready,crossMapPreparing:fieldState.portalTravel?.phase==='preparing'};
      host.attackOwner=combat ? combat.admit(presentation.activeCast,admission)
        : admitPlayerAttack(attackOwner,presentation.activeCast,admission);
    },
    bodyChanged() {
      host.contactRuntime.bodyChanged();
      if (host.combat) host.attackOwner=host.combat.attack;
      else if (host.attackOwner) host.attackOwner=cancelPlayerAttackRuntime(host.attackOwner);
    },
    publish() { host.publishPresentation(); },
  };
}

/** True consumes this control event; false preserves the original portal fallthrough. */
export function createAvatarSkillAdmission(host) {
  return event => {
    if (event?.action !== 'down' || event.repeat === true || !SKILL_BY_BUTTON[event.button]) return false;
    // Settle elapsed ticks before reading readiness, controls, body or admission.
    host.onWallClock();
    if (host.closed || host.fatalCode !== null || host.transition?.playable === false) return true;
    const {presentation,fieldState,skillPlan,activePlan}=host;
    const attacking=SKILL_BY_BUTTON[event.button] !== '5121003';
    if ((host.combat?.stun || host.combat?.seal) && (attacking || presentation.activeBody.kind !== 'morph')) return true;
    if (attacking && (!host.sceneGate.ready || fieldState.portalTravel?.phase === 'preparing' || host.attackOwner?.state.error || host.attackOwner?.dispelledCast)) return true;
    const admission=admitSkill(presentation, {
      button:event.button,repeat:false,...avatarBodyContext(fieldState),plan:skillPlan,
      fieldLimit:activePlan.mapEnvironment?.fieldLimit ?? 0,
    });
    if (!admission.accepted) return false;
    host.withWrites(writes => {
      const previousBodyKey=presentation.activeBody.key;
      writes.write('applyAdmission',admission);
      if (attacking && host.attackOwner) writes.write('admitAttack');
      if (previousBodyKey !== presentation.activeBody.key) writes.write('bodyChanged');
      writes.write('publish');
    });
    if (attacking || presentation.activeBody.kind === 'morph')
      host.skillAccepted?.(admission.skillId, attacking ? presentation.activeCast.serial : presentation.bodySerial);
    return true;
  };
}
