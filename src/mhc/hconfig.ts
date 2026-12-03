/*
 * Lecteur/évaluateur "hconfig" (dialecte Kconfig de MPLAB Harmony / MHC).
 * Construit l'arbre des menus/symboles, évalue les valeurs (valeurs .mhc + défauts calculés)
 * et collecte les directives actives (template, file, add ... to list, library, compiler).
 */
import { FtlEngine } from './ftl';

export type HExpr =
  | { t: 'sym'; name: string }
  | { t: 'str'; v: string }
  | { t: 'not'; e: HExpr }
  | { t: 'and' | 'or'; a: HExpr; b: HExpr }
  | { t: 'cmp'; op: string; a: HExpr; b: HExpr };

export interface ConfigItem {
  k: 'config';
  name: string;
  type: 'bool' | 'string' | 'int' | 'hex' | 'tristate' | '';
  prompt?: string;
  defaults: { v: HExpr; cond?: HExpr }[];
  depends: HExpr[];
  selects: { sym: string; cond?: HExpr }[];
  range?: string;
  help?: string;
  persistent?: boolean;
  file: string;
  line: number;
  ctx: HExpr[]; // dépendances héritées (menus, ifblocks, choix)
  choice?: ChoiceItem;
}
export interface MenuItem { k: 'menu'; title: string; depends: HExpr[]; items: Item[]; ctx: HExpr[]; file: string }
export interface ChoiceItem { k: 'choice'; prompt?: string; defaultSym?: string; depends: HExpr[]; items: Item[]; ctx: HExpr[] }
export interface CommentItem { k: 'comment'; text: string; depends: HExpr[]; ctx: HExpr[] }
export interface IfItem { k: 'ifblock'; cond: HExpr; items: Item[] }
export interface EnumItem { k: 'enum'; name: string; values: string[] }
export interface DirectiveItem { k: 'template' | 'file' | 'add' | 'library' | 'compiler'; name: string; src: string; dst: string; ctx: HExpr[]; file: string; cond?: HExpr }
export type Item = ConfigItem | MenuItem | ChoiceItem | CommentItem | IfItem | EnumItem | DirectiveItem;

export interface HconfigEnv {
  harmonyRoot: string;      // ex. C:/microchip/harmony/v2_06
  device: string;           // PIC32MX795F512L
  dataSheetId: string;      // DS60001156
  read: (absPath: string) => string | undefined;
  allowSource?: (relPath: string) => boolean;
  warn?: (msg: string) => void;
}

/* ---------------------------------------------------------------- expressions */
function lexH(s: string): string[] {
  const out: string[] = []; let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '"') { let j = i + 1; let v = ''; while (j < s.length && s[j] !== '"') { if (s[j] === '\\') { v += s[j + 1]; j += 2; continue; } v += s[j++]; } out.push('"' + v); i = j + 1; continue; }
    const two = s.slice(i, i + 2);
    if (['&&', '||', '!=', '<=', '>=', '=='].includes(two)) { out.push(two === '==' ? '=' : two); i += 2; continue; }
    if ('()!=<>'.includes(c)) { out.push(c); i++; continue; }
    let j = i; while (j < s.length && /[A-Za-z0-9_.$+\-]/.test(s[j])) j++;
    if (j === i) { i++; continue; }
    out.push(s.slice(i, j)); i = j;
  }
  return out;
}
export function parseH(src: string): HExpr {
  const t = lexH(src); let p = 0;
  const peek = () => t[p];
  const or = (): HExpr => { let a = and(); while (peek() === '||') { p++; a = { t: 'or', a, b: and() }; } return a; };
  const and = (): HExpr => { let a = un(); while (peek() === '&&') { p++; a = { t: 'and', a, b: un() }; } return a; };
  const un = (): HExpr => { if (peek() === '!') { p++; return { t: 'not', e: un() }; } return cmp(); };
  const cmp = (): HExpr => {
    const a = prim();
    const op = peek();
    if (op === '=' || op === '!=' || op === '<' || op === '>' || op === '<=' || op === '>=') { p++; return { t: 'cmp', op, a, b: prim() }; }
    return a;
  };
  const prim = (): HExpr => {
    const x = t[p++];
    if (x === undefined) return { t: 'str', v: '' };
    if (x === '(') { const e = or(); if (peek() === ')') p++; return e; }
    if (x.startsWith('"')) return { t: 'str', v: x.slice(1) };
    return { t: 'sym', name: x };
  };
  return or();
}

