import assert from "node:assert/strict";
import test from "node:test";
import { BUSINESS_TICK_MS } from "../movement-sim.mjs";
import { MAX_CATCH_UP_TICKS, planSchedulerDrain, SCHEDULER_PURGE_DIAGNOSTIC } from "../simulation-scheduler.mjs";

test("planSchedulerDrain runs at most eight ticks and discards surplus", () => {
  const first = planSchedulerDrain(BUSINESS_TICK_MS * 20, 0);
  assert.equal(first.ticksToRun, MAX_CATCH_UP_TICKS);
  assert.equal(first.discardedTicks, 12);
  assert.equal(first.movementElapsedMs, BUSINESS_TICK_MS * MAX_CATCH_UP_TICKS);
  assert.equal(first.discardedElapsedMs, BUSINESS_TICK_MS * 12);
  assert.equal(first.businessElapsedMs, BUSINESS_TICK_MS * 20);
  assert.equal(first.diagnostic.code, SCHEDULER_PURGE_DIAGNOSTIC);
  assert.equal(first.diagnostic.discardedTicks, 12);
});

test("partial quantum is retained across drains", () => {
  const plan = planSchedulerDrain(25, 10);
  assert.equal(plan.ticksToRun, 1);
  assert.equal(plan.discardedTicks, 0);
  assert.ok(plan.nextAccumulatorMs > 0 && plan.nextAccumulatorMs < BUSINESS_TICK_MS);
});

test("chunked and resumed drains expose the same total business time without extending deadlines", () => {
  const one = planSchedulerDrain(1_000, 0);
  let accumulator = 0;
  const chunks = [250, 250, 250, 250].map((elapsed) => {
    const plan = planSchedulerDrain(elapsed, accumulator);
    accumulator = plan.nextAccumulatorMs;
    return plan;
  });
  assert.equal(one.businessElapsedMs, chunks.reduce((sum, plan) => sum + plan.businessElapsedMs, 0));
  assert.equal(one.nextAccumulatorMs, accumulator);
  assert.ok(one.discardedElapsedMs > 0, "Movement can be bounded while business time remains complete");
});
