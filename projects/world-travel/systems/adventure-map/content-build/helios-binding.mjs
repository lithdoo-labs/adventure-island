import {avatarSortKey} from '../../../../../src/content/map/depth.mjs';
import {reactorDrawable} from '../../../../../src/presentation/projection/map-adapter/reactor.mjs';
import {exploration} from '../transport/helios-elevator.mjs';

/** Station doors stand just behind the player on the corresponding source foothold group. */
export function bindHeliosStation(template,mapId,timing=exploration) {
  const instance=template.instances.find(p => p.mapId === mapId);
  if (!instance) return {};
  const group = {'222020100':24, '222020200':2}[mapId];
  if (!group || template.templateId !== '2208004') throw new TypeError('Unknown Helios station');
  const options={sortKey:avatarSortKey(3,group)-1,sourceOrder:0,state:1};
  return {reactors:[reactorDrawable(template,instance,options)],
    elevator:Object.freeze({key:instance.key,graph:template.graph,timing})};
}
