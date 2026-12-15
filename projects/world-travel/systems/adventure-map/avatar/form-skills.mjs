/** Product-level bindings. An action can only be used by its owning body. */
export const FORM_ATTACKS = Object.freeze({
  '5001002': {form:'normal', action:'somersault', nodes:[360], extraReuseMs:160},
  '5001001': {form:'normal', action:'straight', nodes:[240], extraReuseMs:0},
  '5111006': {form:'transform', action:'shockwave', nodes:[630], extraReuseMs:0},
  // Product timings at authored strike poses, after the 270 ms wind-up.
  '5121007': {form:'transform', action:'fist', nodes:[450,720,990,1260,1620,2070], extraReuseMs:0},
  '5121005': {form:'super', action:'snatch', nodes:[270], extraReuseMs:500},
  '5121004': {form:'super', action:'demolition', nodes:[540,720,900,1080,1260,1440,1620,1800], extraReuseMs:900},
});
export const FORM_BUTTONS = ['east','north','leftTrigger','rightTrigger'];
export const FORM_NAMESPACE = 'struct.AdventurePlayerSkillPlan';
export const FORM_KEY = 'travel.v1';

export function validateFormConfig(config) {
  const {forms,levels} = config;
  const same = (a,b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
  const check = ok => { if (!ok) throw new TypeError('Invalid Travel skill bindings'); };
  check(config.formatVersion === 1 && same(Object.keys(forms), ['normal','transform','super']));
  check(same(Object.keys(levels), [...Object.keys(FORM_ATTACKS),'5111005','5121003']));
  for (const [id,level] of Object.entries(levels)) {
    const max = id.startsWith('500') || id === '5111005' || id === '5121003' ? 20 : 30;
    check(Number.isInteger(level) && level > 0 && level <= max);
  }
  check(levels['5111005'] === 20);
  for (const [name,form] of Object.entries(forms)) {
    check(same(Object.keys(form.bindings), FORM_BUTTONS));
    const attacks = Object.keys(FORM_ATTACKS).filter(id => FORM_ATTACKS[id].form === name);
    if (name === 'normal') {
      check(same(Object.keys(form),['bindings']));
      check(same(Object.values(form.bindings), [...attacks,'5111005','5121003']));
    } else {
      check(same(Object.keys(form),['bindings','enterSkill','morphId']));
      check(form.enterSkill === (name === 'transform' ? '5111005' : '5121003'));
      check(form.morphId === (name === 'transform' ? '1100' : '1101'));
      check(same(Object.values(form.bindings), [...attacks,'cancel',null]));
      check(FORM_BUTTONS.every(key => (forms.normal.bindings[key] === form.enterSkill) === (form.bindings[key] === 'cancel')));
    }
  }
  return config;
}

export function activeForm(plan, body) {
  if (!plan?.forms) return plan?.morph;
  return body.kind === 'avatar' ? plan.forms.normal :
    Object.values(plan.forms).find(form => form.morphId === body.morphId);
}

// Reserve room for the first hit before starting an action. Previous damage
// numbers live for one second, including when the player changes forms.
export function canUseFormCommand(command, {ready,travelPending,combat,attack}) {
  if (!ready || travelPending || !command || command.kind === 'blocked') return false;
  if (command.kind === 'cancel') return true;
  if (combat?.stun || combat?.seal) return false;
  if (command.kind !== 'attack') return true;
  if (attack?.state.error || attack?.dispelledCast) return false;
  if (!attack?.feedback) return true;
  const {contentPlan,numbers} = attack.feedback;
  const skill = contentPlan.policy.skills[command.skillId];
  const remaining = numbers.filter(n => n.ageMs + skill.nodeTimesMs[0] < 1000);
  return remaining.length + skill.maxTargets <= 8;
}

export function resolveSkillCommand(plan, body, button) {
  if (!FORM_BUTTONS.includes(button)) return null;
  const form = activeForm(plan,body);
  const id = form?.bindings[button];
  if (!id) return {kind:'blocked'};
  if (id === 'cancel') return body.kind === 'morph' ? {kind:'cancel',skillId:form.enterSkill} : {kind:'blocked'};
  const target = Object.values(plan.forms).find(f => f.enterSkill === id);
  if (target) return body.kind === 'avatar' ? {kind:'enter',skillId:id,target} : {kind:'blocked'};
  return FORM_ATTACKS[id] && plan.forms[FORM_ATTACKS[id].form] === form ? {kind:'attack',skillId:id} : {kind:'blocked'};
}
