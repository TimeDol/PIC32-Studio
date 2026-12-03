/*
 * Mini moteur FreeMarker (sous-ensemble utilisé par les templates MPLAB Harmony v2).
 * Supporte : ${...}, <#if>/<#elseif>/<#else>, <#list>/<#sep>/<#break>, <#assign>/<#local>/<#global>,
 * <#macro>/<@appel/>/<#return>, <#include>, <#lt>/<#rt>/<#t>/<#nt>, commentaires <#-- -->,
 * built-ins courants (?has_content, ?number, ?upper_case, ?matches, ?interpret, ?eval, ...).
 * Le suppression d'espaces des lignes ne contenant que des balises suit les règles FreeMarker.
 */

export type Loader = (absPath: string) => string | undefined;

/* ------------------------------------------------------------------ valeurs */
export const UNDEF: unique symbol = Symbol('undef');
type Undef = typeof UNDEF;

interface MacroValue { kind: 'macro'; name: string; params: { name: string; def?: Expr }[]; body: Node[]; tpl: Template; catchAll?: string }
interface MatchValue { kind: 'match'; ok: boolean; groups: string[] }
type Value = string | number | boolean | Value[] | { [k: string]: Value } | MacroValue | MatchValue | Undef | null;

/* ------------------------------------------------------------------ AST */
type Expr =
  | { t: 'lit'; v: Value }
  | { t: 'istr'; src: string }
  | { t: 'id'; name: string }
  | { t: 'special'; name: string }
  | { t: 'un'; op: string; e: Expr }
  | { t: 'bin'; op: string; a: Expr; b: Expr }
  | { t: 'range'; a: Expr; b?: Expr; excl: boolean }
  | { t: 'dot'; e: Expr; name: string }
  | { t: 'idx'; e: Expr; i: Expr }
  | { t: 'bi'; e: Expr; name: string; args?: Expr[] }
  | { t: 'call'; e: Expr; args: Expr[] }
  | { t: 'exists'; e: Expr }
  | { t: 'dflt'; e: Expr; d?: Expr }
  | { t: 'seq'; items: Expr[] }
  | { t: 'hash'; items: [Expr, Expr][] };

type Node =
  | { n: 'text'; s: string }
  | { n: 'interp'; e: Expr; line: number }
  | { n: 'if'; branches: { cond?: Expr; body: Node[] }[]; line: number }
  | { n: 'list'; seq: Expr; v: string; body: Node[]; sep?: Node[]; els?: Node[]; line: number }
  | { n: 'sep' }
  | { n: 'break' }
  | { n: 'assign'; scope: 'ns' | 'local' | 'global'; pairs: [string, Expr][]; capture?: { name: string; body: Node[] }; line: number }
  | { n: 'macro'; name: string; params: { name: string; def?: Expr }[]; body: Node[]; catchAll?: string }
  | { n: 'callm'; target: Expr; named: [string, Expr][]; pos: Expr[]; line: number }
  | { n: 'include'; path: Expr; line: number }
  | { n: 'return' }
  | { n: 'stop' }
  | { n: 'noop' };

export interface Template { path: string; nodes: Node[]; macros: Extract<Node, { n: 'macro' }>[] }

class ReturnSignal { }
class BreakSignal { }

export class FtlError extends Error {
  constructor(msg: string, public tplPath?: string, public line?: number) {
    super(tplPath ? `${tplPath}${line ? ':' + line : ''}: ${msg}` : msg);
  }
}

/* ------------------------------------------------------------------ lexer d'expressions */
interface Tok { k: 'str' | 'num' | 'id' | 'op' | 'special' | 'eof'; v: string; raw?: boolean; interp?: boolean }

function lexExpr(src: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  const ops = ['..<', '..!', '..*', '??', '==', '!=', '<=', '>=', '&&', '||', '..', '+', '-', '*', '/', '%', '!', '=', '<', '>', '(', ')', '[', ']', '{', '}', ',', ':', '.', '?', ';'];
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === 'r' && (src[i + 1] === '"' || src[i + 1] === "'")) {
      const q = src[i + 1]; let j = i + 2; let s = '';
      while (j < src.length && src[j] !== q) { s += src[j]; j++; }
      toks.push({ k: 'str', v: s, raw: true }); i = j + 1; continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1; let s = '';
      while (j < src.length && src[j] !== c) {
        if (src[j] === '\\' && j + 1 < src.length) {
          const e = src[j + 1];
          s += e === 'n' ? '\n' : e === 't' ? '\t' : e === 'r' ? '\r' : e;
          j += 2; continue;
        }
        s += src[j]; j++;
      }
      toks.push({ k: 'str', v: s, interp: s.includes('${') }); i = j + 1; continue;
    }
    if (/[0-9]/.test(c)) {
      let j = i; while (j < src.length && /[0-9]/.test(src[j])) j++;
      if (src[j] === '.' && /[0-9]/.test(src[j + 1] || '')) { j++; while (j < src.length && /[0-9]/.test(src[j])) j++; }
      toks.push({ k: 'num', v: src.slice(i, j) }); i = j; continue;
    }
    if (/[A-Za-z_$@]/.test(c)) {
      let j = i; while (j < src.length && /[A-Za-z0-9_$@]/.test(src[j])) j++;
      toks.push({ k: 'id', v: src.slice(i, j) }); i = j; continue;
    }
    if (c === '.' && /[A-Za-z_]/.test(src[i + 1] || '') && (toks.length === 0 || (toks[toks.length - 1].k === 'op' && ![')', ']'].includes(toks[toks.length - 1].v)))) {
      let j = i + 1; while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j++;
      toks.push({ k: 'special', v: src.slice(i + 1, j) }); i = j; continue;
    }
    let m = '';
    for (const o of ops) if (src.startsWith(o, i)) { m = o; break; }
    if (!m) throw new FtlError(`Caractère inattendu '${c}' dans l'expression: ${src}`);
    toks.push({ k: 'op', v: m }); i += m.length;
  }
  toks.push({ k: 'eof', v: '' });
  return toks;
}

/* ------------------------------------------------------------------ parseur d'expressions */
class ExprParser {
  p = 0;
  constructor(public toks: Tok[]) { }
  peek(o = 0) { return this.toks[this.p + o]; }
  next() { return this.toks[this.p++]; }
  isOp(v: string, o = 0) { const t = this.peek(o); return t.k === 'op' && t.v === v; }
  isId(v: string) { const t = this.peek(); return t.k === 'id' && t.v === v; }
  expect(v: string) { const t = this.next(); if (t.k !== 'op' || t.v !== v) throw new FtlError(`'${v}' attendu, trouvé '${t.v}'`); }
  atEnd() { return this.peek().k === 'eof'; }

