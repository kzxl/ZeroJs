// @ts-check

const BLOCKED_PROPS = new Set(['__proto__', 'constructor', 'prototype']);

/** @type {Record<string, (...args: any[]) => any>} */
const BUILTIN_FUNCS = Object.freeze({
  min: (...args) => Math.min(...args),
  max: (...args) => Math.max(...args),
  abs: (x) => Math.abs(x),
  floor: (x) => Math.floor(x),
  ceil: (x) => Math.ceil(x),
  round: (x) => Math.round(x),
  clamp: (x, lo, hi) => Math.min(hi, Math.max(lo, x)),
  sqrt: (x) => Math.sqrt(x),
  pow: (a, b) => a ** b,
  len: (x) => (typeof x === 'string' || Array.isArray(x) ? x.length : 0),
});

export class ExprError extends Error {
  /** @param {string} code @param {string} message @param {number} [position] */
  constructor(code, message, position = -1) {
    super(message);
    this.name = 'ExprError';
    this.code = code;
    this.position = position;
  }
}

/** @typedef {{ type: string, value: any, pos: number }} Token */

/** @param {string} src @returns {Token[]} */
function tokenize(src) {
  /** @type {Token[]} */
  const tokens = [];
  let i = 0;
  const len = src.length;
  while (i < len) {
    const ch = src[i];
    if (/\s/.test(ch)) { i += 1; continue; }
    // Numbers
    if (/[0-9]/.test(ch) || (ch === '.' && i + 1 < len && /[0-9]/.test(src[i + 1]))) {
      const start = i;
      while (i < len && /[0-9]/.test(src[i])) i += 1;
      if (i < len && src[i] === '.') {
        i += 1;
        while (i < len && /[0-9]/.test(src[i])) i += 1;
      }
      if (i < len && (src[i] === 'e' || src[i] === 'E')) {
        i += 1;
        if (i < len && (src[i] === '+' || src[i] === '-')) i += 1;
        while (i < len && /[0-9]/.test(src[i])) i += 1;
      }
      const num = Number(src.slice(start, i));
      if (!Number.isFinite(num)) throw new ExprError('expr.syntax', 'Invalid number literal', start);
      tokens.push({ type: 'num', value: num, pos: start });
      continue;
    }
    // Strings
    if (ch === '"' || ch === "'") {
      const quote = ch;
      const start = i++;
      let out = '';
      while (i < len && src[i] !== quote) {
        if (src[i] === '\\' && i + 1 < len) {
          const esc = src[++i];
          if (esc === 'n') out += '\n';
          else if (esc === 'r') out += '\r';
          else if (esc === 't') out += '\t';
          else out += esc;
        } else {
          out += src[i];
        }
        i += 1;
      }
      if (i >= len) throw new ExprError('expr.syntax', 'Unterminated string literal', start);
      i += 1;
      tokens.push({ type: 'str', value: out, pos: start });
      continue;
    }
    // Identifiers / keywords
    if (/[a-zA-Z_$]/.test(ch)) {
      const start = i;
      while (i < len && /[a-zA-Z0-9_$]/.test(src[i])) i += 1;
      const word = src.slice(start, i);
      if (word === 'true') tokens.push({ type: 'bool', value: true, pos: start });
      else if (word === 'false') tokens.push({ type: 'bool', value: false, pos: start });
      else if (word === 'null') tokens.push({ type: 'null', value: null, pos: start });
      else tokens.push({ type: 'ident', value: word, pos: start });
      continue;
    }
    // Multi-char operators
    const two = src.slice(i, i + 2);
    if (two === '==' || two === '!=' || two === '<=' || two === '>=' || two === '&&' || two === '||' || two === '??' || two === '**') {
      tokens.push({ type: 'op', value: two, pos: i });
      i += 2;
      continue;
    }
    if ('+-*/%<>!().?:,[]'.includes(ch)) {
      tokens.push({ type: ch === '(' || ch === ')' || ch === '.' || ch === '?' || ch === ':' || ch === ',' || ch === '[' || ch === ']' ? ch : 'op', value: ch, pos: i });
      i += 1;
      continue;
    }
    throw new ExprError('expr.syntax', `Unexpected character "${ch}"`, i);
  }
  tokens.push({ type: 'eof', value: null, pos: len });
  return tokens;
}

/** @param {string} op */
function precedence(op) {
  if (op === '||' || op === '??') return 10;
  if (op === '&&') return 20;
  if (op === '==' || op === '!=') return 30;
  if (op === '<' || op === '<=' || op === '>' || op === '>=') return 40;
  if (op === '+' || op === '-') return 50;
  if (op === '*' || op === '/' || op === '%') return 60;
  if (op === '**') return 70;
  return 0;
}

