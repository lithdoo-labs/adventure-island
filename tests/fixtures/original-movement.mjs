// Frozen original movement implementation captured before LRSS extraction. See original-movement.manifest.json.

// .work/lrss-repair-20261212/baseline/game/systems/adventure-map/map-environment.mjs
function mapEnvironmentIsSwim(mapEnvironment) {
  return mapEnvironment?.swim === 1;
}

// .work/lrss-repair-20261212/baseline/game/systems/adventure-map/foothold-collision-plan.mjs
function footholdYAtX(segment, x) {
  const minX = Math.min(segment.x1, segment.x2);
  const maxX = Math.max(segment.x1, segment.x2);
  if (x < minX || x > maxX) return null;
  const dx = segment.x2 - segment.x1;
  if (Math.abs(dx) < 1e-9) return null;
  const t = (x - segment.x1) / dx;
  return segment.y1 + t * (segment.y2 - segment.y1);
}

// .work/lrss-repair-20261212/baseline/game/systems/adventure-map/movement-dynamics.mjs
var MASS = 100;
var SLOPE_GENTLE = 0.9;
var DROP_K = -0.35355339;
var HELD_BUOYANT_JUMP_MS = 300;
var PHYSICS = Object.freeze({
  walkForce: 14e4,
  walkDrag: 8e4,
  floatDrag2: 1e4,
  floatCoefficient: 0.01,
  slipForce: 6e4,
  slipSpeed: 120
});
function coeff(config, key) {
  const value = config?.[key];
  return Number.isFinite(value) ? value : PHYSICS[key];
}
function approach(value, target, amount) {
  if (value > target) return Math.max(target, value - amount);
  return Math.min(target, value + amount);
}
function approachRange(value, lo, hi, amount) {
  if (value > hi) return Math.max(hi, value - amount);
  if (value < lo) return Math.min(lo, value + amount);
  return value;
}
function accelerate(value, drive, limit, seconds) {
  if (limit < 0) return value;
  const step = drive / MASS * seconds;
  if (drive > 0 && value < limit) return Math.min(limit, value + step);
  if (drive <= 0 && value > -limit) return Math.max(-limit, value + step);
  return value;
}
function stepAlongSpeed(speed, key, ty, config, dt, swim, friction = 1, conveyor = 0, activeScale = 1) {
  if (key * conveyor < 0 && Math.abs(conveyor) < 1) return speed;
  const walkForce = coeff(config, "walkForce");
  const walkDrag = coeff(config, "walkDrag");
  const swimScale = swim ? config.swimSpeedDec : 1;
  const slopeSign = ty < 0 ? 1 : -1;
  const square = ty * ty;
  const slopeFactor = ty < 0 ? 1 - square : 1 + square;
  const inputScale = key === 0 ? 1 : activeScale;
  const drive = inputScale * slopeFactor * conveyorDrive(conveyor, key, swimScale) * walkForce;
  const endpoint = inputScale * config.walkSpeed * swimScale * conveyorScale(conveyor, key);
  const delta = walkDrag * frictionDragScale(friction, config) / MASS * dt;
  let along = speed;
  if (Math.abs(ty) <= 1e-9) {
    if (endpoint >= 0) along = approachRange(along, -endpoint, endpoint, delta);
    if (key === 0 && conveyor === 0) return approach(along, 0, delta);
    return accelerate(along, drive, endpoint, dt);
  }
  if (Math.abs(ty) <= SLOPE_GENTLE) {
    const band2 = slopeSign * along > 0 ? Math.max((1 + square) * endpoint, 0) : Math.max(endpoint, 0);
    along = approachRange(along, -band2, band2, delta);
    if (key === 0 && conveyor === 0) return approach(along, 0, delta);
    const limit2 = slopeSign * drive > 0 ? Math.max(endpoint, 0) : Math.max((1 + square) * endpoint, 0);
    return accelerate(along, drive, limit2, dt);
  }
  const band = slopeSign * along > 0 ? Math.max((1 + square) * endpoint, 0) : Math.max(endpoint, 0);
  along = approachRange(along, -band, band, delta);
  if (slopeSign * along > 0) along = approach(along, 0, delta);
  const slipForce = coeff(config, "slipForce");
  const slipSpeed = coeff(config, "slipSpeed");
  let slipDrive;
  let limit;
  if (key * slopeSign > 0) {
    slipDrive = -slopeSign * Math.abs(ty) * slipForce * 0.5;
    limit = Math.abs(ty) * slipSpeed * 0.5;
  } else if (key === 0 && conveyor === 0) {
    slipDrive = -slopeSign * Math.abs(ty) * slipForce;
    limit = Math.abs(ty) * slipSpeed;
  } else {
    slipDrive = -slopeSign * Math.abs(ty) * slipForce + drive;
    limit = Math.abs(ty) * slipSpeed + Math.max((1 + square) * endpoint, 0);
  }
  return accelerate(along, slipDrive, limit, dt);
}
function frictionDragScale(footholdFriction, config) {
  const mapFs = Number.isFinite(config?.fs) ? config.fs : 1;
  const minFriction = Number.isFinite(config?.minFriction) ? config.minFriction : 0.05;
  const maxFriction = Number.isFinite(config?.maxFriction) ? config.maxFriction : 2;
  const friction = Math.max(minFriction, Math.min(maxFriction, mapFs * footholdFriction));
  return friction * (friction < 1 ? 0.5 : 1);
}
function conveyorScale(conveyor, direction) {
  if (conveyor === 0) return 1;
  const magnitude = Math.abs(Math.trunc(conveyor));
  if (direction === 0) return magnitude;
  return direction * conveyor > 0 ? magnitude * 2 : 0.2 / magnitude;
}
function conveyorDrive(conveyor, direction, swimScale) {
  if (direction === 0) return conveyor;
  return direction * swimScale * conveyorScale(conveyor, direction);
}
function footholdTangent(segment) {
  const dx = segment.x2 - segment.x1;
  const dy = segment.y2 - segment.y1;
  const len = Math.hypot(dx, dy);
  return {
    len,
    tx: dx / len,
    ty: dy / len,
    x1: segment.x1,
    y1: segment.y1
  };
}
function integrateFoothold(worldX, worldY, velocityX, velocityY, segment, key, config, dt, swim, activeScale = 1) {
  const tangent = footholdTangent(segment);
  const slot0 = (worldX - tangent.x1) * tangent.tx + (worldY - tangent.y1) * tangent.ty;
  const along0 = velocityX * tangent.tx + velocityY * tangent.ty;
  const along1 = stepAlongSpeed(
    along0,
    key,
    tangent.ty,
    config,
    dt,
    swim,
    segment.friction ?? 1,
    segment.conveyor ?? 0,
    activeScale
  );
  const slot1 = slot0 + (along0 + along1) * dt * 0.5;
  const placed = projectAlong(segment, slot1, along1);
  return {
    ...placed,
    on: slot1 >= 0 && slot1 <= tangent.len,
    slot0,
    slot1,
    along0,
    along1
  };
}
var MAX_FOOTHOLD_TRANSITIONS = 32;
function settleGroundTravel(moved, segment, segments, dt, bounds = null) {
  const byId = /* @__PURE__ */ new Map();
  for (const item of segments) byId.set(item.id, item);
  let slot1 = moved.slot1;
  let along1 = moved.along1;
  const clippedSlot = clipSlotToBounds(segment, slot1, bounds);
  if (clippedSlot !== null) {
    slot1 = clippedSlot;
    along1 = 0;
  }
  const reentered = reenterEndpoint(segment, moved.slot0, slot1, along1, byId);
  if (reentered) return reentered;
  let current = segment;
  let slot0 = moved.slot0;
  let along0 = moved.along0;
  let remainingMs = Math.round(dt * 1e3);
  for (let count = 0; count < MAX_FOOTHOLD_TRANSITIONS; count += 1) {
    const tangent2 = footholdTangent(current);
    if (Math.abs(along0) < 1e-6 && Math.abs(along1) < 1e-6) {
      return projectAlong(current, clampSlot(slot1, tangent2.len), 0);
    }
    const before = slot1 < 0;
    if (!before && slot1 <= tangent2.len) return projectAlong(current, slot1, along1);
    const endpoint = before ? 0 : tangent2.len;
    const span = slot1 - slot0;
    const fraction = span === 0 ? 1 : (endpoint - slot0) / span;
    const consumed = Math.min(1, Math.max(0, fraction));
    remainingMs -= Math.trunc(remainingMs * consumed);
    const along = along0 + (along1 - along0) * consumed;
    const neighbor = linkedSegment(byId, before ? current.prev : current.next);
    const neighborTangent = neighbor ? footholdTangent(neighbor) : null;
    if (neighborTangent && neighborTangent.tx > 0) {
      const speed = before && along > 0 || !before && along < 0 ? 0 : along;
      current = neighbor;
      slot0 = before ? neighborTangent.len : 0;
      along0 = speed;
      along1 = speed;
      slot1 = slot0 + speed * remainingMs * 1e-3;
      continue;
    }
    if (blocksEdge(neighborTangent, before)) return projectAlong(current, endpoint, 0);
    const released = projectAlong(current, endpoint, along);
    const seconds = remainingMs * 1e-3;
    return {
      on: false,
      segment: current,
      entryX: released.worldX,
      entryY: released.worldY,
      worldX: released.worldX + released.velocityX * seconds,
      worldY: released.worldY + released.velocityY * seconds,
      velocityX: released.velocityX,
      velocityY: released.velocityY,
      remainingMs
    };
  }
  const tangent = footholdTangent(current);
  return projectAlong(current, clampSlot(slot1, tangent.len), along1);
}
function projectAlong(segment, slot, along) {
  const tangent = footholdTangent(segment);
  return {
    on: true,
    segment,
    worldX: tangent.x1 + slot * tangent.tx,
    worldY: tangent.y1 + slot * tangent.ty,
    velocityX: along * tangent.tx,
    velocityY: along * tangent.ty
  };
}
function clampSlot(slot, length) {
  return Math.min(length, Math.max(0, slot));
}
function linkedSegment(byId, id) {
  if (!Number.isSafeInteger(id) || id === 0) return null;
  return byId.get(id) ?? null;
}
function blocksEdge(tangent, before) {
  if (!tangent) return false;
  return before ? tangent.ty >= 0 : tangent.ty <= 0;
}
function reenterEndpoint(segment, slot0, slot1, along, byId) {
  const tangent = footholdTangent(segment);
  let alternate = null;
  let atEnd = false;
  if (slot0 <= 0 && slot1 > 0) {
    alternate = linkedSegment(byId, linkedSegment(byId, segment.prev)?.next);
    atEnd = false;
  } else if (slot0 >= tangent.len && slot1 < tangent.len) {
    alternate = linkedSegment(byId, linkedSegment(byId, segment.next)?.prev);
    atEnd = true;
  } else {
    return null;
  }
  if (!alternate || alternate.id === segment.id) return null;
  const altTangent = footholdTangent(alternate);
  if (altTangent.tx > 0) return projectAlong(alternate, atEnd ? altTangent.len : 0, along);
  return projectAlong(segment, atEnd ? tangent.len : 0, 0);
}
function jumpHorizontal(velocityX, direction, cap) {
  let vx = velocityX;
  if (direction * vx < cap * 0.8) vx += direction * cap * 0.8;
  if (direction * vx > cap) vx = direction * cap;
  return vx;
}
function dropVerticalSpeed(jumpSpeed) {
  return DROP_K * jumpSpeed;
}
function stepAirVelocity(velocityX, velocityY, direction, config, dt, activeScale = 1) {
  const drag = coeff(config, "floatDrag2");
  const fall = config.fallSpeed;
  let vy = velocityY;
  if (vy > fall) vy = approach(vy, fall, drag / MASS * dt);
  vy = accelerate(vy, config.gravityAcc * MASS, fall, dt);
  let vx = velocityX;
  if (direction !== 0) {
    const limit = config.walkSpeed / coeff(config, "walkForce") * drag * activeScale;
    vx = accelerate(vx, direction * drag * 2 * activeScale, limit, dt);
  } else {
    const coefficient = vy < fall ? coeff(config, "floatCoefficient") : 1;
    vx = approach(vx, 0, drag * coefficient / MASS * dt);
  }
  return { velocityX: vx, velocityY: vy };
}
function clipSlotToBounds(segment, slot, bounds) {
  if (!bounds) return null;
  const tangent = footholdTangent(segment);
  if (Math.abs(tangent.tx) < 1e-6) return null;
  const x = tangent.x1 + tangent.tx * slot;
  const clipped = Math.max(bounds.left, Math.min(bounds.right, x));
  if (clipped === x) return null;
  return (clipped - tangent.x1) / tangent.tx;
}
function sweepAirMotion(move) {
  const clipped = clipAirEnd(move, move.bounds ?? null);
  let x = clipped.x1;
  let y = clipped.y1;
  let vx = clipped.vx;
  let vy = clipped.vy;
  let remainingMs = clipped.remainingMs;
  const byId = /* @__PURE__ */ new Map();
  for (const segment of move.segments) byId.set(segment.id, segment);
  const passes = move.secondary ? [1] : [0, 1];
  for (const pass of passes) {
    const found = earliestContact(move.x0, move.y0, x, y, move, byId);
    if (!found) return airborne(x, y, vx, vy, false);
    const hitVx = move.velocityX0 + (vx - move.velocityX0) * found.fraction;
    const hitVy = move.velocityY0 + (vy - move.velocityY0) * found.fraction;
    const chosen = chooseContact(found.first, found.last, hitVx, hitVy);
    if (move.ignoredFootholdId != null && chosen.segment.id === move.ignoredFootholdId) {
      return airborne(x, y, vx, vy, false);
    }
    const located = locateContact(move.x0, move.y0, x, y, found.fraction, chosen.segment);
    remainingMs -= Math.trunc(remainingMs * found.fraction);
    const tangent = footholdTangent(chosen.segment);
    if (tangent.tx > 0) {
      const keep = move.horizontalInput * chosen.speed >= 0 ? chosen.speed * 0.5 : 0;
      const settled = continueGround(
        chosen.segment,
        located.position,
        keep,
        pass === 0 ? remainingMs : 0,
        move.segments,
        move.bounds ?? null
      );
      return {
        grounded: settled.on === true,
        landed: true,
        segment: settled.segment,
        worldX: settled.worldX,
        worldY: settled.worldY,
        velocityX: settled.velocityX,
        velocityY: settled.velocityY
      };
    }
    if (pass !== 0) {
      return airborne(
        located.x,
        located.y,
        chosen.speed * tangent.tx,
        chosen.speed * tangent.ty,
        false
      );
    }
    const slid = vx * tangent.tx + vy * tangent.ty;
    vx = slid * tangent.tx;
    vy = slid * tangent.ty;
    x = located.x + (chosen.speed * tangent.tx + vx) * remainingMs * 5e-4;
    y = located.y + (chosen.speed * tangent.ty + vy) * remainingMs * 5e-4;
    if (remainingMs <= 0) return airborne(x, y, vx, vy, false);
  }
  return airborne(x, y, vx, vy, false);
}
function airborne(worldX, worldY, velocityX, velocityY, landed) {
  return {
    grounded: false,
    landed,
    segment: null,
    worldX,
    worldY,
    velocityX,
    velocityY
  };
}
function continueGround(segment, position, speed, remainingMs, segments, bounds) {
  const seconds = Math.max(0, remainingMs) * 1e-3;
  return settleGroundTravel({
    slot0: position,
    slot1: position + speed * seconds,
    along0: speed,
    along1: speed
  }, segment, segments, seconds, bounds);
}
function clipAirEnd(move, bounds) {
  let x1 = move.x1;
  let y1 = move.y1;
  let vx = move.velocityX1;
  let vy = move.velocityY1;
  let remainingMs = move.remainingMs;
  if (!bounds) return { x1, y1, vx, vy, remainingMs };
  const x = Math.max(bounds.left, Math.min(bounds.right, x1));
  if (x !== x1) {
    remainingMs = clippedMilliseconds(move.x0, x1, x, remainingMs);
    x1 = x;
    vx = 0;
  }
  if (y1 < bounds.top) {
    remainingMs = Math.min(
      remainingMs,
      clippedMilliseconds(move.y0, y1, bounds.top, remainingMs)
    );
    y1 = bounds.top;
    vy = 0;
  }
  return { x1, y1, vx, vy, remainingMs };
}
function clippedMilliseconds(before, after, clipped, milliseconds) {
  if (before === after) return milliseconds;
  return Math.max(0, Math.min(
    milliseconds,
    Math.trunc((clipped - before) / (after - before) * milliseconds)
  ));
}
function earliestContact(x0, y0, x1, y1, move, byId) {
  let best = null;
  for (const segment of move.segments) {
    if (!airEligible(segment, move.contactPlatform, move.spacePlatform)) continue;
    const hit = crossingFraction(x0, y0, x1, y1, segment);
    if (!hit) continue;
    const pair = endpointPair(x0, y0, x1, y1, segment, hit, byId);
    if (!pair) continue;
    if (best === null || hit.fraction < best.fraction) {
      best = { ...pair, fraction: hit.fraction };
      continue;
    }
    if (hit.fraction > best.fraction) continue;
    if (sideOf(best.first, pair.first.x1, pair.first.y1) < 0) best.first = pair.first;
    if (sideOf(best.last, pair.last.x2, pair.last.y2) < 0) best.last = pair.last;
  }
  return best;
}
function airEligible(segment, contactPlatform, spacePlatform) {
  if (footholdTangent(segment).tx > 0) return true;
  return segment.platform === contactPlatform || segment.platform === spacePlatform;
}
function crossingFraction(x0, y0, x1, y1, segment) {
  const x = Math.trunc(x0);
  const y = Math.trunc(y0);
  const endX = Math.trunc(x1);
  const endY = Math.trunc(y1);
  const dx = segment.x2 - segment.x1;
  const dy = segment.y2 - segment.y1;
  const len = Math.hypot(dx, dy);
  if (len < 1e-9) return null;
  const startSide = (y - segment.y1) * dx - (x - segment.x1) * dy;
  const endSide = (endY - segment.y1) * dx - (endX - segment.x1) * dy;
  if (startSide > 0 || endSide < 0 || startSide === endSide) return null;
  const fraction = startSide / (startSide - endSide);
  const hitX = x + (endX - x) * fraction;
  const hitY = y + (endY - y) * fraction;
  const tx = dx / len;
  const ty = dy / len;
  const distance = (hitX - segment.x1) * tx + (hitY - segment.y1) * ty;
  if (distance < 0 || distance > len) return null;
  return { fraction };
}
function endpointPair(x0, y0, x1, y1, segment, hit, byId) {
  const dx = Math.trunc(x1) - Math.trunc(x0);
  const dy = Math.trunc(y1) - Math.trunc(y0);
  const firstSide = (segment.y1 - Math.trunc(y0)) * dx - (segment.x1 - Math.trunc(x0)) * dy;
  const lastSide = (segment.y2 - Math.trunc(y0)) * dx - (segment.x2 - Math.trunc(x0)) * dy;
  let first = segment;
  let last = segment;
  if (firstSide === 0) {
    last = linkedSegment(byId, segment.prev);
    if (!last || !endpointCrosses(last, first, x1, y1)) return null;
  } else if (lastSide === 0) {
    first = linkedSegment(byId, segment.next);
    if (!first || !endpointCrosses(last, first, x1, y1)) return null;
  }
  return { first, last, fraction: hit.fraction };
}
function sideOf(segment, x, y) {
  const dx = segment.x2 - segment.x1;
  const dy = segment.y2 - segment.y1;
  return dx * (y - segment.y1) - dy * (x - segment.x1);
}
function endpointCrosses(first, last, endX, endY) {
  const x = Math.trunc(endX);
  const y = Math.trunc(endY);
  const convex = sideOf(first, last.x2, last.y2) > 0;
  const firstSide = sideOf(first, x, y) > 0;
  const lastSide = sideOf(last, x, y) > 0;
  return convex ? firstSide && lastSide : firstSide || lastSide;
}
function chooseContact(first, last, vx, vy) {
  const firstTangent = footholdTangent(first);
  const lastTangent = footholdTangent(last);
  const firstSpeed = firstTangent.tx * vx + firstTangent.ty * vy;
  const lastSpeed = lastTangent.tx * vx + lastTangent.ty * vy;
  if (first === last || firstSpeed > 1e-3 && lastSpeed > 1e-3) {
    return { segment: first, speed: firstSpeed };
  }
  if (firstSpeed < -1e-3 && lastSpeed < -1e-3) {
    return { segment: last, speed: lastSpeed };
  }
  return { segment: firstTangent.tx > 0 ? first : last, speed: 0 };
}
function locateContact(x0, y0, x1, y1, fraction, segment) {
  const oldX = Math.trunc(x0);
  const oldY = Math.trunc(y0);
  const dx = Math.trunc(x1) - oldX;
  const dy = Math.trunc(y1) - oldY;
  const segDx = segment.x2 - segment.x1;
  const segDy = segment.y2 - segment.y1;
  let x = Math.trunc(oldX + dx * fraction);
  let y;
  if (Math.abs(segDx) < 1e-9) {
    y = oldY + dy * fraction;
    x = segment.x1;
  } else if (dx === 0) {
    y = segment.y1 + (x - segment.x1) * segDy / segDx;
  } else {
    y = oldY + (x - oldX) * dy / dx;
  }
  const tangent = footholdTangent(segment);
  let position = Math.abs(tangent.tx) > 0.5 ? (x - segment.x1) / tangent.tx : (y - segment.y1) / tangent.ty;
  if (!Number.isFinite(position)) position = 0;
  position = Math.max(0, Math.min(tangent.len, position));
  return {
    x: tangent.x1 + tangent.tx * position,
    y: tangent.y1 + tangent.ty * position,
    position
  };
}
function physicalBoundsFromFootholds(segments) {
  if (!Array.isArray(segments) || segments.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const row of segments) {
    const x1 = row?.x1;
    const x2 = row?.x2;
    const y1 = row?.y1;
    const y2 = row?.y2;
    if (![x1, x2, y1, y2].every(Number.isFinite)) return null;
    minX = Math.min(minX, x1, x2);
    maxX = Math.max(maxX, x1, x2);
    minY = Math.min(minY, y1, y2);
    maxY = Math.max(maxY, y1, y2);
  }
  const bounds = {
    left: minX + 30,
    right: maxX - 30,
    top: minY - 300,
    bottom: maxY + 10
  };
  if (bounds.left > bounds.right || bounds.top > bounds.bottom) return null;
  return bounds;
}