  parse(): Expr { return this.or(); }
  or(): Expr { let a = this.and(); while (this.isOp('||')) { this.next(); a = { t: 'bin', op: '||', a, b: this.and() }; } return a; }
  and(): Expr { let a = this.eq(); while (this.isOp('&&')) { this.next(); a = { t: 'bin', op: '&&', a, b: this.eq() }; } return a; }
  eq(): Expr {
    let a = this.rel();
    while (this.isOp('==') || this.isOp('!=') || this.isOp('=')) {
      const op = this.next().v; a = { t: 'bin', op: op === '=' ? '==' : op, a, b: this.rel() };
    }
    return a;
  }
  rel(): Expr {
    let a = this.range();
    for (; ;) {
      const t = this.peek();
      let op: string | undefined;
      if (t.k === 'op' && ['<', '>', '<=', '>='].includes(t.v)) op = t.v;
      else if (t.k === 'id' && ['lt', 'lte', 'gt', 'gte'].includes(t.v)) op = { lt: '<', lte: '<=', gt: '>', gte: '>=' }[t.v];
      if (!op) break;
      this.next(); a = { t: 'bin', op, a, b: this.range() };
    }
    return a;
  }
  range(): Expr {
    const a = this.add();
    if (this.isOp('..') || this.isOp('..<') || this.isOp('..!') || this.isOp('..*')) {
      const op = this.next().v;
      const t = this.peek();
      const endless = t.k === 'eof' || (t.k === 'op' && [')', ']', ',', '}'].includes(t.v));
      if (endless) return { t: 'range', a, excl: false };
      return { t: 'range', a, b: this.add(), excl: op !== '..' };
    }
    return a;
  }
  add(): Expr {
    let a = this.mul();
    while (this.isOp('+') || this.isOp('-')) { const op = this.next().v; a = { t: 'bin', op, a, b: this.mul() }; }
    return a;
  }
  mul(): Expr {
    let a = this.unary();
    while (this.isOp('*') || this.isOp('/') || this.isOp('%')) { const op = this.next().v; a = { t: 'bin', op, a, b: this.unary() }; }
    return a;
  }
  unary(): Expr {
    if (this.isOp('!')) { this.next(); return { t: 'un', op: '!', e: this.unary() }; }
    if (this.isOp('-')) { this.next(); return { t: 'un', op: '-', e: this.unary() }; }
    if (this.isOp('+')) { this.next(); return this.unary(); }
    return this.postfix();
  }
  postfix(): Expr {
    let e = this.primary();
    for (; ;) {
      if (this.isOp('.')) { this.next(); const t = this.next(); e = { t: 'dot', e, name: t.v }; continue; }
      if (this.isOp('[')) { this.next(); const i = this.parse(); this.expect(']'); e = { t: 'idx', e, i }; continue; }
      if (this.isOp('(')) {
        this.next(); const args: Expr[] = [];
        if (!this.isOp(')')) { do { args.push(this.parse()); } while (this.isOp(',') && this.next()); }
        this.expect(')'); e = { t: 'call', e, args }; continue;
      }
      if (this.isOp('??')) { this.next(); e = { t: 'exists', e }; continue; }
      if (this.isOp('?')) {
        this.next(); const name = this.next().v;
        let args: Expr[] | undefined;
        if (this.isOp('(')) {
          this.next(); args = [];
          if (!this.isOp(')')) { do { args.push(this.parse()); } while (this.isOp(',') && this.next()); }
          this.expect(')');
        }
        e = { t: 'bi', e, name, args }; continue;
      }
      if (this.isOp('!') && !this.isOp('=', 1)) {
        this.next();
        const t = this.peek();
        const startsPrimary = t.k === 'str' || t.k === 'num' || (t.k === 'id' && !['lt', 'lte', 'gt', 'gte'].includes(t.v)) || t.k === 'special' || (t.k === 'op' && ['(', '['].includes(t.v));
        e = { t: 'dflt', e, d: startsPrimary ? this.primary() : undefined }; continue;
      }
      break;
    }
    return e;
  }
  primary(): Expr {
    const t = this.next();
    if (t.k === 'str') return t.interp ? { t: 'istr', src: t.v } : { t: 'lit', v: t.v };
    if (t.k === 'num') return { t: 'lit', v: Number(t.v) };
    if (t.k === 'special') return { t: 'special', name: t.v };
    if (t.k === 'id') {
      if (t.v === 'true') return { t: 'lit', v: true };
      if (t.v === 'false') return { t: 'lit', v: false };
      return { t: 'id', name: t.v };
    }
    if (t.k === 'op' && t.v === '(') { const e = this.parse(); this.expect(')'); return e; }
    if (t.k === 'op' && t.v === '[') {
      const items: Expr[] = [];
      if (!this.isOp(']')) { do { items.push(this.parse()); } while (this.isOp(',') && this.next()); }
      this.expect(']'); return { t: 'seq', items };
    }
    if (t.k === 'op' && t.v === '{') {
      const items: [Expr, Expr][] = [];
      if (!this.isOp('}')) { do { const k = this.parse(); this.expect(':'); items.push([k, this.parse()]); } while (this.isOp(',') && this.next()); }
      this.expect('}'); return { t: 'hash', items };
    }
    throw new FtlError(`Expression invalide près de '${t.v}'`);
  }
}

export function parseExpr(src: string): Expr {
  const p = new ExprParser(lexExpr(src));
  const e = p.parse();
  if (!p.atEnd()) throw new FtlError(`Fin d'expression inattendue: '${p.peek().v}' dans ${src}`);
  return e;
}

/* ------------------------------------------------------------------ scanner de template */
interface RawTag { kind: 'dir' | 'end' | 'call' | 'callend' | 'comment' | 'interp'; name: string; params: string; selfClose: boolean; start: number; end: number }

/** Trouve la fin d'une balise en respectant chaînes et parenthèses. Retourne l'index juste après '>'. */
function scanTagEnd(src: string, i: number): number {
  let depth = 0; let q: string | null = null;
  for (; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === '\\') { i++; continue; } if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; continue; }
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') depth--;
    else if (c === '>' && depth <= 0) return i + 1;
  }
  throw new FtlError('Balise non terminée');
}
function scanInterpEnd(src: string, i: number): number {
  let depth = 1; let q: string | null = null;
  for (; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === '\\') { i++; continue; } if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return i + 1; }
  }
  throw new FtlError('Interpolation non terminée');
}

