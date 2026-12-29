export interface BackoffOptions { baseMs?:number; maxMs?:number; factor?:number; jitter?:number; rng?:()=>number }
export function calculateBackoff(attempt:number, options?:BackoffOptions):number;
export function sleep(ms:number, signal?:AbortSignal):Promise<void>;
export function withTimeout<T>(fnOrPromise:((signal?:AbortSignal)=>T|Promise<T>)|T|Promise<T>, ms:number, options?:{signal?:AbortSignal;message?:string}):Promise<T>;
export function retry<T>(fn:(attempt:number,signal?:AbortSignal)=>T|Promise<T>, options?:BackoffOptions & {attempts?:number;signal?:AbortSignal;shouldRetry?:(error:unknown,attempt:number)=>boolean;onRetry?:(error:unknown,attempt:number)=>void;sleep?:(ms:number,signal?:AbortSignal)=>Promise<void>}):Promise<T>;
export type CircuitState='closed'|'open'|'half-open';
export class CircuitBreaker { constructor(options?:{failureThreshold?:number;resetTimeoutMs?:number;halfOpenSuccesses?:number;now?:()=>number}); readonly state:CircuitState; canExecute():boolean; execute<T>(fn:()=>T|Promise<T>):Promise<T>; recordSuccess():void;recordFailure():void;reset():void;stats():{state:CircuitState;failures:number;successes:number;totalCalls:number;totalFailures:number;rejected:number} }
export class TokenBucket { constructor(options:{capacity:number;refillPerSec:number;initialTokens?:number;now?:()=>number});tryTake(tokens?:number):boolean;waitTimeMs(tokens?:number):number;available():number;reset():void }