// .work/lrss-repair-20261212/baseline/game/systems/adventure-map/movement-sim.mjs
var BUSINESS_TICK_MS = 20;
var BUSINESS_TICK_S = BUSINESS_TICK_MS / 1e3;
var GROUND_EPSILON_PX = 4;
var UNCONTACTED_LAYER = 7;
function q(value) {
  return Math.round(value * 1e3) / 1e3;
}
function segmentHorizontalSpan(segment, x) {
  const y = footholdYAtX(segment, x);
  if (y === null) return null;
  return { y: q(y), minX: Math.min(segment.x1, segment.x2), maxX: Math.max(segment.x1, segment.x2) };
}
function pickSupportHit(hit, segment) {
  return {
    segment,
    surfaceY: hit.y,
    minX: hit.minX,
    maxX: hit.maxX,
    layer: segment.layer,
    platform: segment.platform,
    footholdId: segment.id
  };
}
function heldFootholdSupport(segments, contact, worldX) {
  if (!contact) return null;
  let segment = null;
  for (const item of segments) {
    if (item.id === contact.footholdId && item.layer === contact.layer && item.platform === contact.platform) {
      segment = item;
      break;
    }
  }
  if (!segment) return null;
  const hit = segmentHorizontalSpan(segment, worldX);
  if (!hit) return null;
  return pickSupportHit(hit, segment);
}
function findSpawnSupportSegment(x, feetY, segments) {
  let best = null;
  for (const segment of segments) {
    const hit = segmentHorizontalSpan(segment, x);
    if (!hit) continue;
    const surfaceY = hit.y;
    if (surfaceY > feetY + GROUND_EPSILON_PX) continue;
    if (best === null || surfaceY > best.surfaceY) best = pickSupportHit(hit, segment);
  }
  return best;
}
function findDropTarget(x, y, segments, currentId) {
  let nearest = null;
  for (const segment of segments) {
    const hit = segmentHorizontalSpan(segment, x);
    if (!hit || hit.y > y + 300) continue;
    if (nearest === null || hit.y > nearest.surfaceY) nearest = pickSupportHit(hit, segment);
  }
  let chosen = nearest;
  if (!chosen || chosen.footholdId === currentId) {
    chosen = null;
    for (const segment of segments) {
      const hit = segmentHorizontalSpan(segment, x);
      if (!hit || hit.y < y + 300 || hit.y >= y + 600) continue;
      if (chosen === null || hit.y < chosen.surfaceY) chosen = pickSupportHit(hit, segment);
    }
  }
  if (!chosen || chosen.footholdId === currentId) return null;
  if (chosen.surfaceY > y - 5 && chosen.surfaceY < y + 5) return null;
  return chosen;
}
function portalBlocksDrop(entries, x, y) {
  if (!Array.isArray(entries)) return false;
  for (const entry of entries) {
    if (entry?.type !== 12 && entry?.type !== 13) continue;
    if (Math.abs(entry.x - x) <= 20 && Math.abs(entry.y - y) <= 50) return true;
  }
  return false;
}
function contactOf(support) {
  return Object.freeze({
    layer: support.layer,
    platform: support.platform,
    footholdId: support.footholdId
  });
}
function createMovementState({
  worldX,
  worldY,
  facing = "right",
  segments,
  layer = UNCONTACTED_LAYER,
  platform = 0
} = {}) {
  if (!Number.isFinite(worldX) || !Number.isFinite(worldY)) {
    throw new TypeError("worldX and worldY are required");
  }
  const support = findSpawnSupportSegment(worldX, worldY, segments ?? []);
  const grounded = support !== null;
  const snapY = grounded ? support.surfaceY : worldY;
  return Object.freeze({
    medium: "land",
    worldX: q(worldX),
    worldY: q(snapY),
    velocityX: 0,
    velocityY: 0,
    facing,
    mode: grounded ? "stand" : "fall",
    grounded,
    contact: grounded ? Object.freeze({
      layer: support.layer,
      platform: support.platform,
      footholdId: support.footholdId
    }) : null,
    tickIndex: 0,
    simulationTimeMs: 0,
    layer: grounded ? support.layer : layer,
    platform: grounded ? support.platform : platform,
    locomotion: grounded ? "stand" : "jump",
    ropeContact: null,
    ignoredFootholdId: null,
    spacePlatform: spacePlatformOf(segments ?? []),
    fallTerminalTicks: 0,
    fallLanding: null,
    seat: null
  });
}
function spacePlatformOf(segments) {
  let space = null;
  for (const segment of segments) {
    if (space === null || segment.platform < space) space = segment.platform;
  }
  return space ?? 0;
}
function reachableSeat(seats, x, y) {
  if (!Array.isArray(seats)) return null;
  for (const seat of seats) {
    if (!Number.isFinite(seat?.x) || !Number.isFinite(seat?.y)) continue;
    if (seat.x >= x - 10 && seat.x < x + 10 && seat.y >= y - 30 && seat.y < y + 30) {
      const id = Number.isSafeInteger(seat.id) ? seat.id : Number.isSafeInteger(seat.index) ? seat.index : 0;
      return { id, x: seat.x, y: seat.y };
    }
  }
  return null;
}
function takeFallLanding(ticks, fallSpeed, facing) {
  const threshold = Math.trunc(6e5 / fallSpeed / BUSINESS_TICK_MS);
  if (ticks <= threshold || ticks <= 18) return { ticks, landing: null };
  return {
    ticks: 0,
    landing: {
      amount: Math.max(1, 36 - Math.trunc(336 / (ticks - 18))),
      facing
    }
  };
}
function horizontalDirection(intent) {
  if (intent.left && !intent.right) return -1;
  if (intent.right && !intent.left) return 1;
  return 0;
}
function nextFacing(current, intent) {
  if (intent.facing === "left" || intent.facing === "right") return intent.facing;
  return current;
}
function stepMovement(state, intent, footholdCollisionPlan, movementConfig, edges = {}) {
  const segments = footholdCollisionPlan.segments;
  const walkSpeed = movementConfig.walkSpeed;
  const gravityAcc = movementConfig.gravityAcc;
  const jumpSpeed = movementConfig.jumpSpeed;
  const fallSpeed = movementConfig.fallSpeed;
  for (const value of [walkSpeed, gravityAcc, jumpSpeed, fallSpeed]) {
    if (!Number.isFinite(value) || value <= 0) throw new TypeError("movementConfig is invalid");
  }
  const dt = BUSINESS_TICK_S;
  const bounds = physicalBoundsFromFootholds(segments);
  const spacePlatform = state.spacePlatform ?? spacePlatformOf(segments);
  let worldX = state.worldX;
  let worldY = state.worldY;
  let velocityX = state.velocityX;
  let velocityY = state.velocityY;
  let mode = state.mode;
  let grounded = state.grounded === true && state.contact !== null;
  let contact = grounded ? state.contact : null;
  let facing = nextFacing(state.facing, intent);
  let ignoredFootholdId = state.ignoredFootholdId ?? null;
  let seat = state.seat ?? null;
  let fallTerminalTicks = velocityY >= fallSpeed ? (state.fallTerminalTicks ?? 0) + 1 : 0;
  let fallLanding = null;
  const dir = horizontalDirection(intent);
  let ranFoothold = false;
  if (seat) {
    const leaving = intent.left || intent.right || intent.up || intent.down || intent.jump || edges.sitPressed === true;
    if (!leaving) {
      return finishMovement(state, {
        worldX: seat.x,
        worldY: seat.y,
        velocityX: 0,
        velocityY: 0,
        facing,
        mode: "sit",
        grounded: true,
        contact,
        locomotion: "sit",
        ignoredFootholdId: null,
        spacePlatform,
        fallTerminalTicks: 0,
        fallLanding: null,
        seat
      });
    }
    seat = null;
    grounded = false;
    contact = null;
    mode = "fall";
    velocityX = 0;
    velocityY = 0;
  } else if (edges.sitPressed === true && grounded && Math.abs(velocityX) < 1e-6 && Math.abs(velocityY) < 1e-6) {
    const found = reachableSeat(edges.seats, worldX, worldY);
    if (found) {
      return finishMovement(state, {
        worldX: found.x,
        worldY: found.y,
        velocityX: 0,
        velocityY: 0,
        facing,
        mode: "sit",
        grounded: true,
        contact,
        locomotion: "sit",
        ignoredFootholdId: null,
        spacePlatform,
        fallTerminalTicks: 0,
        fallLanding: null,
        seat: found
      });
    }
  }
  if (grounded) {
    const support = heldFootholdSupport(segments, contact, worldX);
    if (support === null) {
      grounded = false;
      contact = null;
      mode = "fall";
      velocityY = Math.max(velocityY, 0);
    } else {
      worldY = support.surfaceY;
      contact = contactOf(support);
      const wantsDrop = edges.dropPressed === true;
      const wantsJump = (edges.jumpPressed === true || edges.jumpHeld === true) && !intent.down;
      const dropBlocked = (Number(edges.fieldLimit) & 131072) !== 0 || support.segment.forbidFallDown === true;
      const dropTarget = wantsDrop && !dropBlocked && !portalBlocksDrop(edges.portalEntries, worldX, worldY) ? findDropTarget(worldX, worldY, segments, contact.footholdId) : null;
      if (dropTarget) {
        ignoredFootholdId = contact.footholdId;
        worldY = Math.floor(worldY - 1);
        velocityX = 0;
        velocityY = dropVerticalSpeed(jumpSpeed);
        grounded = false;
        contact = null;
        mode = "fall";
      } else if (wantsJump) {
        velocityY = -jumpSpeed;
        velocityX = jumpHorizontal(velocityX, dir, walkSpeed);
        grounded = false;
        contact = null;
        ignoredFootholdId = null;
        mode = "jump";
      } else if (intent.down && dir === 0) {
        velocityX = 0;
        velocityY = 0;
        mode = "prone";
        ranFoothold = true;
      } else {
        const moved = integrateFoothold(
          worldX,
          worldY,
          velocityX,
          velocityY,
          support.segment,
          dir,
          movementConfig,
          dt,
          false,
          edges.activeMotionScale
        );
        const settled = settleGroundTravel(moved, support.segment, segments, dt, bounds);
        worldX = settled.worldX;
        worldY = settled.worldY;
        velocityX = settled.velocityX;
        velocityY = settled.velocityY;
        ranFoothold = true;
        if (!settled.on) {
          const swept = sweepAirMotion({
            x0: settled.entryX,
            y0: settled.entryY,
            x1: worldX,
            y1: worldY,
            velocityX0: velocityX,
            velocityY0: velocityY,
            velocityX1: velocityX,
            velocityY1: velocityY,
            remainingMs: settled.remainingMs ?? 0,
            segments,
            contactPlatform: support.platform,
            spacePlatform,
            ignoredFootholdId,
            horizontalInput: dir,
            bounds,
            secondary: true
          });
          ({ worldX, worldY, velocityX, velocityY, grounded, contact, mode, ignoredFootholdId, fallTerminalTicks, fallLanding } = adoptSweep(
            swept,
            dir,
            facing,
            fallSpeed,
            fallTerminalTicks,
            fallLanding,
            ignoredFootholdId
          ));
        } else {
          contact = contactOf({
            layer: settled.segment.layer,
            platform: settled.segment.platform,
            footholdId: settled.segment.id
          });
          mode = dir !== 0 ? "walk" : "stand";
        }
      }
    }
  }
  if (!grounded && !ranFoothold) {
    const previousX = velocityX;
    const previousY = velocityY;
    const previousFeetX = worldX;
    const previousFeetY = worldY;
    const air = stepAirVelocity(velocityX, velocityY, dir, movementConfig, dt, edges.activeMotionScale);
    velocityX = air.velocityX;
    velocityY = air.velocityY;
    worldX += (previousX + velocityX) * dt * 0.5;
    worldY += (previousY + velocityY) * dt * 0.5;
    const swept = sweepAirMotion({
      x0: previousFeetX,
      y0: previousFeetY,
      x1: worldX,
      y1: worldY,
      velocityX0: previousX,
      velocityY0: previousY,
      velocityX1: velocityX,
      velocityY1: velocityY,
      remainingMs: BUSINESS_TICK_MS,
      segments,
      contactPlatform: state.platform,
      spacePlatform,
      ignoredFootholdId,
      horizontalInput: dir,
      bounds,
      secondary: false
    });
    ({ worldX, worldY, velocityX, velocityY, grounded, contact, mode, ignoredFootholdId, fallTerminalTicks, fallLanding } = adoptSweep(
      swept,
      dir,
      facing,
      fallSpeed,
      fallTerminalTicks,
      fallLanding,
      ignoredFootholdId
    ));
  }
  const locomotion = mode === "walk" ? "walk" : mode === "stand" ? "stand" : mode === "prone" ? "prone" : "jump";
  return finishMovement(state, {
    worldX,
    worldY,
    velocityX,
    velocityY,
    facing,
    mode,
    grounded,
    contact,
    locomotion,
    ignoredFootholdId,
    spacePlatform,
    fallTerminalTicks,
    fallLanding,
    seat
  });
}
function adoptSweep(swept, dir, facing, fallSpeed, fallTerminalTicks, fallLanding, ignoredFootholdId) {
  let ticks = fallTerminalTicks;
  let landing = fallLanding;
  if (swept.landed) {
    const recorded = takeFallLanding(ticks, fallSpeed, facing);
    ticks = recorded.ticks;
    landing = recorded.landing;
  }
  const keptIgnored = swept.landed ? null : ignoredFootholdId;
  if (swept.grounded && swept.segment) {
    return {
      worldX: swept.worldX,
      worldY: swept.worldY,
      velocityX: swept.velocityX,
      velocityY: swept.velocityY,
      grounded: true,
      contact: contactOf({
        layer: swept.segment.layer,
        platform: swept.segment.platform,
        footholdId: swept.segment.id
      }),
      mode: dir !== 0 ? "walk" : "stand",
      ignoredFootholdId: keptIgnored,
      fallTerminalTicks: ticks,
      fallLanding: landing
    };
  }
  return {
    worldX: swept.worldX,
    worldY: swept.worldY,
    velocityX: swept.velocityX,
    velocityY: swept.velocityY,
    grounded: false,
    contact: null,
    mode: swept.velocityY < 0 ? "jump" : "fall",
    ignoredFootholdId: keptIgnored,
    fallTerminalTicks: ticks,
    fallLanding: landing
  };
}
function finishMovement(state, fields) {
  const locomotion = fields.locomotion ?? (fields.mode === "walk" ? "walk" : fields.mode === "stand" ? "stand" : fields.mode === "prone" ? "prone" : "jump");
  return Object.freeze({
    medium: "land",
    worldX: q(fields.worldX),
    worldY: q(fields.worldY),
    velocityX: q(fields.velocityX),
    velocityY: q(fields.velocityY),
    facing: fields.facing,
    mode: fields.mode,
    grounded: fields.grounded,
    contact: fields.contact,
    tickIndex: state.tickIndex + 1,
    simulationTimeMs: state.simulationTimeMs + BUSINESS_TICK_MS,
    layer: fields.contact?.layer ?? state.layer,
    platform: fields.contact?.platform ?? state.platform,
    locomotion,
    ropeContact: null,
    ignoredFootholdId: fields.ignoredFootholdId ?? null,
    spacePlatform: fields.spacePlatform,
    fallTerminalTicks: fields.fallTerminalTicks,
    fallLanding: fields.fallLanding,
    seat: fields.seat
  });
}

