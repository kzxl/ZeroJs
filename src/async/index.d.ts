export function createDeferred<T=void>():{promise:Promise<T>;resolve:(value:T|PromiseLike<T>)=>void;reject:(reason?:unknown)=>void};
export class Semaphore{constructor(maxConcurrency:number);readonly available:number;readonly pending:number;acquire(signal?:AbortSignal):Promise<()=>void>;release():void;run<T>(fn:()=>T|Promise<T>,signal?:AbortSignal):Promise<T>}
export function mapConcurrent<T,R>(items:readonly T[],limit:number,fn:(item:T,index:number,signal:AbortSignal)=>R|Promise<R>,options?:{signal?:AbortSignal}):Promise<R[]>;
export class SingleFlight<K=unknown>{readonly size:number;has(key:K):boolean;do<T>(key:K,fn:()=>T|Promise<T>):Promise<T>}
export class KeyedMutex<K=unknown>{readonly size:number;isLocked(key:K):boolean;run<T>(key:K,fn:()=>T|Promise<T>):Promise<T>}
export type Debounced<F extends(...args:any[])=>any>=((...args:Parameters<F>)=>ReturnType<F>|undefined)&{cancel():void;flush():ReturnType<F>|undefined};
export function debounce<F extends(...args:any[])=>any>(fn:F,waitMs:number,options?:{leading?:boolean;trailing?:boolean}):Debounced<F>;
export function throttle<F extends(...args:any[])=>any>(fn:F,waitMs:number,options?:{leading?:boolean;trailing?:boolean;now?:()=>number}):((...args:Parameters<F>)=>void)&{cancel():void};
