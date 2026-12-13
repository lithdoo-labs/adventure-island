/** Isolated scene owner. Components and adjacent maps use the same decoded image service. */
import { preflightRenderResources } from '../../../../src/presentation/components/ms-field/src/render-preparation.mjs';
import { getRenderResourceService } from '../../../../src/presentation/components/ms-field/src/render-resource-service.mjs';
import { permittedMobSkillImage } from '../../../../src/presentation/components/ms-skill-visual/src/mob-skill-permissions.mjs';

export function createSkillSceneResources(client) {
  const service = getRenderResourceService(client);
  let active = null, pending = null, closed = false;
  function release(ticket) {
    for (const lease of ticket?.leases ?? []) lease.release();
    if (ticket) ticket.leases.length = 0;
  }
  return {
    get activeStamp() { return active?.stamp ?? null; },
    async prepare(map) {
      if (closed || map.formatVersion !== 5 || map.skillPolicyId !== 'm86-reference-skills-v2') throw Error('invalid skill scene');
      const declarations = map.preparedImages.map(({width,height,...resource}) => ({width,height,resource}));
      if (declarations.some(d => d.resource.namespace !== 'resource.Mob' && !permittedMobSkillImage(d))) {
        throw Error('unapproved skill scene resource');
      }
      const budget = preflightRenderResources(declarations,16*1024*1024);
      if (budget.images !== declarations.length || budget.images > 256) throw Error('invalid skill scene image count');
      release(pending);
      const ticket = { stamp:map.compatibilityStamp, leases:[] };
      pending = ticket;
      try {
        await Promise.all(declarations.map(async ({resource,width,height}) => {
          const lease = service.acquire(resource,{width,height,exactSize:true,mime:'image/png'});
          ticket.leases.push(lease);
          await lease.ready;
        }));
        if (pending !== ticket) throw Error('stale skill scene preparation');
        release(active);
        active = ticket; pending = null;
        return budget;
      } catch (error) {
        release(ticket);
        if (pending === ticket) pending = null;
        throw error;
      }
    },
    close() {
      closed = true;
      release(pending); release(active); pending = active = null;
    },
  };
}