// .work/lrss-repair-20261212/baseline/game/components/ms-map-adapter/src/status.mjs
var GROUP_NAMES = Object.freeze([
  "back",
  "tile",
  "obj",
  "foothold",
  "portal",
  "rope",
  "seat"
]);
var PORTAL_VISUAL_BY_PT = Object.freeze({
  2: "pv",
  4: "pv",
  7: "pv",
  10: "ph",
  11: "psh"
});

// .work/lrss-repair-20261212/baseline/game/systems/adventure-map/rope-collision-plan.mjs
var ROPE_HIT_HALF_WIDTH_PX = 10;
function queryRopeSegments(segments, xMin, xMax, yMin, yMax, options = {}) {
  const probeTop = Math.min(yMin, yMax);
  const probeBottom = Math.max(yMin, yMax);
  const overlap = options.overlap === true;
  const hits = [];
  for (const segment of segments) {
    const ropeXMin = segment.x - ROPE_HIT_HALF_WIDTH_PX;
    const ropeXMax = segment.x + ROPE_HIT_HALF_WIDTH_PX;
    if (xMax < ropeXMin || xMin > ropeXMax) continue;
    if (overlap) {
      if (segment.y1 > probeBottom || segment.y2 < probeTop) continue;
    } else if (probeTop < segment.y1 || probeBottom > segment.y2) continue;
    hits.push(segment);
  }
  if (hits.length === 0) return null;
  hits.sort((a, b) => a.sourceOrder - b.sourceOrder);
  return hits[0];
}