/* ---------------------------------------------------------------- parseur de fichiers */
interface Line { text: string; file: string; no: number }

function stripComment(l: string): string {
  let q = false;
  for (let i = 0; i < l.length; i++) {
    const c = l[i];
    if (c === '\\' && q) { i++; continue; }
    if (c === '"') q = !q;
    else if (c === '#' && !q) return l.slice(0, i);
  }
  return l;
}

export class HconfigDb {
  root: Item[] = [];
  symbols = new Map<string, ConfigItem[]>();
  enums = new Map<string, string[]>();
  selectedBy = new Map<string, { by: string; cond?: HExpr }[]>();
  choices: ChoiceItem[] = [];
  missing: string[] = [];
  private ftl: FtlEngine;

  constructor(public env: HconfigEnv) {
    this.ftl = new FtlEngine({ root: env.harmonyRoot.replace(/\/$/, '') + '/utilities/mhc/config', loader: p => env.read(p), warn: () => { } });
  }

  substitute(p: string): string {
    return p
      .replace(/\$HARMONY_VERSION_PATH/g, this.env.harmonyRoot.replace(/\/$/, ''))
      .replace(/\$DATA_SHEET_ID/g, this.env.dataSheetId)
      .replace(/\$DEVICE/g, this.env.device);
  }
  symbolSubst(p: string, ev: Evaluator): string {
    return p.replace(/\$SYMBOL\(([A-Za-z0-9_]+)\s*,[^)]*\)/g, (_m, n) => ev.value(n));
  }
  rel(abs: string) { const r = this.env.harmonyRoot.replace(/\/$/, '') + '/'; return abs.startsWith(r) ? abs.slice(r.length) : abs; }

  loadRoot(absPath: string, text?: string) {
    const items = this.parseFile(absPath, [], text);
    this.root.push(...items);
  }

  private readLines(absPath: string, text?: string, instance?: number): Line[] | undefined {
    let src = text ?? this.env.read(absPath);
    if (src === undefined) { this.missing.push(this.rel(absPath)); return undefined; }
    if (instance !== undefined || absPath.endsWith('.ftl')) {
      try { src = this.ftl.renderString(src, { INSTANCE: instance ?? 0 }, absPath); }
      catch (e: any) { this.env.warn?.(`hconfig FTL ${absPath}: ${e.message}`); return undefined; }
    }
    return src.replace(/\r\n/g, '\n').split('\n').map((t, i) => ({ text: t, file: absPath, no: i + 1 }));
  }

  private parseFile(absPath: string, ctx: HExpr[], text?: string, instance?: number): Item[] {
    const lines = this.readLines(absPath, text, instance);
    if (!lines) return [];
    const st = { i: 0 };
    return this.parseBlock(lines, st, ctx, null);
  }

  /** Lit une "instruction logique" : joint les lignes de continuation (&&, ||, \). */
  private logical(lines: Line[], st: { i: number }): { text: string; raw: string; line: Line } | null {
    while (st.i < lines.length) {
      const L = lines[st.i];
      const raw = L.text;
      const t = stripComment(raw).trim();
      st.i++;
      if (!t) continue;
      let full = t;
      // continuation
      while (st.i < lines.length) {
        const nx = stripComment(lines[st.i].text).trim();
        if (full.endsWith('\\')) { full = full.slice(0, -1) + ' ' + nx; st.i++; continue; }
        if (/^(&&|\|\|)/.test(nx) || /(&&|\|\|)$/.test(full)) { full += ' ' + nx; st.i++; continue; }
        break;
      }
      return { text: full, raw, line: L };
    }
    return null;
  }

  private parseBlock(lines: Line[], st: { i: number }, ctx: HExpr[], end: string | null): Item[] {
    const items: Item[] = [];
    let cur: ConfigItem | MenuItem | ChoiceItem | CommentItem | null = null;
    for (; ;) {
      const save = st.i;
      const L = this.logical(lines, st);
      if (!L) return items;
      const t = L.text;
      const kw = (/^[A-Za-z_]+/.exec(t) || [''])[0];
      const rest = t.slice(kw.length).trim();
      // fin de bloc
      if (end && kw === end) return items;
      if (kw === 'endmenu' || kw === 'endif' || kw === 'endchoice') {
        if (end !== kw) { /* tolérance */ if (end) { st.i = save; return items; } continue; }
        return items;
      }
      // aide
      if (t.startsWith('---help---')) {
        let h = '';
        while (st.i < lines.length && !lines[st.i].text.includes('---endhelp---')) { h += lines[st.i].text.trim() + '\n'; st.i++; }
        st.i++;
        if (cur && cur.k === 'config') cur.help = h.trim();
        continue;
      }
      if (kw === 'help' && rest === '' && cur) {
        // style Kconfig : texte indenté
        const base = /^\s*/.exec(L.raw)![0].length;
        let h = '';
        while (st.i < lines.length && (lines[st.i].text.trim() === '' || /^\s*/.exec(lines[st.i].text)![0].length > base)) { h += lines[st.i].text.trim() + '\n'; st.i++; }
        if (cur.k === 'config') cur.help = h.trim();
        continue;
      }
      switch (kw) {
        case 'mainmenu': cur = null; continue;
        case 'config': case 'menuconfig': {
          const c: ConfigItem = { k: 'config', name: rest.split(/\s+/)[0], type: '', defaults: [], depends: [], selects: [], file: L.line.file, line: L.line.no, ctx };
          items.push(c); cur = c; this.addSym(c); continue;
        }
        case 'menu': {
          const m: MenuItem = { k: 'menu', title: unq(rest), depends: [], items: [], ctx, file: L.line.file };
          items.push(m);
          // attributs du menu (depends/visible) sur les lignes suivantes
          for (; ;) {
            const s2 = st.i; const A = this.logical(lines, st); if (!A) break;
            const k2 = (/^[A-Za-z_]+/.exec(A.text) || [''])[0];
            if (k2 === 'depends') { m.depends.push(parseH(A.text.replace(/^depends\s+on\s+/, ''))); continue; }
            if (k2 === 'visible') { m.depends.push(parseH(A.text.replace(/^visible\s+if\s+/, ''))); continue; }
            st.i = s2; break;
          }
          m.items = this.parseBlock(lines, st, [...ctx, ...m.depends], 'endmenu');
          cur = null; continue;
        }
        case 'choice': {
          const ch: ChoiceItem = { k: 'choice', depends: [], items: [], ctx };
          items.push(ch); this.choices.push(ch);
          for (; ;) {
            const s2 = st.i; const A = this.logical(lines, st); if (!A) break;
            const k2 = (/^[A-Za-z_]+/.exec(A.text) || [''])[0]; const r2 = A.text.slice(k2.length).trim();
            if (k2 === 'prompt') { ch.prompt = unq(r2); continue; }
            if (k2 === 'default') { ch.defaultSym = r2.split(/\s+/)[0]; continue; }
            if (k2 === 'depends') { ch.depends.push(parseH(r2.replace(/^on\s+/, ''))); continue; }
            if (A.text.startsWith('---help---')) { while (st.i < lines.length && !lines[st.i].text.includes('---endhelp---')) st.i++; st.i++; continue; }
            if (['bool', 'tristate', 'optional', 'persistent'].includes(k2)) continue;
            st.i = s2; break;
          }
          ch.items = this.parseBlock(lines, st, [...ctx, ...ch.depends], 'endchoice');
          for (const it of ch.items) if (it.k === 'config') { it.choice = ch; if (!it.type) it.type = 'bool'; }
          cur = null; continue;
        }
        case 'comment': {
          const c: CommentItem = { k: 'comment', text: unq(rest), depends: [], ctx };
          items.push(c); cur = c; continue;
        }
        case 'ifblock': case 'if': {
          const cond = parseH(rest);
          const body = this.parseBlock(lines, st, [...ctx, cond], 'endif');
          items.push({ k: 'ifblock', cond, items: body });
          cur = null; continue;
        }
        case 'enum': {
          const name = rest.split(/\s+/)[0];
          let vals = rest.slice(name.length).replace(/^\s*exclusive/, '');
          // valeurs sur les lignes suivantes commençant par " ou ||
          while (st.i < lines.length) {
            const nx = stripComment(lines[st.i].text).trim();
            if (nx === '' ) { st.i++; if (vals.trim()) break; else continue; }
            if (nx.startsWith('"') || nx.startsWith('||')) { vals += ' ' + nx; st.i++; continue; }
            break;
          }
          const values = Array.from(vals.matchAll(/"([^"]*)"/g), m => m[1]);
          this.enums.set(name, values);
          items.push({ k: 'enum', name, values });
          cur = null; continue;
        }
        case 'source': {
          const m = /^"([^"]+)"(?:\s+(\d+)\s+instances?)?/.exec(rest);
          if (!m) continue;
          const abs = this.substitute(m[1]);
          const rel = this.rel(abs);
          if (this.env.allowSource && !this.env.allowSource(rel)) continue;
          if (m[2]) {
            const n = Number(m[2]);
            for (let i = 0; i < n; i++) items.push(...this.parseFile(abs, ctx, undefined, i));
          } else items.push(...this.parseFile(abs, ctx));
          cur = null; continue;
        }
        case 'template': case 'file': {
          const m = /^(\S+)\s+"([^"]+)"\s+to\s+"([^"]+)"(?:\s+if\s+(.+))?/.exec(rest);
          if (m) items.push({ k: kw, name: m[1], src: m[2], dst: m[3], ctx, file: L.line.file, cond: m[4] ? parseH(m[4]) : undefined });
          cur = null; continue;
        }
        case 'add': {
          const m = /^"((?:[^"\\]|\\.)*)"\s+to\s+list\s+(\S+)(?:\s+if\s+(.+))?/.exec(rest);
          if (m) items.push({ k: 'add', name: m[2], src: m[1].replace(/\\(.)/g, '$1'), dst: m[2], ctx, file: L.line.file, cond: m[3] ? parseH(m[3]) : undefined });
          cur = null; continue;
        }
        case 'library': {
          const m = /^(\S+)\s+"([^"]+)"/.exec(rest);
          if (m) items.push({ k: 'library', name: m[1], src: m[2], dst: '', ctx, file: L.line.file });
          cur = null; continue;
        }
        case 'compiler': {
          const m = /^(\S+)\s+(\S+)\s+"([^"]+)"/.exec(rest);
          if (m) items.push({ k: 'compiler', name: m[1], src: m[3], dst: m[2], ctx, file: L.line.file });
          cur = null; continue;
        }
        case 'import': case 'execute': case 'launch': case 'code': case 'endcode': case 'list': case 'command':
          cur = null; continue;
      }
      // attributs
      if (!cur) continue;
      if (cur.k === 'config') {
        const c = cur;
        if (['bool', 'string', 'int', 'hex', 'tristate'].includes(kw)) {
          c.type = kw as any;
          const pm = /^"([^"]*)"(?:\s+if\s+(.*))?/.exec(rest); if (pm) c.prompt = pm[1];
          continue;
        }
        if (kw === 'prompt') { c.prompt = unq(rest); continue; }
        if (kw === 'default' || kw === 'def_bool' || kw === 'def_tristate') {
          if (kw === 'def_bool') c.type = 'bool';
          const m = /^("(?:[^"\\]|\\.)*"|\S+(?:\s*\(.*?\))?)(?:\s+if\s+(.+))?$/.exec(rest);
          if (m) c.defaults.push({ v: m[1].startsWith('"') ? { t: 'str', v: m[1].slice(1, -1).replace(/\\(.)/g, '$1') } : parseH(m[1]), cond: m[2] ? parseH(m[2]) : undefined });
          continue;
        }
        if (kw === 'depends') { c.depends.push(parseH(rest.replace(/^on\s+/, ''))); continue; }
        if (kw === 'select' || kw === 'imply') {
          const m = /^(\S+)(?:\s+if\s+(.+))?/.exec(rest);
          if (m) { c.selects.push({ sym: m[1], cond: m[2] ? parseH(m[2]) : undefined }); this.addSel(m[1], c.name, m[2] ? parseH(m[2]) : undefined); }
          continue;
        }
        if (kw === 'range') { c.range = rest; continue; }
        if (kw === 'persistent') { c.persistent = true; continue; }
        if (kw === 'set' || kw === 'option' || kw === 'visible' || kw === 'optional') continue;
      } else if (cur.k === 'comment') {
        if (kw === 'depends') { cur.depends.push(parseH(rest.replace(/^on\s+/, ''))); continue; }
      }
    }
  }

  private addSym(c: ConfigItem) {
    const l = this.symbols.get(c.name); if (l) l.push(c); else this.symbols.set(c.name, [c]);
  }
  private addSel(target: string, by: string, cond?: HExpr) {
    const l = this.selectedBy.get(target); const e = { by, cond };
    if (l) l.push(e); else this.selectedBy.set(target, [e]);
  }
}

