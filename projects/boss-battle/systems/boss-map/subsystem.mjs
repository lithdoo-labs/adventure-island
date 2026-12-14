import {defineSubsystem, cancelled, failed} from '@loomrealm/subsystem';
import {createControlsConsumer} from '@loomrealm-game/common-controls/subsystem';
import {planSchedulerDrain} from '../../../../src/simulation/movement/simulation-scheduler.mjs';
import {movementIntentFromHeldForState} from '../../../../src/simulation/movement/movement-intent.mjs';
import {createScenePresentationGate, sceneEventFromOwnerPublication} from '../../../../src/presentation/components/ms-viewport/src/scene-presentation-gate.mjs';
import {SCENE_PRESENTATION_CHANNEL} from '../../../../src/presentation/components/ms-viewport/src/scene-presentation-contract.mjs';
import {wrapSceneWithViewportFrame, logicalViewportFromScreen, logicalViewportFromResolutionEvent, VIEWPORT_RESOLUTION_CHANNEL} from '../../../../src/presentation/components/ms-viewport/src/viewport-frame.mjs';
import {createMapHost} from './runtime.mjs';

export default defineSubsystem(scope => ({
  async frame(frame) {
    let host, domain, controls, subscription, unsubscribe, timer, stopped = false, abort;
    const gate = createScenePresentationGate();
    let held = [], jump = false, accumulator = 0, last = performance.now();
    let viewport = logicalViewportFromScreen(scope.viewport.current) ?? {width: 1000, height: 700};
    let rejectFatal;
    const fatal = new Promise((_, reject) => { rejectFatal = reject; });
    // Install the rejection handler before asynchronous content/preparation work.
    fatal.catch(() => {});
    const guarded = work => { if (!stopped) try { work(); } catch (error) { stopped = true; rejectFatal(error); } };
    const project = ticks => host.publish({ticks, held, jumpPressed: jump, viewport}, nodes => {
      if (nodes.length) domain.update({nodes});
    });
    try {
      const field = (await scope.content.record('adventure', 'struct.BossBattleField', 'bootstrap', {signal: frame.signal})).value;
      host = createMapHost(field);
      gate.commit(gate.prepare(field.root.key, field.sceneEpoch));
      subscription = await scope.events.subscribe([SCENE_PRESENTATION_CHANNEL, VIEWPORT_RESOLUTION_CHANNEL], event => guarded(() => {
        if (event.channel === SCENE_PRESENTATION_CHANNEL) {
          gate.receive(sceneEventFromOwnerPublication(event, 'boss-map'), binding => domain.update({nodes: [{key: 'viewport:frame', data: {set: {presentation: binding}}}]}));
        } else {
          const next = logicalViewportFromResolutionEvent(event);
          if (next) { viewport = next; if (domain) project(0); }
        }
      }));
      host.publish({viewport}, (_, root) => { domain = scope.createRenderDomain({zIndex: 0, roots: [wrapSceneWithViewportFrame(root, gate.binding)]}); });
      controls = createControlsConsumer(scope.presentationEvents, frame, {
        onState(state) {
          const next = Array.isArray(state?.down) ? state.down : [];
          if (movementIntentFromHeldForState(next).jump && !movementIntentFromHeldForState(held).jump) jump = true;
          held = [...next];
        },
        // There is deliberately no skill or portal command dispatcher in this project.
      });
      unsubscribe = scope.viewport.subscribe(() => guarded(() => {
        const next = logicalViewportFromScreen(scope.viewport.current);
        if (next) { viewport = next; project(0); }
      }));
      last = performance.now();
      timer = setInterval(() => guarded(() => {
        const now = performance.now(), elapsed = Math.max(0, now - last); last = now;
        if (!gate.ready) { accumulator = 0; jump = false; return; }
        const drain = planSchedulerDrain(elapsed, accumulator);
        if (drain.ticksToRun) { project(drain.ticksToRun); jump = false; }
        accumulator = drain.nextAccumulatorMs;
      }), 4);
      const aborted = new Promise(resolve => { abort = resolve; frame.signal.addEventListener('abort', abort, {once: true}); if (frame.signal.aborted) resolve(); });
      await Promise.race([aborted, fatal]);
      return cancelled();
    } catch (error) {
      return frame.signal.aborted ? cancelled() : failed({code: 'BOSS_BATTLE_MAP_FAILED', message: String(error?.stack ?? error)});
    } finally {
      stopped = true; clearInterval(timer); frame.signal.removeEventListener('abort', abort);
      controls?.close(); unsubscribe?.(); subscription?.close(); gate.close(); domain?.close(); host?.close();
    }
  },
}));