function scanTags(src: string): RawTag[] {
  const tags: RawTag[] = [];
  let i = 0;
  while (i < src.length) {
    const lt = src.indexOf('<', i); const dl = src.indexOf('${', i);
    let k = -1;
    if (lt < 0 && dl < 0) break;
    if (dl >= 0 && (lt < 0 || dl < lt)) k = dl; else k = lt;
    if (k === dl && dl >= 0 && (lt < 0 || dl < lt)) {
      const e = scanInterpEnd(src, dl + 2);
      tags.push({ kind: 'interp', name: '', params: src.slice(dl + 2, e - 1), selfClose: false, start: dl, end: e });
      i = e; continue;
    }
    if (src.startsWith('<#--', k)) {
      const e = src.indexOf('-->', k + 4); const end = e < 0 ? src.length : e + 3;
      tags.push({ kind: 'comment', name: '', params: '', selfClose: false, start: k, end }); i = end; continue;
    }
    const m = /^<(\/?)([#@])([A-Za-z_][A-Za-z0-9_.]*)?/.exec(src.slice(k, k + 80));
    if (m && (m[3] || (m[1] && m[2] === '@'))) {
      const isEnd = m[1] === '/'; const kindCh = m[2]; const name = m[3] || '';
      const end = scanTagEnd(src, k + m[0].length);
      let inner = src.slice(k + m[0].length, end - 1);
      let selfClose = false;
      if (inner.trimEnd().endsWith('/')) { selfClose = true; inner = inner.trimEnd().slice(0, -1); }
      const kind = kindCh === '#' ? (isEnd ? 'end' : 'dir') : (isEnd ? 'callend' : 'call');
      tags.push({ kind, name, params: inner.trim(), selfClose, start: k, end });
      i = end; continue;
    }
    i = k + 1;
  }
  return tags;
}

/** Découpe "a=1 b=\"x\" c=d" en paires nommées, ou paramètres positionnels. */
function splitArgs(params: string): { named: [string, Expr][]; pos: Expr[] } {
  const named: [string, Expr][] = []; const pos: Expr[] = [];
  const toks = lexExpr(params);
  const p = new ExprParser(toks);
  const isNamedAt = (k: number) => toks[k].k === 'id' && toks[k + 1] && toks[k + 1].k === 'op' && toks[k + 1].v === '=';
  while (!p.atEnd()) {
    if (isNamedAt(p.p)) { const name = p.next().v; p.next(); named.push([name, p.parse()]); }
    else pos.push(p.parse());
    if (p.isOp(',')) p.next();
  }
  return { named, pos };
}

/* ------------------------------------------------------------------ arbre de syntaxe "FreeMarker" + nettoyage des espaces
 * Reproduit fidèlement TextBlock.postParseCleanup de FreeMarker 2.3.23 (version embarquée par MHC). */
type PType = 'root' | 'text' | 'interp' | 'if' | 'cond' | 'list' | 'listelse' | 'sep' | 'assign' | 'macro' | 'call' | 'include' | 'return' | 'break' | 'stop' | 'comment' | 'trim' | 'other';
interface PNode {
  type: PType; parent?: PNode; children: PNode[];
  bl: number; bc: number; el: number; ec: number;
  text?: string; trimL?: boolean; trimR?: boolean; nonOut?: boolean; leafy?: boolean;
  data?: any;
}

const isWs = (c: string | undefined) => c !== undefined && /\s/.test(c);
const trimmable = (s: string) => { for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) > 32) return false; return true; };
const firstNL = (s: string) => { for (let i = 0; i < s.length; i++) if (s[i] === '\n' || s[i] === '\r') return i; return -1; };
const lastNL = (s: string) => { for (let i = s.length - 1; i >= 0; i--) if (s[i] === '\n' || s[i] === '\r') return i; return -1; };

function sib(n: PNode, d: number): PNode | undefined { const p = n.parent; if (!p) return undefined; const i = p.children.indexOf(n); return p.children[i + d]; }
function firstLeaf(n: PNode): PNode { while (n.children.length && !n.leafy) n = n.children[0]; return n; }
function lastLeaf(n: PNode): PNode { while (n.children.length && !n.leafy) n = n.children[n.children.length - 1]; return n; }
function nextTerm(n: PNode): PNode | undefined { const s = sib(n, 1); if (s) return firstLeaf(s); return n.parent ? nextTerm(n.parent) : undefined; }
function prevTerm(n: PNode): PNode | undefined { const s = sib(n, -1); if (s) return lastLeaf(s); return n.parent ? prevTerm(n.parent) : undefined; }
function nonOut(n: PNode | undefined) { return !!n && !!n.nonOut; }
function ignorable(n: PNode): boolean {
  if (n.type === 'trim') return true;
  if (n.type !== 'text') return false;
  const t = n.text!;
  if (t.length === 0) return true;
  if (!trimmable(t)) return false;
  const atTop = !n.parent?.parent;
  const prev = sib(n, -1), next = sib(n, 1);
  return ((!prev && atTop) || nonOut(prev)) && ((!next && atTop) || nonOut(next));
}
function heedsTrailing(n: PNode): boolean {
  if (n.type === 'interp') return true;
  if (n.type !== 'text' || ignorable(n)) return false;
  for (const c of n.text!) { if (c === '\n' || c === '\r') return false; if (!isWs(c)) return true; }
  return true;
}
function heedsOpening(n: PNode): boolean {
  if (n.type === 'interp') return true;
  if (n.type !== 'text' || ignorable(n)) return false;
  const t = n.text!;
  for (let i = t.length - 1; i >= 0; i--) { const c = t[i]; if (c === '\n' || c === '\r') return false; if (!isWs(c)) return true; }
  return true;
}
function deliberateLeftTrim(T: PNode): boolean {
  let result = false;
  for (let e = nextTerm(T); e && e.bl === T.el; e = nextTerm(e)) {
    if (e.type !== 'trim') continue;
    if (!e.trimL && !e.trimR) result = true;
    if (e.trimL) {
      result = true;
      const t = T.text!; const l = lastNL(t);
      if (l >= 0 || T.bc === 1) {
        const first = t.slice(0, l + 1), last = t.slice(l + 1);
        if (trimmable(last)) { T.text = first; T.ec = 0; }
        else { let i = 0; while (i < last.length && isWs(last[i])) i++; T.text = first + last.slice(i); }
      }
    }
  }
  return result;
}
function deliberateRightTrim(T: PNode): boolean {
  let result = false;
  for (let e = prevTerm(T); e && e.el === T.bl; e = prevTerm(e)) {
    if (e.type !== 'trim') continue;
    if (!e.trimL && !e.trimR) result = true;
    if (e.trimR) {
      result = true;
      const t = T.text!;
      let f = firstNL(t);
      if (f === -1) return false;
      f++;
      if (t.length > f && f > 0 && t[f - 1] === '\r' && t[f] === '\n') f++;
      const printable = t.slice(f), firstLine = t.slice(0, f);
      if (trimmable(firstLine)) { T.text = printable; T.bl++; T.bc = 1; }
      else {
        let k = firstLine.length - 1; while (k >= 0 && isWs(t[k])) k--;
        const trimmed = t.slice(0, k + 1);
        let p2 = printable;
        if (trimmable(printable)) {
          let trimPart = true;
          for (let e2 = nextTerm(T); e2 && e2.bl === T.el; e2 = nextTerm(e2)) {
            if (heedsOpening(e2)) trimPart = false;
            if (e2.type === 'trim' && e2.trimL) { trimPart = true; break; }
          }
          if (trimPart) p2 = '';
        }
        T.text = trimmed + p2;
      }
    }
  }
  return result;
}
function trailingToStrip(T: PNode): number {
  const t = T.text!; const l = lastNL(t);
  if (l === -1 && T.bc !== 1) return 0;
  if (!trimmable(t.slice(l + 1))) return 0;
  for (let e = nextTerm(T); e && e.bl === T.el; e = nextTerm(e)) if (heedsTrailing(e)) return 0;
  return t.length - (l + 1);
}
function openingToStrip(T: PNode): number {
  const t = T.text!; let n = firstNL(t);
  if (n === -1 && T.bc !== 1) return 0;
  n++;
  if (t.length > n && n > 0 && t[n - 1] === '\r' && t[n] === '\n') n++;
  if (!trimmable(t.slice(0, n))) return 0;
  for (let e = prevTerm(T); e && e.el === T.bl; e = prevTerm(e)) if (heedsOpening(e)) return 0;
  return n;
}
function cleanupText(T: PNode) {
  if (!T.text) return;
  const dl = deliberateLeftTrim(T);
  const dr = deliberateRightTrim(T);
  if (!T.text) return;
  if (T.parent && !T.parent.parent && !sib(T, -1)) return; // premier bloc de texte du template : intouché
  const trailing = dl ? 0 : trailingToStrip(T);
  const opening = dr ? 0 : openingToStrip(T);
  if (!trailing && !opening) return;
  T.text = T.text.substring(opening, T.text.length - trailing);
  if (opening > 0) { T.bl++; T.bc = 1; }
  if (trailing > 0) T.ec = 0;
}
function cleanup(n: PNode) {
  for (const c of [...n.children]) { if (c.type === 'text') cleanupText(c); else cleanup(c); }
  n.children = n.children.filter(c => !ignorable(c));
}

