import { sceneEventFromOwnerPublication } from '../presentation/scene-presentation-gate.mjs';

export const HANDOFF_CHANNEL = 'adventure.skill-handoff';

// Keep the current map authoritative while its replacement manifest prepares.
export const skillHandoff = {
  async prepare(scope, open, signal) {
    const token = crypto.randomUUID();
    let finish;
    const ready = new Promise(resolve => {finish = resolve;});
    const subscription = await scope.events.subscribe([HANDOFF_CHANNEL], event => {
      const owner = sceneEventFromOwnerPublication(event);
      if (owner?.channel !== HANDOFF_CHANNEL || owner.name !== 'skill.handoff' ||
          owner.source.targetKey !== 'player:adventure:skill-resources' || owner.data?.token !== token) return;
      if (owner.data.state === 'ready') finish(true);
      else if (owner.data.state === 'error') finish(false);
    });
    const abort = () => finish(false);
    signal.addEventListener('abort',abort,{once:true});
    const timer = setTimeout(abort,30_000);
    subscription.closed.then(abort,abort);
    let domain;
    try {
      if (signal.aborted) return null;
      domain = open(token);
      if (await ready && !signal.aborted) return domain;
      domain.close();
      return null;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort',abort);
      subscription.close();
    }
  },
};