/**
 * Compiles an expression string into a safe AST evaluator (no dynamic code generation).
 * @param {string} source
 * @param {{ maxDepth?: number, maxNodes?: number, maxOps?: number }} [options]
 */
export function compileExpr(source, { maxDepth = 32, maxNodes = 512, maxOps = 10_000 } = {}) {
  if (typeof source !== 'string') throw new ExprError('expr.syntax', 'Expression must be a string', 0);
  const tokens = tokenize(source);
  let cursor = 0;
  let nodes = 0;

  const peek = () => tokens[cursor];
  const consume = () => tokens[cursor++];

  /** @param {any} node */
  function track(node) {
    nodes += 1;
    if (nodes > maxNodes) throw new ExprError('expr.limit', 'Expression exceeds maxNodes limit', node.pos ?? -1);
    return node;
  }

  /** @param {number} depth @returns {any} */
  function parseTernary(depth) {
    if (depth > maxDepth) throw new ExprError('expr.limit', 'Expression exceeds maxDepth limit', peek().pos);
    const cond = parseBinary(0, depth);
    if (peek().type === '?') {
      const pos = consume().pos;
      const cons = parseTernary(depth + 1);
      if (peek().type !== ':') throw new ExprError('expr.syntax', 'Expected ":" in ternary expression', peek().pos);
      consume();
      const alt = parseTernary(depth + 1);
      return track({ kind: 'ternary', cond, cons, alt, pos });
    }
    return cond;
  }

  /** @param {number} minPrec @param {number} depth @returns {any} */
  function parseBinary(minPrec, depth) {
    let left = parseUnary(depth);
    for (;;) {
      const tok = peek();
      if (tok.type !== 'op') break;
      const prec = precedence(tok.value);
      if (prec === 0 || prec < minPrec) break;
      consume();
      const nextMin = tok.value === '**' ? prec : prec + 1; // ** is right-associative
      const right = parseBinary(nextMin, depth + 1);
      left = track({ kind: 'bin', op: tok.value, left, right, pos: tok.pos });
    }
    return left;
  }

  /** @param {number} depth @returns {any} */
  function parseUnary(depth) {
    if (depth > maxDepth) throw new ExprError('expr.limit', 'Expression exceeds maxDepth limit', peek().pos);
    const tok = peek();
    if (tok.type === 'op' && (tok.value === '-' || tok.value === '+' || tok.value === '!')) {
      consume();
      const arg = parseUnary(depth + 1);
      return track({ kind: 'unary', op: tok.value, arg, pos: tok.pos });
    }
    return parsePostfix(depth);
  }

  /** @param {number} depth @returns {any} */
  function parsePostfix(depth) {
    let expr = parsePrimary(depth);
    for (;;) {
      const tok = peek();
      if (tok.type === '.') {
        consume();
        const prop = consume();
        if (prop.type !== 'ident') throw new ExprError('expr.syntax', 'Expected property name after "."', prop.pos);
        if (BLOCKED_PROPS.has(prop.value)) throw new ExprError('expr.forbidden', `Access to "${prop.value}" is forbidden`, prop.pos);
        expr = track({ kind: 'member', obj: expr, prop: prop.value, pos: tok.pos });
      } else if (tok.type === '[') {
        consume();
        const idx = parseTernary(depth + 1);
        if (peek().type !== ']') throw new ExprError('expr.syntax', 'Expected "]"', peek().pos);
        consume();
        expr = track({ kind: 'index', obj: expr, idx, pos: tok.pos });
      } else if (tok.type === '(') {
        if (expr.kind !== 'ident') throw new ExprError('expr.forbidden', 'Only direct whitelisted function calls are allowed', tok.pos);
        consume();
        /** @type {any[]} */
        const args = [];
        if (peek().type !== ')') {
          for (;;) {
            args.push(parseTernary(depth + 1));
            if (peek().type === ',') { consume(); continue; }
            break;
          }
        }
        if (peek().type !== ')') throw new ExprError('expr.syntax', 'Expected ")"', peek().pos);
        consume();
        expr = track({ kind: 'call', name: expr.name, args, pos: tok.pos });
      } else {
        break;
      }
    }
    return expr;
  }

  /** @param {number} depth @returns {any} */
  function parsePrimary(depth) {
    if (depth > maxDepth) throw new ExprError('expr.limit', 'Expression exceeds maxDepth limit', peek().pos);
    const tok = peek();
    if (tok.type === 'num' || tok.type === 'str' || tok.type === 'bool' || tok.type === 'null') {
      consume();
      return track({ kind: 'lit', value: tok.value, pos: tok.pos });
    }
    if (tok.type === 'ident') {
      consume();
      if (BLOCKED_PROPS.has(tok.value)) throw new ExprError('expr.forbidden', `Access to "${tok.value}" is forbidden`, tok.pos);
      return track({ kind: 'ident', name: tok.value, pos: tok.pos });
    }
    if (tok.type === '(') {
      consume();
      const inner = parseTernary(depth + 1);
      if (peek().type !== ')') throw new ExprError('expr.syntax', 'Expected ")"', peek().pos);
      consume();
      return inner;
    }
    if (tok.type === '[') {
      consume();
      /** @type {any[]} */
      const items = [];
      if (peek().type !== ']') {
        for (;;) {
          items.push(parseTernary(depth + 1));
          if (peek().type === ',') { consume(); continue; }
          break;
        }
      }
      if (peek().type !== ']') throw new ExprError('expr.syntax', 'Expected "]"', peek().pos);
      consume();
      return track({ kind: 'array', items, pos: tok.pos });
    }
    throw new ExprError('expr.syntax', `Unexpected token "${tok.value ?? tok.type}"`, tok.pos);
  }

  const ast = parseTernary(0);
  if (peek().type !== 'eof') {
    throw new ExprError('expr.syntax', `Unexpected trailing token "${peek().value ?? peek().type}"`, peek().pos);
  }

  /**
   * Evaluates the compiled AST against a data context and optional custom function whitelist.
   * @param {Record<string, any>} [context]
   * @param {Record<string, (...args: any[]) => any>} [functions]
   * @returns {any}
   */
  function evaluate(context = {}, functions = {}) {
    let ops = 0;
    /** @param {any} node @returns {any} */
    function run(node) {
      ops += 1;
      if (ops > maxOps) throw new ExprError('expr.limit', 'Expression exceeded maxOps execution limit', node.pos ?? -1);
      switch (node.kind) {
        case 'lit':
          return node.value;
        case 'ident':
          return context && Object.hasOwn(context, node.name) ? context[node.name] : undefined;
        case 'array':
          return node.items.map(run);
        case 'unary': {
          const v = run(node.arg);
          if (node.op === '-') return -v;
          if (node.op === '+') return +v;
          return !v;
        }
        case 'bin': {
          const op = node.op;
          if (op === '&&') { const l = run(node.left); return l ? run(node.right) : l; }
          if (op === '||') { const l = run(node.left); return l ? l : run(node.right); }
          if (op === '??') { const l = run(node.left); return l !== null && l !== undefined ? l : run(node.right); }
          const l = run(node.left);
          const r = run(node.right);
          if (op === '+') return l + r;
          if (op === '-') return l - r;
          if (op === '*') return l * r;
          if (op === '/') return l / r;
          if (op === '%') return l % r;
          if (op === '**') return l ** r;
          if (op === '==') return l === r;
          if (op === '!=') return l !== r;
          if (op === '<') return l < r;
          if (op === '<=') return l <= r;
          if (op === '>') return l > r;
          if (op === '>=') return l >= r;
          throw new ExprError('expr.syntax', `Unknown operator: ${op}`, node.pos);
        }
        case 'ternary':
          return run(node.cond) ? run(node.cons) : run(node.alt);
        case 'member': {
          const target = run(node.obj);
          if (target === null || target === undefined || typeof target !== 'object') return undefined;
          return Object.hasOwn(target, node.prop) ? target[node.prop] : undefined;
        }
        case 'index': {
          const target = run(node.obj);
          const key = run(node.idx);
          if (target === null || target === undefined || typeof target !== 'object') return undefined;
          if (typeof key === 'string' && BLOCKED_PROPS.has(key)) {
            throw new ExprError('expr.forbidden', `Access to "${key}" is forbidden`, node.pos);
          }
          return Object.hasOwn(target, key) ? target[key] : undefined;
        }
        case 'call': {
          const fn = functions && Object.hasOwn(functions, node.name)
            ? functions[node.name]
            : Object.hasOwn(BUILTIN_FUNCS, node.name)
              ? BUILTIN_FUNCS[node.name]
              : null;
          if (typeof fn !== 'function') {
            throw new ExprError('expr.unknown_fn', `Unknown function "${node.name}"`, node.pos);
          }
          return fn(...node.args.map(run));
        }
        default:
          throw new ExprError('expr.internal', `Unknown AST node: ${node.kind}`, node.pos);
      }
    }
    return run(ast);
  }

  return { source, evaluate };
}

/**
 * One-shot compile and evaluate a safe expression (no dynamic code generation).
 * @param {string} source
 * @param {Record<string, any>} [context]
 * @param {{ functions?: Record<string, (...args: any[]) => any>, maxDepth?: number, maxNodes?: number, maxOps?: number }} [options]
 * @returns {any}
 */
export function evalExpr(source, context = {}, options = {}) {
  const { functions, maxDepth, maxNodes, maxOps } = options;
  return compileExpr(source, { maxDepth, maxNodes, maxOps }).evaluate(context, functions);
}
