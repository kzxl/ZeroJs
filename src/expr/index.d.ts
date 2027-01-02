export class ExprError extends Error {
  constructor(code: string, message: string, position?: number);
  readonly name: 'ExprError';
  readonly code: string;
  readonly position: number;
}
export interface CompileExprOptions {
  maxDepth?: number;
  maxNodes?: number;
  maxOps?: number;
}
export type ExprFunctionMap = Record<string, (...args: any[]) => any>;
export interface CompiledExpr {
  readonly source: string;
  evaluate(context?: Record<string, any>, functions?: ExprFunctionMap): any;
}
export function compileExpr(source: string, options?: CompileExprOptions): CompiledExpr;
export function evalExpr(
  source: string,
  context?: Record<string, any>,
  options?: CompileExprOptions & { functions?: ExprFunctionMap },
): any;
