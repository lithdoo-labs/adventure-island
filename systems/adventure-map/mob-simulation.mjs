import { mobSpeed, resolveMobMedium } from "./map-simulation-plan.mjs";

const indexes = new WeakMap();
function index(plan) {
  let value = indexes.get(plan);
  if (!value) { value = { placements: new Map(plan.placements.map((p) => [p.placementId, p])),
    templates: new Map(plan.templates.map((t) => [t.templateId, t])), routes: new Map(plan.routes.map((r) => [r.routeId, r])) }; indexes.set(plan, value); }
  return value;
}
function random(motion) {
  let x = motion.rngState; x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
  motion.rngState = x >>> 0; return motion.rngState / 0x100000000;
}
function capped(x, y, limit) {
  const length = Math.hypot(x, y), scale = length > limit ? limit / length : 1;
  return [x * scale, y * scale];
}

/** One authoritative 20ms step; inactive snapshots are never passed here. */
export function stepMobSimulation(runtime, deltaMs = 20) {
  if (deltaMs !== 20) throw new TypeError("Mob simulation requires a 20ms business tick");
  const plan = runtime.plan, idx = index(plan), dt = deltaMs / 1000;
  const config = plan.motionConfig[resolveMobMedium(plan.mapEnvironment)];
  for (const mob of runtime.mobs) {
    const m = mob.motion, template = idx.templates.get(mob.templateId), speed = mobSpeed(plan, template);
    if (m.kind === "ground") {
      const length = idx.routes.get(m.routeId).lengthPx;
      // Unfold into a triangle wave: multiple endpoint crossings consume all distance.
      const phase = ((m.direction === 1 ? m.distancePx : 2 * length - m.distancePx) + speed * dt) % (2 * length);
      m.distancePx = phase <= length ? phase : 2 * length - phase;
      m.direction = phase < length ? 1 : -1;
      mob.action = speed === 0 ? "stand" : "move";
    } else if (m.kind === "free") {
      const bounds = idx.placements.get(mob.placementId).roamingBounds;
      if (m.goalRemainingMs <= 0 || Math.hypot(m.goalX - m.worldX, m.goalY - m.worldY) <= config.arrivalRadiusPx) {
        m.goalX = bounds.left + random(m) * (bounds.right - bounds.left);
        m.goalY = bounds.top + random(m) * (bounds.bottom - bounds.top);
        m.goalRemainingMs = config.goalLeaseMs;
      }
      const dx = m.goalX - m.worldX, dy = m.goalY - m.worldY, distance = Math.hypot(dx, dy);
      const desired = Math.min(speed, distance / config.responseTimeSec);
      const [ax, ay] = capped(((distance ? dx / distance * desired : 0) - m.velocityX) / config.responseTimeSec - config.linearDragPerSec * m.velocityX,
        ((distance ? dy / distance * desired : 0) - m.velocityY) / config.responseTimeSec - config.linearDragPerSec * m.velocityY, config.maxAccelerationPxPerSec2);
      [m.velocityX, m.velocityY] = capped(m.velocityX + ax * dt, m.velocityY + ay * dt, speed);
      m.worldX += m.velocityX * dt; m.worldY += m.velocityY * dt;
      // Clamp only attempted motion, never authored spawn; stop outward velocity.
      if (m.worldX <= bounds.left) { m.worldX = bounds.left; m.velocityX = Math.max(0, m.velocityX); }
      if (m.worldX >= bounds.right) { m.worldX = bounds.right; m.velocityX = Math.min(0, m.velocityX); }
      if (m.worldY <= bounds.top) { m.worldY = bounds.top; m.velocityY = Math.max(0, m.velocityY); }
      if (m.worldY >= bounds.bottom) { m.worldY = bounds.bottom; m.velocityY = Math.min(0, m.velocityY); }
      if (Math.abs(m.velocityX) > config.facingEpsilonPxPerSec) m.facing = m.velocityX < 0 ? "left" : "right";
      m.goalRemainingMs = Math.max(0, m.goalRemainingMs - deltaMs);
    }
    const action = template.actions[mob.action];
    mob.actionElapsedMs = action.playback.mode === "freeze-first" ? 0
      : (mob.actionElapsedMs + deltaMs) % action.frames.reduce((sum, f) => sum + f.durationMs, 0);
  }
  runtime.simulationTimeMs += deltaMs;
}
