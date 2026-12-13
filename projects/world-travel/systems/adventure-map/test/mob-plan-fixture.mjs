import { buildMapSimulationPlan, deriveMobMotionConfig } from "../content-build/map-simulation-plan-build.mjs";
import { buildAndAssertFootholdCollisionPlan } from "../content-build/foothold-collision-plan-build.mjs";

export const stamp = (digit = "1") => `sha256:${digit.repeat(64)}`;
export function planInput(mapId = "222000000") {
  const source = (mobId, patrol, info) => {
    const names = [...patrol, "hit1", "die1"];
    return ({ record: { mobId, actions: names, info }, contentStamp: stamp(),
    frames: names.flatMap((action) => [0, 1].map((i) => ({ action, frame: String(i), width: 10, height: 20,
      resource: `mob/${mobId}/${action}/${i}`, bodyRectStatus: "source", properties: { delay: 100, origin: [5, 20], lt: [-5, -20], rb: [5, 0] } }))),
    resources: new Map(names.flatMap((action) => [0, 1].map((i) => [`mob/${mobId}/${action}/${i}`,
      { width: 10, height: 20, contentVersion: stamp() }]))) }); };
  return { mapId, worldBounds: { left: -100, top: -100, right: 200, bottom: 200 }, boundsSource: "vr",
    mapEnvironment: { swim: 0, contentVersion: stamp() }, placementSourceVersion: stamp(),
    footholdCollisionPlan: buildAndAssertFootholdCollisionPlan([
      { id: 1, layer: 0, platform: 0, x1: 0, y1: 50, x2: 50, y2: 50, prev: 0, next: 2 },
      { id: 2, layer: 0, platform: 0, x1: 50, y1: 50, x2: 100, y2: 100, prev: 1, next: 0 },
    ]),
    motionConfig: deriveMobMotionConfig({ flyForce: 120000, swimForce: 120000, flySpeed: 200, swimSpeed: 140, swimSpeedDec: 0.9 }, stamp()),
    placements: [
      { sourceIndex: 0, type: "m", id: "1000000", x: 25, y: 40, fh: 1, rx0: 10, rx1: 90, f: 0 },
      { sourceIndex: 1, type: "m", id: "1000001", x: 30, y: 10, fh: 0, f: 1 },
      { sourceIndex: 2, type: "m", id: "1000002", x: 10, y: 50, fh: 1, f: 0 },
    ],
    templateSources: [source("1000000", ["stand", "move"], { speed: 0 }), source("1000001", ["fly"], { flySpeed: -50 }), source("1000002", ["stand"], {})] };
}
export const fixturePlan = (mapId) => buildMapSimulationPlan(planInput(mapId));