export function parseTemplate(src: string, path: string): Template {
  const tags = scanTags(src);
  // positions ligne/colonne
  const lineStarts = [0];
  for (let i = 0; i < src.length; i++) if (src[i] === '\n') lineStarts.push(i + 1);
  const pos = (off: number): [number, number] => {
    let lo = 0, hi = lineStarts.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (lineStarts[mid] <= off) lo = mid; else hi = mid - 1; }
    return [lo + 1, off - lineStarts[lo] + 1];
  };
  const mk = (type: PType, start: number, end: number, extra: Partial<PNode> = {}): PNode => {
    const [bl, bc] = pos(start); const [el, ec] = pos(Math.max(start, end - 1));
    return { type, children: [], bl, bc, el, ec, ...extra };
  };
  const root: PNode = { type: 'root', children: [], bl: 1, bc: 1, el: 1, ec: 1 };
  const stack: PNode[] = [root];
  const top = () => stack[stack.length - 1];
  const add = (n: PNode) => { n.parent = top(); top().children.push(n); return n; };
  const closeTo = (n: PNode, end: number) => { const [el, ec] = pos(Math.max(0, end - 1)); n.el = el; n.ec = ec; };
  let p = 0;
  for (const t of tags) {
    if (t.start > p) add(mk('text', p, t.start, { text: src.slice(p, t.start) }));
    p = t.end;
    const line = pos(t.start)[0];
    try {
      if (t.kind === 'comment') { add(mk('comment', t.start, t.end, { nonOut: true })); continue; }
      if (t.kind === 'interp') { add(mk('interp', t.start, t.end, { data: { e: parseExpr(t.params), line } })); continue; }
      if (t.kind === 'call') {
        const { named, pos: posArgs } = splitArgs(t.params);
        const n = add(mk('call', t.start, t.end, { data: { target: parseExpr(t.name), named, pos: posArgs, line } }));
        if (!t.selfClose) stack.push(n);
        continue;
      }
      if (t.kind === 'callend') { if (top().type === 'call') { closeTo(top(), t.end); stack.pop(); } continue; }
      if (t.kind === 'end') {
        const name = t.name;
        const want: PType[] = name === 'if' ? ['cond', 'if'] : name === 'list' ? ['sep', 'listelse', 'list'] : name === 'sep' ? ['sep'] :
          (name === 'assign' || name === 'local' || name === 'global') ? ['assign'] : (name === 'macro' || name === 'function') ? ['macro'] : [];
        if (!want.length) continue;
        const target = want[want.length - 1];
        while (stack.length > 1 && top().type !== target) { closeTo(top(), t.start); stack.pop(); }
        if (top().type === target) { closeTo(top(), t.end); stack.pop(); }
        else throw new FtlError(`</#${name}> sans ouverture`);
        continue;
      }
      const name = t.name;
      switch (name) {
        case 'if': {
          const ifn = add(mk('if', t.start, t.end, { data: { line } })); stack.push(ifn);
          const c = add(mk('cond', t.start, t.end, { data: { cond: parseExpr(t.params) } })); stack.push(c);
          break;
        }
        case 'elseif': case 'else': {
          // fermer la branche courante (ou le corps de liste pour <#else> de <#list>)
          let q = stack.length - 1;
          while (q > 0 && !['cond', 'list', 'sep'].includes(stack[q].type)) q--;
          const f = stack[q];
          if (f.type === 'cond') {
            while (stack.length - 1 > q) stack.pop();
            closeTo(f, t.start); stack.pop();
            const c = add(mk('cond', t.start, t.end, { data: { cond: name === 'elseif' ? parseExpr(t.params) : undefined } })); stack.push(c);
          } else {
            while (top().type !== 'list') { closeTo(top(), t.start); stack.pop(); }
            const le = add(mk('listelse', t.start, t.end)); stack.push(le);
          }
          break;
        }
        case 'list': {
          const m = /^([\s\S]+?)\s+as\s+([A-Za-z_][A-Za-z0-9_]*)\s*$/.exec(t.params);
          if (!m) throw new FtlError(`<#list> invalide: ${t.params}`);
          const n = add(mk('list', t.start, t.end, { data: { seq: parseExpr(m[1]), v: m[2], line } })); stack.push(n);
          break;
        }
        case 'sep': { const n = add(mk('sep', t.start, t.end)); stack.push(n); break; }
        case 'break': add(mk('break', t.start, t.end)); break;
        case 'assign': case 'local': case 'global': {
          const scope = name === 'assign' ? 'ns' : name === 'local' ? 'local' : 'global';
          const pr = t.params.trim();
          if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(pr) && !t.selfClose) {
            const n = add(mk('assign', t.start, t.end, { nonOut: true, leafy: true, data: { scope, pairs: [], capture: pr, line } })); stack.push(n);
          } else {
            const { named } = splitArgs(pr.replace(/\s*(\+\+|--)\s*$/, ''));
            add(mk('assign', t.start, t.end, { nonOut: true, data: { scope, pairs: named, line } }));
          }
          break;
        }
        case 'macro': case 'function': {
          const m = /^([A-Za-z_][A-Za-z0-9_]*)\s*([\s\S]*)$/.exec(t.params);
          if (!m) throw new FtlError('<#macro> invalide');
          const params: { name: string; def?: Expr }[] = []; let catchAll: string | undefined;
          const ps = m[2].replace(/\s*=\s*/g, '=').trim();
          if (ps) {
            const re = /([A-Za-z_][A-Za-z0-9_]*)(\.\.\.)?(?:=("(?:[^"\\]|\\.)*"|'[^']*'|[^\s,]+))?/g;
            let mm: RegExpExecArray | null;
            while ((mm = re.exec(ps))) {
              if (mm[2]) { catchAll = mm[1]; continue; }
              params.push({ name: mm[1], def: mm[3] !== undefined ? parseExpr(mm[3]) : undefined });
            }
          }
          const n = add(mk('macro', t.start, t.end, { nonOut: true, leafy: true, data: { name: m[1], params, catchAll } })); stack.push(n);
          break;
        }
        case 'return': add(mk('return', t.start, t.end)); break;
        case 'stop': add(mk('stop', t.start, t.end)); break;
        case 'include': {
          const pth = t.params.replace(/\s+(parse|encoding|ignore_missing)\s*=.*$/, '');
          add(mk('include', t.start, t.end, { data: { path: parseExpr(pth), line } }));
          break;
        }
        case 'lt': add(mk('trim', t.start, t.end, { trimL: true })); break;
        case 'rt': add(mk('trim', t.start, t.end, { trimR: true })); break;
        case 't': add(mk('trim', t.start, t.end, { trimL: true, trimR: true })); break;
        case 'nt': add(mk('trim', t.start, t.end)); break;
        case 'ftl': case 'setting': case 'import': add(mk('other', t.start, t.end, { nonOut: true })); break;
        case 'flush': case 'compress': add(mk('other', t.start, t.end)); break;
        default: throw new FtlError(`Directive non supportée <#${name}>`);
      }
    } catch (e: any) {
      if (e instanceof FtlError && !e.tplPath) throw new FtlError(e.message, path, line);
      throw e;
    }
  }
  if (p < src.length) add(mk('text', p, src.length, { text: src.slice(p) }));
  while (stack.length > 1) { closeTo(top(), src.length); stack.pop(); }

  cleanup(root);

  // conversion vers l'AST d'exécution
  const macros: Extract<Node, { n: 'macro' }>[] = [];
  const conv = (ns: PNode[]): Node[] => {
    const out: Node[] = [];
    for (const n of ns) {
      const d = n.data;
      switch (n.type) {
        case 'text': if (n.text) out.push({ n: 'text', s: n.text }); break;
        case 'interp': out.push({ n: 'interp', e: d.e, line: d.line }); break;
        case 'if': out.push({ n: 'if', branches: n.children.filter(c => c.type === 'cond').map(c => ({ cond: c.data.cond, body: conv(c.children) })), line: d.line }); break;
        case 'list': {
          const body: PNode[] = []; let sep: Node[] | undefined; let els: Node[] | undefined;
          for (const c of n.children) {
            if (c.type === 'sep') sep = conv(c.children);
            else if (c.type === 'listelse') els = conv(c.children);
            else body.push(c);
          }
          out.push({ n: 'list', seq: d.seq, v: d.v, body: conv(body), sep, els, line: d.line }); break;
        }
        case 'sep': out.push({ n: 'sep' }); break;
        case 'break': out.push({ n: 'break' }); break;
        case 'assign':
          if (d.capture) out.push({ n: 'assign', scope: d.scope, pairs: [], capture: { name: d.capture, body: conv(n.children) }, line: d.line });
          else out.push({ n: 'assign', scope: d.scope, pairs: d.pairs, line: d.line });
          break;
        case 'macro': { const m: any = { n: 'macro', name: d.name, params: d.params, body: conv(n.children), catchAll: d.catchAll }; macros.push(m); out.push(m); break; }
        case 'call': out.push({ n: 'callm', target: d.target, named: d.named, pos: d.pos, line: d.line }); break;
        case 'include': out.push({ n: 'include', path: d.path, line: d.line }); break;
        case 'return': out.push({ n: 'return' }); break;
        case 'stop': out.push({ n: 'stop' }); break;
      }
    }
    return out;
  };
  const nodes = conv(root.children);
  return { path, nodes, macros };
}