// .work/lrss-repair-20261212/baseline/game/systems/adventure-map/movement-rope.mjs
var CLIMB_DELTA_PER_TICK = 3;
var GRAB_UP_REACH_PX = 20;
var GRAB_DOWN_REACH_PX = 10;
var CLIMB_JUMP_SPEED_SCALE = 0.3;
var CLIMB_JUMP_WALK_SCALE = 1.3;
function q2(value) {
  return Math.round(value * 1e3) / 1e3;
}
function verticalAxisFromIntent(intent) {
  const up = Boolean(intent.up);
  const down = Boolean(intent.down);
  if (up && down) return 0;
  if (up) return -1;
  if (down) return 1;
  return 0;
}
function ropeContactFromSegment(segment) {
  return Object.freeze({
    stableId: segment.stableId,
    ropeId: segment.id,
    x: segment.x,
    y1: segment.y1,
    y2: segment.y2,
    l: segment.l,
    uf: segment.uf,
    page: segment.page
  });
}
function climbLayer(state, rope) {
  return Number.isInteger(rope?.page) ? rope.page : state.layer;
}
function horizontalDirection2(intent) {
  if (intent.left && !intent.right) return -1;
  if (intent.right && !intent.left) return 1;
  return 0;
}
function canGrab(state, verticalKey) {
  if (verticalKey === 0 || state.mode === "climb") return false;
  if (state.ignoredFootholdId != null) return false;
  if (state.grounded) return true;
  return verticalKey < 0 && state.velocityY > 0;
}
function attachRope(state, segment, worldY) {
  return Object.freeze({
    ...state,
    worldX: q2(segment.x),
    worldY: q2(worldY),
    velocityX: 0,
    velocityY: 0,
    mode: "climb",
    grounded: false,
    contact: null,
    locomotion: "climb",
    layer: segment.page,
    platform: 0,
    ropeContact: ropeContactFromSegment(segment),
    ignoredFootholdId: null
  });
}
function grabDown(state, segments) {
  const feet = state.worldY;
  const hit = queryRopeSegments(
    segments,
    state.worldX,
    state.worldX,
    feet,
    feet + GRAB_DOWN_REACH_PX,
    { overlap: true }
  );
  if (!hit || hit.y1 > feet + GRAB_DOWN_REACH_PX) return null;
  return attachRope(state, hit, hit.y1);
}
function grabUp(state, segments, previous) {
  const feet = state.worldY;
  const hit = queryRopeSegments(
    segments,
    state.grounded ? state.worldX : previous.worldX,
    state.worldX,
    state.grounded ? feet - GRAB_UP_REACH_PX : previous.worldY,
    feet,
    { overlap: true }
  );
  if (!hit) return null;
  return attachRope(state, hit, Math.min(feet, hit.y2));
}
function advance(state, patch) {
  return Object.freeze({
    ...state,
    ...patch,
    tickIndex: state.tickIndex + 1,
    simulationTimeMs: state.simulationTimeMs + BUSINESS_TICK_MS
  });
}
function leaveClimb(state, rope, facing, worldX, worldY, velocityX, velocityY) {
  return advance(state, {
    worldX: q2(worldX),
    worldY: q2(worldY),
    velocityX: q2(velocityX),
    velocityY: q2(velocityY),
    facing,
    mode: state.medium === "water" ? "swim" : velocityY < 0 ? "jump" : "fall",
    grounded: false,
    contact: null,
    ropeContact: null,
    locomotion: state.medium === "water" ? "swim" : "jump",
    layer: climbLayer(state, rope),
    platform: 0,
    ignoredFootholdId: null
  });
}
function stepClimbMovement(state, intent, ropeCollisionPlan, footholdCollisionPlan, edges = {}) {
  void ropeCollisionPlan;
  const rope = state.ropeContact;
  if (!rope) throw new TypeError("climb state requires ropeContact");
  const verticalKey = verticalAxisFromIntent(intent);
  let facing = state.facing;
  if (intent.facing === "left" || intent.facing === "right") facing = intent.facing;
  const layer = climbLayer(state, rope);
  if (edges.jumpPressed === true || edges.jumpHeld === true) {
    const direction = horizontalDirection2(intent);
    const config = edges.movementConfig;
    if (direction !== 0 && config && Number.isFinite(config.walkSpeed) && Number.isFinite(config.jumpSpeed)) {
      const velocityX = direction * config.walkSpeed * CLIMB_JUMP_WALK_SCALE;
      const velocityY = -config.jumpSpeed * CLIMB_JUMP_SPEED_SCALE;
      if (edges.stepDetachedMovement) {
        return edges.stepDetachedMovement({
          ...state,
          facing,
          velocityX,
          velocityY,
          grounded: false,
          contact: null,
          ropeContact: null,
          mode: "swim",
          locomotion: "swim",
          jumpRepeatMs: HELD_BUOYANT_JUMP_MS,
          ignoredFootholdId: null
        }, intent, footholdCollisionPlan, config, { ...edges, jumpPressed: false, jumpHeld: false });
      }
      const dt = BUSINESS_TICK_MS / 1e3;
      const air = stepAirVelocity(velocityX, velocityY, direction, config, dt, edges.activeMotionScale);
      const worldX = state.worldX + (velocityX + air.velocityX) * dt * 0.5;
      const worldY2 = state.worldY + (velocityY + air.velocityY) * dt * 0.5;
      return leaveClimb(state, rope, facing, worldX, worldY2, air.velocityX, air.velocityY);
    }
  }
  let worldY = state.worldY;
  if (verticalKey !== 0) {
    worldY = q2(worldY + CLIMB_DELTA_PER_TICK * verticalKey * (edges.activeMotionScale ?? 1));
    if (verticalKey > 0 && worldY > rope.y2) {
      return leaveClimb(state, rope, facing, rope.x, rope.y2 + 1, 0, 0);
    }
    if (verticalKey < 0 && worldY < rope.y1) {
      if (rope.uf) return leaveClimb(state, rope, facing, rope.x, rope.y1 - 5, 0, 0);
      worldY = q2(rope.y1);
    }
  }
  return advance(state, {
    worldX: q2(rope.x),
    worldY,
    velocityX: 0,
    velocityY: 0,
    facing,
    mode: "climb",
    grounded: false,
    contact: null,
    ropeContact: rope,
    locomotion: "climb",
    layer,
    platform: 0
  });
}
function stepLandMovementWithRope(state, intent, footholdCollisionPlan, ropeCollisionPlan, movementConfig, edges, stepMovementFn) {
  const next = stepMovementFn(state, intent, footholdCollisionPlan, movementConfig, edges);
  const segments = ropeCollisionPlan?.segments ?? [];
  const verticalKey = verticalAxisFromIntent(intent);
  if (segments.length === 0 || !canGrab(next, verticalKey)) return next;
  const grabbed = verticalKey > 0 ? grabDown(next, segments) : grabUp(next, segments, state);
  return grabbed ?? next;
}