function unq(s: string) { const m = /^"([^"]*)"/.exec(s.trim()); return m ? m[1] : s.trim(); }

/* ---------------------------------------------------------------- évaluation */
export class Evaluator {
  private cache = new Map<string, string>();
  private busy = new Set<string>();
  constructor(public db: HconfigDb, public user: Map<string, string>) { }

  invalidate() { this.cache.clear(); }

  isBool(name: string) {
    const d = this.db.symbols.get(name);
    if (d) return d.some(x => x.type === 'bool' || x.type === 'tristate');
    const u = this.user.get(name);
    return u === 'y' || u === 'n';
  }

  /** Valeur brute ('y'/'n' pour les booléens, chaîne sinon). */
  value(name: string): string {
    if (this.user.has(name)) return this.user.get(name)!;
    const c = this.cache.get(name); if (c !== undefined) return c;
    if (this.busy.has(name)) return '';
    this.busy.add(name);
    let v: string;
    try { v = this.compute(name); } finally { this.busy.delete(name); }
    this.cache.set(name, v);
    return v;
  }

  private compute(name: string): string {
    const defs = this.db.symbols.get(name);
    const bool = this.isBool(name);
    // sélection inverse
    const sel = this.db.selectedBy.get(name);
    if (sel) for (const s of sel) if (this.value(s.by) === 'y' && (!s.cond || this.test(s.cond))) return 'y';
    if (!defs) return bool ? 'n' : '';
    // dépendances
    for (const d of defs) {
      if (!this.depsOk(d)) continue;
      // membre de choix
      if (d.choice) {
        const ch = d.choice;
        const members = ch.items.filter(i => i.k === 'config') as ConfigItem[];
        const explicit = members.find(m => this.user.get(m.name) === 'y');
        if (explicit) return explicit.name === name ? 'y' : 'n';
        return ch.defaultSym === name ? 'y' : (ch.defaultSym ? 'n' : (members[0]?.name === name ? 'y' : 'n'));
      }
      for (const df of d.defaults) {
        if (df.cond && !this.test(df.cond)) continue;
        return this.valOf(df.v, bool);
      }
    }
    return bool ? 'n' : '';
  }