/* ------------------------------------------------------------------ moteur */
export interface EngineOptions { root: string; loader: Loader; warn?: (msg: string) => void }

export class FtlEngine {
  private cache = new Map<string, Template>();
  constructor(public opt: EngineOptions) { }

  load(absPath: string): Template {
    const key = absPath.replace(/\\/g, '/');
    let t = this.cache.get(key);
    if (t) return t;
    const src = this.opt.loader(key);
    if (src === undefined) throw new FtlError(`Template introuvable: ${key}`);
    t = parseTemplate(src, key);
    this.cache.set(key, t);
    return t;
  }

  resolve(p: string, from?: string): string {
    p = p.replace(/\\/g, '/');
    if (p.startsWith('/')) return this.opt.root.replace(/\/$/, '') + p;
    if (from) return from.replace(/[^/]*$/, '') + p;
    return this.opt.root.replace(/\/$/, '') + '/' + p;
  }

  render(absPath: string, model: Record<string, Value>): string {
    const ctx = new Context(this, model);
    const t = this.load(absPath);
    return ctx.runTemplate(t);
  }

  renderString(src: string, model: Record<string, Value>, name = 'inline'): string {
    const ctx = new Context(this, model);
    return ctx.runTemplate(parseTemplate(src, name));
  }
}