// .work/lrss-repair-20261212/baseline/game/systems/adventure-map/movement-water.mjs
var WATER_JUMP_SPEED_MULTIPLIER = 5;
function q3(value) {
  return Math.round(value * 1e3) / 1e3;
}
function clipSwimBody(worldX, worldY, velocityX, velocityY, bounds, clampBottom) {
  if (!bounds) {
    return { worldX, worldY, velocityX, velocityY };
  }
  let x = worldX;
  let y = worldY;
  let vx = velocityX;
  let vy = velocityY;
  if (x < bounds.left) {
    x = bounds.left;
    vx = 0;
  } else if (x > bounds.right) {
    x = bounds.right;
    vx = 0;
  }
  if (y < bounds.top) {
    y = bounds.top;
    vy = 0;
  } else if (clampBottom && y > bounds.bottom) {
    y = bounds.bottom;
    vy = 0;
  }
  return {
    worldX: q3(x),
    worldY: q3(y),
    velocityX: q3(vx),
    velocityY: q3(vy)
  };
}
function horizontalDirection3(intent) {
  const left = intent.left ? 1 : 0;
  const right = intent.right ? 1 : 0;
  return right - left;
}
function verticalDirection(intent) {
  const up = intent.up ? 1 : 0;
  const down = intent.down ? 1 : 0;
  return down - up;
}
function recoverPastLimit(speed, limit, step) {
  if (speed > limit) return Math.max(limit, speed - step);
  if (speed < -limit) return Math.min(-limit, speed + step);
  return speed;
}
function moveToward(speed, target, step) {
  if (speed > target) return Math.max(target, speed - step);
  return Math.min(target, speed + step);
}
function accelerateTowardLimit(speed, acceleration, limit, dt) {
  if (limit < 0) return speed;
  const delta = acceleration * dt;
  if (acceleration > 0 && speed < limit) return Math.min(limit, speed + delta);
  if (acceleration <= 0 && speed > -limit) return Math.max(-limit, speed + delta);
  return speed;
}
function integrateSwim(velocityX, velocityY, horizontal, vertical, config, dt, activeScale = 1) {
  const limit = config.swimSpeed;
  const force = config.swimForce / 100;
  const brake = config.floatDrag1 / 100 * dt;
  let vx = recoverPastLimit(velocityX, horizontal ? limit * activeScale : limit, brake);
  if (horizontal === 0) vx = moveToward(vx, 0, brake);
  else vx = accelerateTowardLimit(vx, horizontal * force * activeScale, limit * activeScale, dt);
  let vy = recoverPastLimit(velocityY, limit, brake);
  if (vertical === 0) {
    vy = accelerateTowardLimit(vy, force, limit, dt);
    return { velocityX: vx, velocityY: vy };
  }
  const target = (vertical < 0 ? -limit * 0.3 : limit * 1.5) * activeScale;
  const rate = force * activeScale * (vy < target ? 0.5 : 1);
  vy = moveToward(vy, target, rate * dt);
  return { velocityX: vx, velocityY: vy };
}
function nextFacing2(current, intent) {
  if (intent.facing === "left" || intent.facing === "right") return intent.facing;
  return current;
}
function createWaterMovementState({
  worldX,
  worldY,
  facing = "right",
  layer = 0,
  platform = 0
} = {}) {
  if (!Number.isFinite(worldX) || !Number.isFinite(worldY)) {
    throw new TypeError("worldX and worldY are required");
  }
  return Object.freeze({
    medium: "water",
    worldX: q3(worldX),
    worldY: q3(worldY),
    velocityX: 0,
    velocityY: 0,
    facing,
    mode: "swim",
    grounded: false,
    contact: null,
    tickIndex: 0,
    simulationTimeMs: 0,
    layer,
    platform,
    locomotion: "swim",
    ropeContact: null,
    jumpRepeatMs: 0,
    ignoredFootholdId: null
  });
}
function stepWaterMovement(state, intent, movementConfig, edges = {}) {
  const swimSpeed = movementConfig.swimSpeed;
  const swimForce = movementConfig.swimForce;
  const floatDrag1 = movementConfig.floatDrag1;
  for (const value of [swimSpeed, swimForce, floatDrag1]) {
    if (!Number.isFinite(value) || value <= 0) throw new TypeError("movementConfig swim fields are invalid");
  }
  const dt = BUSINESS_TICK_S;
  const facing = nextFacing2(state.facing, intent);
  let velocityX = state.velocityX;
  let velocityY = state.velocityY;
  let jumpRepeatMs = Math.max(0, (state.jumpRepeatMs ?? 0) - BUSINESS_TICK_MS);
  const jumpHeld = intent.jump === true;
  const repeatArmed = edges.jumpPressed === true || (state.jumpRepeatMs ?? 0) > 0;
  if (!jumpHeld) jumpRepeatMs = 0;
  else if (edges.jumpPressed === true || repeatArmed && jumpRepeatMs === 0) {
    velocityY = -swimSpeed * WATER_JUMP_SPEED_MULTIPLIER;
    jumpRepeatMs = HELD_BUOYANT_JUMP_MS;
  }
  const previousX = velocityX;
  const previousY = velocityY;
  const integrated = integrateSwim(
    velocityX,
    velocityY,
    horizontalDirection3(intent),
    verticalDirection(intent),
    { swimSpeed, swimForce, floatDrag1 },
    dt,
    edges.activeMotionScale
  );
  velocityX = integrated.velocityX;
  velocityY = integrated.velocityY;
  return Object.freeze({
    medium: "water",
    worldX: q3(state.worldX + (previousX + velocityX) * dt * 0.5),
    worldY: q3(state.worldY + (previousY + velocityY) * dt * 0.5),
    velocityX: q3(velocityX),
    velocityY: q3(velocityY),
    facing,
    mode: "swim",
    grounded: false,
    contact: null,
    tickIndex: state.tickIndex + 1,
    simulationTimeMs: state.simulationTimeMs + BUSINESS_TICK_MS,
    layer: state.layer,
    platform: state.platform,
    locomotion: "swim",
    ropeContact: null,
    jumpRepeatMs,
    ignoredFootholdId: state.ignoredFootholdId ?? null
  });
}
function contactOf2(support) {
  return Object.freeze({
    layer: support.layer,
    platform: support.platform,
    footholdId: support.footholdId
  });
}
function freezeSwimStep(state, fields) {
  return Object.freeze({
    medium: "water",
    worldX: q3(fields.worldX),
    worldY: q3(fields.worldY),
    velocityX: q3(fields.velocityX),
    velocityY: q3(fields.velocityY),
    facing: fields.facing,
    mode: fields.mode,
    grounded: fields.grounded,
    contact: fields.contact,
    tickIndex: state.tickIndex + 1,
    simulationTimeMs: state.simulationTimeMs + BUSINESS_TICK_MS,
    layer: fields.contact?.layer ?? state.layer,
    platform: fields.contact?.platform ?? state.platform,
    locomotion: fields.locomotion,
    ropeContact: null,
    jumpRepeatMs: fields.jumpRepeatMs,
    ignoredFootholdId: fields.ignoredFootholdId ?? null
  });
}
function stepSwimMapMovement(state, intent, footholdCollisionPlan, movementConfig, edges = {}) {
  const segments = footholdCollisionPlan?.segments;
  if (!Array.isArray(segments)) throw new TypeError("footholdCollisionPlan.segments is required");
  const walkSpeed = movementConfig.walkSpeed * movementConfig.swimSpeedDec;
  if (!Number.isFinite(walkSpeed) || walkSpeed <= 0) {
    throw new TypeError("movementConfig ground fields are invalid");
  }
  const dt = BUSINESS_TICK_S;
  const bounds = physicalBoundsFromFootholds(segments);
  const spacePlatform = state.spacePlatform ?? spacePlatformOf(segments);
  const facing = nextFacing2(state.facing, intent);
  const dir = horizontalDirection3(intent);
  let worldX = state.worldX;
  let worldY = state.worldY;
  let velocityX = state.velocityX;
  let velocityY = state.velocityY;
  let grounded = state.grounded === true && state.contact !== null;
  let contact = grounded ? state.contact : null;
  let horizontalIntegrated = false;
  let ignoredFootholdId = state.ignoredFootholdId ?? null;
  let leaveForJump = false;
  let prone = false;
  if (grounded) {
    const support = heldFootholdSupport(segments, contact, worldX);
    if (support === null) {
      grounded = false;
      contact = null;
      velocityY = Math.max(velocityY, 0);
    } else {
      worldY = support.surfaceY;
      contact = contactOf2(support);
      const dropBlocked = (Number(edges.fieldLimit) & 131072) !== 0 || support.segment.forbidFallDown === true;
      const dropTarget = edges.dropPressed === true && !dropBlocked ? findDropTarget(worldX, worldY, segments, contact.footholdId) : null;
      if (dropTarget) {
        ignoredFootholdId = contact.footholdId;
        worldY = Math.floor(worldY - 1);
        velocityX = 0;
        velocityY = dropVerticalSpeed(movementConfig.jumpSpeed);
        grounded = false;
        contact = null;
      } else if ((edges.jumpPressed === true || edges.jumpHeld === true) && !intent.down) {
        velocityX = jumpHorizontal(velocityX, dir, walkSpeed);
        grounded = false;
        contact = null;
        ignoredFootholdId = null;
        leaveForJump = true;
      } else if (intent.down && dir === 0) {
        velocityX = 0;
        velocityY = 0;
        prone = true;
      } else {
        const moved = integrateFoothold(
          worldX,
          worldY,
          velocityX,
          velocityY,
          support.segment,
          dir,
          movementConfig,
          dt,
          true,
          edges.activeMotionScale
        );
        const settled = settleGroundTravel(moved, support.segment, segments, dt, bounds);
        worldX = settled.worldX;
        worldY = settled.worldY;
        velocityX = settled.velocityX;
        velocityY = settled.velocityY;
        horizontalIntegrated = true;
        if (!settled.on) {
          const swept2 = sweepAirMotion({
            x0: settled.entryX,
            y0: settled.entryY,
            x1: worldX,
            y1: worldY,
            velocityX0: velocityX,
            velocityY0: velocityY,
            velocityX1: velocityX,
            velocityY1: velocityY,
            remainingMs: settled.remainingMs ?? 0,
            segments,
            contactPlatform: support.platform,
            spacePlatform,
            ignoredFootholdId,
            horizontalInput: dir,
            bounds,
            secondary: true
          });
          worldX = swept2.worldX;
          worldY = swept2.worldY;
          velocityX = swept2.velocityX;
          velocityY = swept2.velocityY;
          if (swept2.grounded && swept2.segment) {
            grounded = true;
            contact = contactOf2({
              layer: swept2.segment.layer,
              platform: swept2.segment.platform,
              footholdId: swept2.segment.id
            });
            ignoredFootholdId = null;
          } else {
            grounded = false;
            contact = null;
          }
        } else {
          contact = contactOf2({
            layer: settled.segment.layer,
            platform: settled.segment.platform,
            footholdId: settled.segment.id
          });
        }
      }
    }
  }
  if (grounded) {
    const mode = prone ? "prone" : dir !== 0 ? "walk" : "stand";
    const clipped = clipSwimBody(
      worldX,
      worldY,
      prone ? 0 : velocityX,
      prone ? 0 : velocityY,
      bounds,
      false
    );
    return freezeSwimStep(state, {
      worldX: clipped.worldX,
      worldY: clipped.worldY,
      velocityX: clipped.velocityX,
      velocityY: clipped.velocityY,
      facing,
      mode,
      grounded: true,
      contact,
      locomotion: mode,
      jumpRepeatMs: 0,
      ignoredFootholdId: null
    });
  }
  const swimOriginX = worldX;
  const swimOriginY = worldY;
  const swimOriginVx = velocityX;
  const swimOriginVy = velocityY;
  const swam = stepWaterMovement(
    {
      ...state,
      worldX,
      worldY,
      velocityX,
      velocityY,
      facing,
      grounded: false,
      contact: null,
      mode: "swim",
      locomotion: "swim",
      jumpRepeatMs: leaveForJump ? 0 : state.jumpRepeatMs ?? 0,
      ignoredFootholdId,
      medium: "water"
    },
    intent,
    movementConfig,
    leaveForJump ? { ...edges, jumpPressed: true } : edges
  );
  const resolvedX = horizontalIntegrated ? swimOriginX : swam.worldX;
  const resolvedY = swam.worldY;
  const swept = sweepAirMotion({
    x0: swimOriginX,
    y0: swimOriginY,
    x1: resolvedX,
    y1: resolvedY,
    velocityX0: swimOriginVx,
    velocityY0: swimOriginVy,
    velocityX1: swam.velocityX,
    velocityY1: swam.velocityY,
    remainingMs: BUSINESS_TICK_MS,
    segments,
    contactPlatform: contact?.platform ?? state.platform,
    spacePlatform,
    ignoredFootholdId,
    horizontalInput: dir,
    bounds,
    secondary: false
  });
  const clippedMove = clipSwimBody(swept.worldX, swept.worldY, swept.velocityX, swept.velocityY, bounds, false);
  if (swept.grounded && swept.segment) {
    const landedProne = intent.down === true && dir === 0;
    const mode = landedProne ? "prone" : dir !== 0 ? "walk" : "stand";
    const clippedLand = clipSwimBody(
      clippedMove.worldX,
      swept.worldY,
      landedProne ? 0 : clippedMove.velocityX,
      landedProne ? 0 : clippedMove.velocityY,
      bounds,
      false
    );
    return freezeSwimStep(state, {
      worldX: clippedLand.worldX,
      worldY: clippedLand.worldY,
      velocityX: clippedLand.velocityX,
      velocityY: clippedLand.velocityY,
      facing: swam.facing,
      mode,
      grounded: true,
      contact: contactOf2({
        layer: swept.segment.layer,
        platform: swept.segment.platform,
        footholdId: swept.segment.id
      }),
      locomotion: mode,
      jumpRepeatMs: 0,
      ignoredFootholdId: null
    });
  }
  if (clippedMove.worldX === swam.worldX && clippedMove.worldY === swam.worldY && clippedMove.velocityX === swam.velocityX && clippedMove.velocityY === swam.velocityY && !horizontalIntegrated) {
    return swam;
  }
  return Object.freeze({
    ...swam,
    worldX: clippedMove.worldX,
    worldY: clippedMove.worldY,
    velocityX: clippedMove.velocityX,
    velocityY: clippedMove.velocityY
  });
}

