/** Original arrival rules on admitted logical plans. No Render tree, camera,
 * content loading, destination selection or publication side effects.
 */
import {buildArrivalMovementState,portalTravelFieldPatch} from './portal-arrival.mjs';
import {passengerArrival} from '../../transport/helios-elevator.mjs';
function arrival({sourcePlan,targetPlan,fieldState,movementState,sourcePortal,targetPortal,travelToken,sceneEpoch,crossMap},
  movement=buildArrivalMovementState(targetPortal,targetPlan.footholdCollisionPlan,
    {facing:movementState.facing,mapEnvironment:targetPlan.mapEnvironment})) {
  return Object.freeze({crossMap,movementState:movement,sceneEpoch,
    fieldState:portalTravelFieldPatch(fieldState,movement,{
      ...passengerArrival(sourcePortal),
      phase:'committed',activeToken:travelToken,lastEdge:`${sourcePlan.mapId}:${sourcePortal.name}`,
      targetEdge:`${targetPlan.mapId}:${targetPortal.name}`,crossMap,...(crossMap?{sceneEpoch}:{}),
    })});
}
export function planSameMapPortalArrival({activePlan,fieldState,...rest}) {
  return arrival({...rest,sourcePlan:activePlan,targetPlan:activePlan,fieldState,
    sceneEpoch:fieldState.portalTravel?.sceneEpoch??0,crossMap:false});
}
export function planCrossMapPortalArrival({sourcePlan,targetPlan,nextSceneEpoch,...rest},movement) {
  return Object.freeze({...arrival({...rest,sourcePlan,targetPlan,
    fieldState:Object.freeze({...targetPlan.fieldState,mapId:targetPlan.mapId}),
    sceneEpoch:nextSceneEpoch,crossMap:true},movement),ok:true,activePlan:targetPlan});
}