  depsOk(d: ConfigItem): boolean {
    for (const e of d.ctx) if (!this.test(e)) return false;
    for (const e of d.depends) if (!this.test(e)) return false;
    return true;
  }
  /** Le symbole est-il visible (dépendances satisfaites) ? */
  visible(name: string): boolean {
    const defs = this.db.symbols.get(name);
    if (!defs) return true;
    return defs.some(d => this.depsOk(d));
  }

  private valOf(e: HExpr, bool: boolean): string {
    if (e.t === 'str') return e.v;
    if (e.t === 'sym') {
      if (e.name === 'y' || e.name === 'n') return e.name;
      if (this.db.symbols.has(e.name) || this.user.has(e.name)) return this.value(e.name);
      return e.name;
    }
    return this.test(e) ? 'y' : (bool ? 'n' : '');
  }

  private atom(e: HExpr): string {
    if (e.t === 'str') return e.v;
    if (e.t === 'sym') {
      if (e.name === 'y' || e.name === 'n') return e.name;
      if (this.db.symbols.has(e.name) || this.user.has(e.name) || this.db.selectedBy.has(e.name)) return this.value(e.name);
      if (/^-?\d+$/.test(e.name) || /^0x[0-9a-f]+$/i.test(e.name)) return e.name;
      return e.name; // littéral non quoté
    }
    return this.test(e) ? 'y' : 'n';
  }