class Context {
  ns: Record<string, Value> = {};
  locals: Record<string, Value>[] = [];
  loopInfo: Record<string, { index: number; hasNext: boolean }>[] = [];
  out: string[] = [];
  tplStack: Template[] = [];
  constructor(public eng: FtlEngine, public model: Record<string, Value>) { }

  runTemplate(t: Template): string {
    this.hoist(t);
    this.tplStack.push(t);
    try { this.exec(t.nodes); } catch (e) { if (!(e instanceof ReturnSignal)) throw e; }
    this.tplStack.pop();
    return this.out.join('');
  }
  hoist(t: Template) {
    for (const m of t.macros) this.ns[m.name] = { kind: 'macro', name: m.name, params: m.params, body: m.body, tpl: t, catchAll: m.catchAll };
  }
  get tpl() { return this.tplStack[this.tplStack.length - 1]; }

  lookup(name: string): Value {
    for (let i = this.locals.length - 1; i >= 0; i--) if (name in this.locals[i]) return this.locals[i][name];
    if (name in this.ns) return this.ns[name];
    if (name in this.model) return this.model[name];
    return UNDEF;
  }
  warn(msg: string) { this.eng.opt.warn?.(msg); }

  exec(nodes: Node[]) {
    for (const n of nodes) this.execNode(n);
  }
  execNode(n: Node) {
    switch (n.n) {
      case 'text': this.out.push(n.s); return;
      case 'interp': {
        const v = this.evalAt(n.e, n.line);
        this.out.push(this.toStr(v)); return;
      }
      case 'if': {
        for (const b of n.branches) {
          if (!b.cond || this.truthy(this.evalAt(b.cond, n.line))) { this.exec(b.body); return; }
        }
        return;
      }
      case 'list': {
        const seqV = this.evalAt(n.seq, n.line);
        const seq = this.toSeq(seqV);
        if (seq.length === 0) { if (n.els) this.exec(n.els); return; }
        const scope: Record<string, Value> = {};
        const info: Record<string, { index: number; hasNext: boolean }> = {};
        this.locals.push(scope); this.loopInfo.push(info);
        try {
          for (let i = 0; i < seq.length; i++) {
            scope[n.v] = seq[i]; info[n.v] = { index: i, hasNext: i < seq.length - 1 };
            try { this.exec(n.body); } catch (e) { if (e instanceof BreakSignal) break; throw e; }
            if (n.sep && i < seq.length - 1) this.exec(n.sep);
          }
        } finally { this.locals.pop(); this.loopInfo.pop(); }
        return;
      }
      case 'sep': return;
      case 'break': throw new BreakSignal();
      case 'assign': {
        if (n.capture) {
          const saved = this.out; this.out = [];
          this.exec(n.capture.body);
          const s = this.out.join(''); this.out = saved;
          this.setVar(n.scope, n.capture.name, s); return;
        }
        for (const [k, e] of n.pairs) this.setVar(n.scope, k, this.evalAt(e, n.line));
        return;
      }
      case 'macro': // (re)définition au passage, comme FreeMarker
        this.ns[n.name] = { kind: 'macro', name: n.name, params: n.params, body: n.body, tpl: this.tpl, catchAll: n.catchAll };
        return;
      case 'callm': return this.callMacro(n);
      case 'include': {
        const p = this.toStr(this.evalAt(n.path, n.line));
        const abs = this.eng.resolve(p, this.tpl.path);
        let t: Template;
        try { t = this.eng.load(abs); } catch (e: any) { this.warn(`include ignoré (${e.message})`); return; }
        this.hoist(t);
        this.tplStack.push(t);
        try { this.exec(t.nodes); } finally { this.tplStack.pop(); }
        return;
      }
      case 'return': throw new ReturnSignal();
      case 'stop': throw new FtlError('<#stop> rencontré', this.tpl.path);
      case 'noop': return;
    }
  }
  setVar(scope: 'ns' | 'local' | 'global', k: string, v: Value) {
    if (scope === 'local' && this.locals.length) { this.locals[this.locals.length - 1][k] = v; return; }
    this.ns[k] = v;
  }
  callMacro(n: Extract<Node, { n: 'callm' }>) {
    const target = this.evalAt(n.target, n.line);
    if (!target || typeof target !== 'object' || (target as any).kind !== 'macro') {
      this.warn(`${this.tpl.path}:${n.line}: macro inconnue`);
      return;
    }
    const m = target as MacroValue;
    const scope: Record<string, Value> = {};
    const named = new Map(n.named.map(([k, e]) => [k, this.evalAt(e, n.line)] as [string, Value]));
    m.params.forEach((p, i) => {
      if (named.has(p.name)) scope[p.name] = named.get(p.name)!;
      else if (i < n.pos.length) scope[p.name] = this.evalAt(n.pos[i], n.line);
      else if (p.def) scope[p.name] = this.eval(p.def);
      else scope[p.name] = UNDEF;
    });
    if (m.catchAll) {
      const extra: Record<string, Value> = {};
      for (const [k, v] of named) if (!m.params.some(p => p.name === k)) extra[k] = v;
      scope[m.catchAll] = extra;
    }
    this.locals.push(scope); this.loopInfo.push({});
    this.tplStack.push(m.tpl);
    try { this.exec(m.body); }
    catch (e) { if (!(e instanceof ReturnSignal)) throw e; }
    finally { this.locals.pop(); this.loopInfo.pop(); this.tplStack.pop(); }
  }

  evalAt(e: Expr, line: number): Value {
    try { return this.eval(e); }
    catch (err: any) {
      if (err instanceof FtlError && !err.tplPath) throw new FtlError(err.message, this.tpl?.path, line);
      throw err;
    }
  }

