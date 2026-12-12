export type Data = null | boolean | number | string | readonly Data[] | {readonly [key:string]:Data};
export interface Definition {readonly version:1; readonly id:string; readonly revision:string}
export interface Geometry {readonly purpose:string; readonly rect:{left:number;right:number;top:number;bottom:number}}
export interface ActionDefinition extends Definition {readonly kind:'action';readonly playback:'once'|'loop'|'hold'|'freeze-first';readonly frames:readonly {durationMs:number|null;geometry:readonly Geometry[]}[]}
export interface BodyDefinition extends Definition {readonly kind:'body';readonly actions:readonly string[];readonly movement:Data;readonly geometry:readonly Geometry[]}
export interface MobTemplateDefinition extends Definition {readonly kind:'mob-template';readonly body:string;readonly skills:readonly string[];readonly bindings:readonly {slot:string;skill:string;revision:string;action:string}[]}
export interface SlotDefinition {readonly id:string;readonly template:string;readonly placement:Data}
export interface MapDefinition extends Definition {readonly kind:'map';readonly slots:readonly SlotDefinition[];readonly geometry:Data;readonly movement:Data;readonly dynamicSlots:boolean}
export declare const CONTRACT_VERSION:1;
export declare class ContractError extends TypeError {readonly code:string}
export declare function defineAction(input:Omit<ActionDefinition,'kind'|'frames'> & {frames:readonly {durationMs:number|null;geometry?:readonly Geometry[]}[]}):ActionDefinition;
export declare function defineBody(input:Omit<BodyDefinition,'kind'|'movement'|'geometry'> & {movement?:Data;geometry?:readonly Geometry[]}):BodyDefinition;
export declare function defineMap(input:Omit<MapDefinition,'kind'|'geometry'|'movement'|'dynamicSlots'> & {geometry?:Data;movement?:Data;dynamicSlots?:boolean}):MapDefinition;
export declare function defineMobTemplate(input:Omit<MobTemplateDefinition,'kind'|'bindings'> & {bindings?:MobTemplateDefinition['bindings']}):MobTemplateDefinition;
export declare function defineGeometry(input:Geometry):Geometry;
export interface RegistryOptions {capabilities?:readonly string[];dependency?:(id:string)=>boolean}
export interface PlayerSkill extends Definition {readonly action:string;readonly nodes:readonly {atMs:number;operation:string}[];readonly requires?:readonly string[];readonly dependencies?:readonly string[]}
export interface MobSkill extends Definition {readonly family:string;readonly events:readonly {atMs:number;operation:string}[];readonly requires?:readonly string[];readonly dependencies?:readonly string[]}
export declare class PlayerSkillRegistry {constructor(options?:RegistryOptions);register(input:PlayerSkill):PlayerSkill;get(id:string,revision?:string):PlayerSkill;has(id:string,revision?:string):boolean}
export declare class MobSkillRegistry {constructor(options?:RegistryOptions);register(input:MobSkill):MobSkill;get(id:string,revision?:string):MobSkill;has(id:string,revision?:string):boolean}
export interface Candidate<R=unknown> {readonly result?:R;assertCurrent():void;publish(callback?:()=>void):unknown;commit():unknown}
export interface LifeTarget {readonly map:string;readonly slot:string;readonly life:string}
export declare class Population {
  constructor(definition:MapDefinition,instance:string);readonly definition:MapDefinition;
  inspect():Data;resolve(target:LifeTarget):Data;
  prepareSpawn(slot:string,create:(definition:SlotDefinition,target:LifeTarget)=>Data):Candidate<LifeTarget>;
  prepareLife(target:LifeTarget,life:'dying'|'retired'):Candidate<LifeTarget>;
  prepareSlot(definition:SlotDefinition|{id:string},remove?:boolean):Candidate<string>;
  snapshot():Data;static restore(definition:MapDefinition,snapshot:Data):Population;close():void;
}
export declare class Actor {readonly revision:number;query():Data;install(state:object):void;prepare(state:object):{assertCurrent():void;install():void};close():void}
export interface BusinessResult {readonly status:'applied'|'noop'|'miss'|'rejected'|'cancelled'|'error';readonly facts:readonly {id:string;[key:string]:Data}[];readonly reactions:readonly Data[];readonly reason:Data}
export declare function businessResult(input:Partial<BusinessResult>&Pick<BusinessResult,'status'>):BusinessResult;
export declare function prepareBusiness(map:{prepare(work:(draft:any)=>BusinessResult):Candidate<BusinessResult>},occurrence:{id:string;[key:string]:Data},resolve:(draft:any,input:Data)=>BusinessResult):Candidate<BusinessResult>;
export interface PublicAvatar {readonly id:string;readonly movement:Data;readonly body:Data}
export interface TransferCandidate {readonly cacheResult?:Data;publish(callback:()=>void):unknown;cancel?():void}
export interface PublicHost {
  readonly version:1;readonly avatar:PublicAvatar;query():Data;input(request:Data):unknown;
  prepareTicks(count:number,options?:object):Candidate<BusinessResult> & {readonly executed:number;readonly portalDecision:Data};
  prepareTransfer(request:Data,options?:{now?:number;signal?:AbortSignal}):TransferCandidate|Promise<TransferCandidate>;cancel():void;close():void;
}
export declare function createHost(options:{definition:{version:1};adapter:{version:1;create(definition:any,initial:any):object};initial?:unknown}):PublicHost;
/** Trusted integration coordinator. Raw Map driver adapters are not application query handles. */
export declare class Handler {
  constructor(options:{avatarId:string});readonly avatar:PublicAvatar;readonly actor:Actor;readonly closed:boolean;
  movement:any;maps:any;combat:any;readonly map:any;readonly currentMap:any;readonly transfers:any;
  createMovement(input:any):any;stepMovement(...args:any[]):any;
  prepareAvatarQueries(map:any,providers:object):any;prepareAvatarWrites(map:any,providers:object):any;
  withAvatarWrites(providers:object,work:(writes:any)=>any):any;prepareArrival(map:any,movement:any):any;close(now?:number):void;
}

export declare class Avatar implements PublicAvatar {private constructor();readonly id:string;readonly movement:Data;readonly body:Data;readonly residency:unknown;}
export declare function createMovementStateForMap(input:any):any;
export declare function stepMovementForMap(...args:any[]):any;
export declare const BUSINESS_TICK_MS:number;
export declare function createMapRuntimeRegistry(adapter:any):(runtime:any)=>any;
export declare function createPhaseDriver(adapter:any):(...args:any[])=>any;
export declare function prepareHandoff(adapter:{assertCurrent():void;publish():void;install:(()=>void)[]}):{commit():void};
export declare function createActorQueries(...args:any[]):any;
export declare function createActorWrites(...args:any[]):any;
export declare function advanceActionState(...args:any[]):any;
export declare function actionDuration(action:{frames:readonly {durationMs:number}[]}):number;
export declare function executionNodeDue(...args:any[]):boolean;
export declare function prepareExecutionResult(...args:any[]):any;
export declare function advanceExecution(state:any,map:any,input:any,ports:{stale():boolean;validate(update:(time:number,sequence:number)=>void):void;resolve(frame:any):any;finish(state:any,reason?:string):any;own(state:any,context:any):any;result(...args:any[]):any;context:any;definition:any;errorCode:string}):any;
export declare const TickDriver:any, MapLifecycle:any, CommittedState:any, PreparationLifetime:any, AvatarResidency:any;