  test(e: HExpr): boolean {
    switch (e.t) {
      case 'and': return this.test(e.a) && this.test(e.b);
      case 'or': return this.test(e.a) || this.test(e.b);
      case 'not': return !this.test(e.e);
      case 'str': return e.v !== '' && e.v !== 'n';
      case 'sym': {
        if (e.name === 'y') return true;
        if (e.name === 'n') return false;
        const known = this.db.symbols.has(e.name) || this.user.has(e.name) || this.db.selectedBy.has(e.name);
        if (!known) return false;
        const v = this.value(e.name);
        return v !== '' && v !== 'n';
      }
      case 'cmp': {
        const a = this.atom(e.a), b = this.atom(e.b);
        const na = Number(a), nb = Number(b);
        const num = a !== '' && b !== '' && !isNaN(na) && !isNaN(nb);
        switch (e.op) {
          case '=': return num ? na === nb : a === b;
          case '!=': return num ? na !== nb : a !== b;
          case '<': return num ? na < nb : a < b;
          case '>': return num ? na > nb : a > b;
          case '<=': return num ? na <= nb : a <= b;
          case '>=': return num ? na >= nb : a >= b;
        }
      }
    }
    return false;
  }

  /** Liste de tous les noms de symboles connus. */
  allNames(): string[] {
    const s = new Set<string>([...this.db.symbols.keys(), ...this.user.keys(), ...this.db.selectedBy.keys()]);
    return [...s];
  }
}