  /* -------------------------------------------- conversions */
  truthy(v: Value): boolean {
    if (v === UNDEF || v === null) return false;
    if (typeof v === 'boolean') return v;
    if (typeof v === 'string') { const s = v.trim().toLowerCase(); return !(s === '' || s === 'n' || s === 'false' || s === 'no'); }
    if (typeof v === 'number') return v !== 0;
    if (Array.isArray(v)) return v.length > 0;
    return true;
  }
  toStr(v: Value): string {
    if (v === UNDEF || v === null) return '';
    if (typeof v === 'string') return v;
    if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(v);
    if (typeof v === 'boolean') return v ? 'true' : 'false';
    if (Array.isArray(v)) return v.map(x => this.toStr(x)).join(',');
    if ((v as any).kind === 'match') return (v as MatchValue).groups[0] || '';
    return '';
  }
  toNum(v: Value): number {
    if (typeof v === 'number') return v;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (typeof v === 'string') { const s = v.trim(); const n = /^0x/i.test(s) ? parseInt(s, 16) : Number(s); return isNaN(n) ? 0 : n; }
    return 0;
  }
  toSeq(v: Value): Value[] {
    if (Array.isArray(v)) return v;
    if (v === UNDEF || v === null || v === '') return [];
    if (typeof v === 'object' && !(v as any).kind) return Object.values(v as object) as Value[];
    return [v];
  }
  equals(a: Value, b: Value): boolean {
    if (a === UNDEF || b === UNDEF) {
      const o = a === UNDEF ? b : a;
      if (o === UNDEF) return true;
      return o === false || o === '' || o === 'n' || o === 0;
    }
    if (typeof a === 'boolean' || typeof b === 'boolean') {
      const ta = typeof a === 'boolean' ? a : this.truthy(a); const tb = typeof b === 'boolean' ? b : this.truthy(b);
      if (typeof a === 'string' && !['y', 'n', 'true', 'false', ''].includes(a.toLowerCase())) return false;
      if (typeof b === 'string' && !['y', 'n', 'true', 'false', ''].includes(b.toLowerCase())) return false;
      return ta === tb;
    }
    if (typeof a === 'number' && typeof b === 'number') return a === b;
    if (typeof a === 'number' || typeof b === 'number') {
      const sa = this.toStr(a).trim(), sb = this.toStr(b).trim();
      if (sa === sb) return true;
      const na = Number(sa), nb = Number(sb);
      return !isNaN(na) && !isNaN(nb) && sa !== '' && sb !== '' && na === nb;
    }
    return this.toStr(a) === this.toStr(b);
  }
  hasContent(v: Value): boolean {
    if (v === UNDEF || v === null) return false;
    if (typeof v === 'string') return v.length > 0;
    if (Array.isArray(v)) return v.length > 0;
    if (typeof v === 'object' && !(v as any).kind) return Object.keys(v).length > 0;
    return true;
  }

  /* -------------------------------------------- évaluation */
  eval(e: Expr): Value {
    switch (e.t) {
      case 'lit': return e.v;
      case 'istr': {
        const tpl = parseTemplate(e.src, (this.tpl?.path || 'inline') + '#str');
        const saved = this.out; this.out = [];
        try { this.exec(tpl.nodes); } finally { /* */ }
        const r = this.out.join(''); this.out = saved; return r;
      }
      case 'id': return this.lookup(e.name);
      case 'special': {
        if (e.name === 'vars' || e.name === 'data_model' || e.name === 'globals' || e.name === 'main' || e.name === 'namespace') {
          return new Proxy({}, { get: (_t, k: string) => this.lookup(k), has: (_t, k: string) => this.lookup(k) !== UNDEF }) as any;
        }
        if (e.name === 'now') return new Date().toISOString();
        if (e.name === 'template_name' || e.name === 'current_template_name') return this.tpl.path;
        return UNDEF;
      }
      case 'un': {
        const v = this.eval(e.e);
        if (e.op === '!') return !this.truthy(v);
        return -this.toNum(v);
      }
      case 'bin': {
        if (e.op === '&&') return this.truthy(this.eval(e.a)) && this.truthy(this.eval(e.b));
        if (e.op === '||') return this.truthy(this.eval(e.a)) || this.truthy(this.eval(e.b));
        const a = this.eval(e.a), b = this.eval(e.b);
        switch (e.op) {
          case '==': return this.equals(a, b);
          case '!=': return !this.equals(a, b);
          case '<': return this.cmp(a, b) < 0;
          case '<=': return this.cmp(a, b) <= 0;
          case '>': return this.cmp(a, b) > 0;
          case '>=': return this.cmp(a, b) >= 0;
          case '+':
            if (Array.isArray(a) && Array.isArray(b)) return [...a, ...b];
            if (typeof a === 'number' && typeof b === 'number') return a + b;
            if (typeof a === 'string' || typeof b === 'string' || a === UNDEF || b === UNDEF) return this.toStr(a) + this.toStr(b);
            if (typeof a === 'object' && typeof b === 'object') return { ...(a as any), ...(b as any) };
            return this.toNum(a) + this.toNum(b);
          case '-': return this.toNum(a) - this.toNum(b);
          case '*': return this.toNum(a) * this.toNum(b);
          case '/': return this.toNum(a) / this.toNum(b);
          case '%': return this.toNum(a) % this.toNum(b);
        }
        throw new FtlError(`Opérateur inconnu ${e.op}`);
      }
      case 'range': {
        const a = this.toNum(this.eval(e.a));
        let b = e.b ? this.toNum(this.eval(e.b)) : a + 100000;
        if (e.excl) b = b - (b >= a ? 1 : -1);
        const r: number[] = [];
        if (b >= a) for (let i = a; i <= b; i++) r.push(i); else for (let i = a; i >= b; i--) r.push(i);
        return r;
      }
      case 'dot': {
        const o = this.eval(e.e);
        if (o && typeof o === 'object' && !Array.isArray(o)) { const v = (o as any)[e.name]; return v === undefined ? UNDEF : v; }
        return UNDEF;
      }
      case 'idx': {
        const o = this.eval(e.e);
        const iv = this.eval(e.i);
        if (Array.isArray(iv)) { // tranche
          if (typeof o === 'string') return o.substring(iv[0] as number, (iv[iv.length - 1] as number) + 1);
          if (Array.isArray(o)) return iv.map(i => o[i as number]).filter(x => x !== undefined);
          return UNDEF;
        }
        if (Array.isArray(o)) { const v = o[this.toNum(iv)]; return v === undefined ? UNDEF : v; }
        if (typeof o === 'string') return o.charAt(this.toNum(iv));
        if (o && typeof o === 'object') { const v = (o as any)[this.toStr(iv)]; return v === undefined ? UNDEF : v; }
        return UNDEF;
      }
      case 'exists': return this.safe(() => this.eval(e.e)) !== UNDEF;
      case 'dflt': {
        const v = this.safe(() => this.eval(e.e));
        if (v === UNDEF || v === null) return e.d ? this.eval(e.d) : '';
        return v;
      }
      case 'seq': return e.items.map(x => this.eval(x));
      case 'hash': { const o: Record<string, Value> = {}; for (const [k, v] of e.items) o[this.toStr(this.eval(k))] = this.eval(v); return o; }
      case 'call': {
        const f = this.eval(e.e);
        if (f && typeof f === 'object' && (f as any).kind === 'macro') {
          // fonction utilisateur : exécute et capture la sortie
          const saved = this.out; this.out = [];
          this.callMacro({ n: 'callm', target: e.e, named: [], pos: e.args, line: 0 });
          const s = this.out.join(''); this.out = saved; return s;
        }
        return UNDEF;
      }
      case 'bi': return this.builtin(e);
    }
  }
  safe(f: () => Value): Value { try { return f(); } catch { return UNDEF; } }
  cmp(a: Value, b: Value): number {
    if (typeof a === 'string' && typeof b === 'string' && (isNaN(Number(a)) || isNaN(Number(b)))) return a < b ? -1 : a > b ? 1 : 0;
    return this.toNum(a) - this.toNum(b);
  }

