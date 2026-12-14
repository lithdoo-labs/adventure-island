// The map owner supplies immutable receiver snapshots and a pure damage evaluator.
// Selection and requests must not publish damage before the scene update commits.
function overlaps(rect, target) {
  const a = target.body, b = target.previousBody ?? a;
  return rect.left < Math.max(a.right, b.right) && rect.right > Math.min(a.left, b.left) &&
    rect.top < Math.max(a.bottom, b.bottom) && rect.bottom > Math.min(a.top, b.top);
}

export function resolveTargets(request, receivers, evaluate) {
  const seen = new Set();
  const selected = [];
  for (const target of receivers) {
    if (!target.active || !target.alive || target.invincible || target.fault || seen.has(target.key)) continue;
    if (target.allowedSkills?.length && !target.allowedSkills.includes(request.id)) continue;
    if (!overlaps(request.rect, target)) continue;
    seen.add(target.key);
    selected.push({target, distance: Math.abs(target.worldX - request.originX)});
  }
  selected.sort((a, b) => a.distance - b.distance);
  return selected.slice(0, request.maxTargets).map(({target, distance}) => {
    const damage = Array.from({length: request.lines}, (_, line) => evaluate(request, target, line));
    if (!damage.every(value => Number.isSafeInteger(value) && value >= 0)) throw new TypeError('Invalid damage line');
    const hit = damage.some(value => value > 0);
    const canPush = request.id === '1321003' && hit && !target.boss && !target.stationary;
    const pushX = canPush ? (request.facing === 'left' ? -1 : 1) * Math.max(0, request.range - distance) : 0;
    return {key: target.key, damage, hit, pushX};
  });
}