/* ---------------------------------------------------------------- directives actives */
export interface ActiveDirectives {
  templates: { name: string; src: string; dst: string }[];
  files: { name: string; src: string; dst: string }[];
  lists: Map<string, string[]>;
  libraries: string[];
  includes: string[];
}

export function collectDirectives(db: HconfigDb, ev: Evaluator): ActiveDirectives {
  const out: ActiveDirectives = { templates: [], files: [], lists: new Map(), libraries: [], includes: [] };
  const walk = (items: Item[]) => {
    for (const it of items) {
      switch (it.k) {
        case 'ifblock': if (ev.test(it.cond)) walk(it.items); break;
        case 'menu': if (it.depends.every(d => ev.test(d))) walk(it.items); break;
        case 'choice': if (it.depends.every(d => ev.test(d))) walk(it.items); break;
        case 'template': case 'file': case 'add': case 'library': case 'compiler':
          if (it.cond && !ev.test(it.cond)) break;
          if (it.k === 'template') out.templates.push({ name: it.name, src: db.substitute(it.src), dst: db.symbolSubst(it.dst, ev) });
          else if (it.k === 'file') out.files.push({ name: it.name, src: db.substitute(it.src), dst: it.dst });
          else if (it.k === 'add') { const l = out.lists.get(it.dst); if (l) l.push(it.src); else out.lists.set(it.dst, [it.src]); }
          else if (it.k === 'library') out.libraries.push(db.substitute(it.src));
          else if (it.k === 'compiler' && it.dst === 'includepath') out.includes.push(db.substitute(it.src));
          break;
      }
    }
  };
  walk(db.root);
  return out;
}