// .work/lrss-repair-20261212/baseline/game/systems/adventure-map/movement-step.mjs
function createMovementStateForMap({
  mapEnvironment,
  worldX,
  worldY,
  facing,
  segments,
  layer,
  platform
} = {}) {
  if (mapEnvironmentIsSwim(mapEnvironment)) {
    const bounds = physicalBoundsFromFootholds(segments);
    let x = worldX;
    let y = worldY;
    if (bounds) {
      x = Math.min(bounds.right, Math.max(bounds.left, x));
      y = Math.min(bounds.bottom, Math.max(bounds.top, y));
    }
    return createWaterMovementState({ worldX: x, worldY: y, facing, layer, platform });
  }
  const movement = createMovementState({
    worldX,
    worldY,
    facing,
    segments,
    layer,
    platform
  });
  return Object.freeze({ ...movement, medium: "land", ropeContact: null });
}
function stepMovementForMap(state, intent, footholdCollisionPlan, ropeCollisionPlan, movementConfig, mapEnvironment, edges = {}) {
  const swimming = mapEnvironmentIsSwim(mapEnvironment);
  const medium = swimming ? "water" : "land";
  if (state.mode === "climb" && state.ropeContact) {
    const next2 = stepClimbMovement({ ...state, medium }, intent, ropeCollisionPlan, footholdCollisionPlan, {
      ...edges,
      movementConfig,
      stepDetachedMovement: swimming ? stepSwimMapMovement : null
    });
    return Object.freeze({ ...next2, medium });
  }
  const next = stepLandMovementWithRope(
    state,
    intent,
    footholdCollisionPlan,
    ropeCollisionPlan,
    movementConfig,
    edges,
    swimming ? stepSwimMapMovement : stepMovement
  );
  return Object.freeze({ ...next, medium });
}
export {
  createMovementStateForMap,
  stepMovementForMap
};