  builtin(e: Extract<Expr, { t: 'bi' }>): Value {
    const name = e.name;
    if (name === 'index' || name === 'counter' || name === 'has_next' || name === 'is_last' || name === 'is_first' || name === 'item_parity') {
      if (e.e.t === 'id') {
        for (let i = this.loopInfo.length - 1; i >= 0; i--) {
          const li = this.loopInfo[i][e.e.name];
          if (li) {
            if (name === 'index') return li.index;
            if (name === 'counter') return li.index + 1;
            if (name === 'has_next') return li.hasNext;
            if (name === 'is_last') return !li.hasNext;
            if (name === 'is_first') return li.index === 0;
            return li.index % 2 ? 'even' : 'odd';
          }
        }
      }
    }
    if (name === 'has_content') return this.hasContent(this.safe(() => this.eval(e.e)));
    if (name === 'exists' || name === 'is_defined') return this.safe(() => this.eval(e.e)) !== UNDEF;
    const v = this.eval(e.e);
    const args = (e.args || []).map(a => this.eval(a));
    const s = () => this.toStr(v);
    switch (name) {
      case 'number': case 'int': {
        const n = this.toNum(v); return name === 'int' ? Math.trunc(n) : n;
      }
      case 'c': case 'string':
        if (typeof v === 'boolean' && name === 'string' && args.length === 2) return v ? this.toStr(args[0]) : this.toStr(args[1]);
        if (typeof v === 'boolean') return v ? 'true' : 'false';
        return s();
      case 'upper_case': return s().toUpperCase();
      case 'lower_case': return s().toLowerCase();
      case 'cap_first': { const x = s(); return x.charAt(0).toUpperCase() + x.slice(1); }
      case 'uncap_first': { const x = s(); return x.charAt(0).toLowerCase() + x.slice(1); }
      case 'capitalize': return s().replace(/\b\w/g, c => c.toUpperCase());
      case 'trim': return s().trim();
      case 'length': return s().length;
      case 'size': return Array.isArray(v) ? v.length : (v && typeof v === 'object') ? Object.keys(v).length : 0;
      case 'join': return this.toSeq(v).map(x => this.toStr(x)).join(args.length ? this.toStr(args[0]) : '');
      case 'contains': return s().includes(this.toStr(args[0]));
      case 'seq_contains': return this.toSeq(v).some(x => this.equals(x, args[0]));
      case 'seq_index_of': return this.toSeq(v).findIndex(x => this.equals(x, args[0]));
      case 'starts_with': return s().startsWith(this.toStr(args[0]));
      case 'ends_with': return s().endsWith(this.toStr(args[0]));
      case 'index_of': return s().indexOf(this.toStr(args[0]));
      case 'last_index_of': return s().lastIndexOf(this.toStr(args[0]));
      case 'replace': {
        const flags = args[2] ? this.toStr(args[2]) : '';
        if (flags.includes('r')) return s().replace(new RegExp(this.toStr(args[0]), 'g' + (flags.includes('i') ? 'i' : '')), this.toStr(args[1]));
        return s().split(this.toStr(args[0])).join(this.toStr(args[1]));
      }
      case 'split': return s().split(this.toStr(args[0]));
      case 'substring': return s().substring(this.toNum(args[0]), args[1] !== undefined ? this.toNum(args[1]) : undefined);
      case 'left_pad': return s().padStart(this.toNum(args[0]), args[1] !== undefined ? this.toStr(args[1]) : ' ');
      case 'right_pad': return s().padEnd(this.toNum(args[0]), args[1] !== undefined ? this.toStr(args[1]) : ' ');
      case 'reverse': return [...this.toSeq(v)].reverse();
      case 'sort': return [...this.toSeq(v)].sort((a, b) => this.cmp(a, b));
      case 'first': return this.toSeq(v)[0] ?? UNDEF;
      case 'last': { const q = this.toSeq(v); return q.length ? q[q.length - 1] : UNDEF; }
      case 'keys': return v && typeof v === 'object' ? Object.keys(v) : [];
      case 'values': return v && typeof v === 'object' ? Object.values(v) as Value[] : [];
      case 'matches': {
        const re = new RegExp('^(?:' + this.toStr(args[0]) + ')$', 's');
        const m = re.exec(s());
        return { kind: 'match', ok: !!m, groups: m ? Array.from(m, x => x ?? '') : [] };
      }
      case 'groups': return (v && typeof v === 'object' && (v as any).kind === 'match') ? (v as MatchValue).groups : [];
      case 'interpret': {
        const t = parseTemplate(s(), (this.tpl?.path || 'inline') + '#interpret');
        return { kind: 'macro', name: 'interpret', params: [], body: t.nodes, tpl: t };
      }
      case 'eval': {
        try { return this.eval(parseExpr(s())); } catch { return UNDEF; }
      }
      case 'boolean': return this.truthy(v);
      case 'abs': return Math.abs(this.toNum(v));
      case 'round': return Math.round(this.toNum(v));
      case 'floor': return Math.floor(this.toNum(v));
      case 'ceiling': return Math.ceil(this.toNum(v));
      case 'html': case 'xml': case 'xhtml': case 'no_esc': case 'esc': return s();
      case 'chop_linebreak': return s().replace(/\r?\n$/, '');
      case 'word_list': return s().trim().split(/\s+/);
      case 'is_string': return typeof v === 'string';
      case 'is_number': return typeof v === 'number';
      case 'is_boolean': return typeof v === 'boolean';
      case 'is_sequence': return Array.isArray(v);
      case 'is_hash': return !!v && typeof v === 'object' && !Array.isArray(v);
      case 'is_macro': return !!v && typeof v === 'object' && (v as any).kind === 'macro';
    }
    this.warn(`built-in ?${name} non supporté`);
    return v;
  }
}

export type { Value as FtlValue };
