/* Compilation incrémentale avec XC32 (mêmes options que le Makefile généré par MPLAB X en "production"). */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as crypto from 'crypto';
import { spawn } from 'child_process';
import { Pic32Project, GenCache } from './project';
import { Toolchain } from './toolchain';
import { exists, mtime, posix, readText, writeText } from './util';
import { ccFlags, ldFlags } from './compilerOptions';

export interface BuildDiagnostic { file?: string; line?: number; col?: number; severity: 'error' | 'warning' | 'note'; message: string }
export interface MemoryUsage { flashUsed: number; flashTotal: number; ramUsed: number; ramTotal: number }
export interface BuildResult {
  ok: boolean; hex?: string; elf?: string; map?: string;
  diagnostics: BuildDiagnostic[]; memory?: MemoryUsage;
  compiled: number; total: number; durationMs: number; notInBuild: string[]; cancelled?: boolean;
}
export interface BuildOptions {
  project: Pic32Project; gen: GenCache; tc: Toolchain;
  rebuild?: boolean; jobs?: number; debug?: boolean;
  options?: Record<string, string>;   // options XC32 (sinon lues dans le projet)
  log: (line: string) => void;
  isCancelled?: () => boolean;
}

const exe = (n: string) => process.platform === 'win32' ? n + '.exe' : n;

export function parseDiagnostics(text: string): BuildDiagnostic[] {
  const out: BuildDiagnostic[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.trim();
    let m = /^((?:[A-Za-z]:)?[^:]+):(\d+):(?:(\d+):)?\s*(fatal error|error|warning|note|remark):\s*(.*)$/.exec(l);
    if (m) {
      out.push({ file: posix(m[1]), line: Number(m[2]), col: m[3] ? Number(m[3]) : 1, severity: m[4] === 'warning' ? 'warning' : (m[4] === 'note' || m[4] === 'remark') ? 'note' : 'error', message: m[5] });
      continue;
    }
    m = /^((?:[A-Za-z]:)?[^:]+):(\d+):\s*(undefined reference to .*|multiple definition of .*)$/.exec(l);
    if (m) { out.push({ file: posix(m[1]), line: Number(m[2]), col: 1, severity: 'error', message: m[3] }); continue; }
    m = /^((?:[A-Za-z]:)?[^:]+\.(?:o|c)):\(.*?\):\s*(undefined reference to .*|multiple definition of .*)$/.exec(l);
    if (m) { out.push({ severity: 'error', message: `${path.basename(m[1])}: ${m[2]}` }); continue; }
    if (/(^|\s)(error|Error):\s/.test(l) && !/^make/.test(l)) out.push({ severity: 'error', message: l });
  }
  return out;
}

/** Lit un fichier de dépendances .d (format make) et renvoie la liste des fichiers. */
export function parseDepFile(text: string): string[] {
  const joined = text.replace(/\\\r?\n/g, ' ');
  const deps: string[] = [];
  for (const line of joined.split(/\r?\n/)) {
    const i = line.search(/:\s/);
    if (i < 0) continue;
    const rhs = line.slice(i + 1);
    const toks = rhs.match(/(?:\\ |[^\s])+/g) || [];
    for (const t of toks) deps.push(t.replace(/\\ /g, ' '));
  }
  return [...new Set(deps)];
}

function objPathFor(project: Pic32Project, src: string): string {
  const H = project.harmonyRoot.toLowerCase() + '/';
  const fw = project.fwDir.toLowerCase() + '/';
  const s = posix(src);
  let rel: string;
  if (s.toLowerCase().startsWith(fw)) rel = 'fw/' + s.slice(fw.length);
  else if (s.toLowerCase().startsWith(H)) rel = 'harmony/' + s.slice(H.length);
  else rel = 'ext/' + crypto.createHash('md5').update(s).digest('hex').slice(0, 8) + '/' + path.basename(s);
  return `${project.buildDir}/obj/${rel.replace(/\.[^.]+$/, '')}.o`;
}

function run(cmd: string, args: string[], cwd: string): Promise<{ code: number; out: string }> {
  return new Promise(resolve => {
    let out = '';
    let p;
    try { p = spawn(cmd, args, { cwd, windowsHide: true }); }
    catch (e: any) { resolve({ code: -1, out: String(e.message || e) }); return; }
    p.stdout.on('data', d => out += d.toString());
    p.stderr.on('data', d => out += d.toString());
    p.on('error', e => { out += String(e.message); resolve({ code: -1, out }); });
    p.on('close', code => resolve({ code: code ?? -1, out }));
  });
}

export function compilerCommand(o: BuildOptions, src: string, obj: string, includes: string[]): { cmd: string; args: string[] } {
  const { project, tc } = o;
  const proc = project.device.replace(/^PIC/i, '');
  const v = Number((tc.xc32Version || 'v2.50').replace(/[^\d.]/g, '').split('.')[0]) || 2;
  const isCpp = /\.cpp$/i.test(src); const isAsm = /\.s$/i.test(src);
  const cmd = path.join(tc.xc32Bin || '', exe(isCpp ? 'xc32-g++' : 'xc32-gcc'));
  const opts = o.options || project.compilerOptions();
  const f = ccFlags(opts, isAsm);
  const args: string[] = [...f.pre.filter(a => a === '-g')];
  if (o.debug) { if (!args.includes('-g')) args.push('-g'); args.push('-D__DEBUG', '-fframe-base-loclist'); }
  args.push('-x', isAsm ? 'assembler-with-cpp' : isCpp ? 'c++' : 'c', '-c', `-mprocessor=${proc}`);
  args.push(...f.pre.filter(a => a !== '-g'));
  for (const i of includes) args.push(`-I${i}`);
  args.push('-MP', '-MMD', '-MF', obj.replace(/\.o$/, '.o.d'), '-o', obj, src);
  args.push(`-DXPRJ_${project.configuration}=${project.configuration}`);
  for (const d of project.defines()) args.push(`-D${d}`);
  if (v < 3) args.push('-no-legacy-libc');
  if (tc.dfp) args.push(`-mdfp=${tc.dfp}`);
  args.push(...f.post);
  return { cmd, args };
}

export async function build(o: BuildOptions): Promise<BuildResult> {
  const t0 = Date.now();
  const { project, gen, tc, log } = o;
  if (!o.options) o = { ...o, options: project.compilerOptions() };
  const res: BuildResult = { ok: false, diagnostics: [], compiled: 0, total: 0, durationMs: 0, notInBuild: [] };
  if (!tc.xc32Bin) { res.diagnostics.push({ severity: 'error', message: 'Compilateur XC32 introuvable. Réglez "pic32studio.xc32Path".' }); return res; }
  const { sources, notInBuild } = project.buildSources(gen);
  res.notInBuild = notInBuild; res.total = sources.length;
  const includes = project.includeDirs(gen);
  const statePath = `${project.buildDir}/state.json`;
  let state: Record<string, string> = {};
  try { state = JSON.parse(readText(statePath) || '{}'); } catch { state = {}; }
  if (o.rebuild) { fs.rmSync(project.buildDir, { recursive: true, force: true }); state = {}; }

  // 1. compilation
  const todo: { src: string; obj: string; cmd: string; args: string[]; key: string }[] = [];
  const objs: string[] = [];
  for (const src of sources) {
    const obj = objPathFor(project, src);
    const { cmd, args } = compilerCommand(o, src, obj, includes);
    const key = crypto.createHash('md5').update(cmd + '\0' + args.join('\0')).digest('hex');
    objs.push(obj);
    let stale = !exists(obj) || state[obj] !== key;
    if (!stale) {
      const om = mtime(obj);
      const dt = readText(obj.replace(/\.o$/, '.o.d'));
      const deps = dt ? parseDepFile(dt) : [src];
      const absd = (d: string) => path.isAbsolute(d) ? d : path.resolve(project.fwDir, d);
      if (!dt || deps.some(d => mtime(absd(d)) > om || !exists(absd(d)))) stale = true;
    }
    if (stale) todo.push({ src, obj, cmd, args, key });
  }
  log(`> ${sources.length} fichier(s) source, ${todo.length} à compiler`);
  const jobs = Math.max(1, o.jobs || os.cpus().length);
  let idx = 0; let failed = false;
  const worker = async () => {
    while (idx < todo.length) {
      if (o.isCancelled?.()) return;
      const t = todo[idx++];
      fs.mkdirSync(path.dirname(t.obj), { recursive: true });
      log(`  CC ${project.rel(t.src).startsWith('..') ? path.basename(t.src) : project.rel(t.src)}`);
      const r = await run(t.cmd, t.args, project.fwDir);
      if (r.out.trim()) log(r.out.replace(/\s+$/, ''));
      res.diagnostics.push(...parseDiagnostics(r.out));
      if (r.code === 0) { state[t.obj] = t.key; res.compiled++; }
      else { failed = true; delete state[t.obj]; try { fs.unlinkSync(t.obj); } catch { /* */ } }
    }
  };
  await Promise.all(Array.from({ length: Math.min(jobs, todo.length) }, worker));
  writeText(statePath, JSON.stringify(state));
  if (o.isCancelled?.()) { res.cancelled = true; res.durationMs = Date.now() - t0; return res; }
  if (failed) { res.durationMs = Date.now() - t0; return res; }

  // 2. édition de liens
  const dist = `${project.buildDir}/dist`;
  fs.mkdirSync(dist, { recursive: true });
  const base = project.name.replace(/[^\w.-]+/g, '_');
  const elf = `${dist}/${base}.elf`, map = `${dist}/${base}.map`, memxml = `${dist}/memoryfile.xml`;
  const proc = project.device.replace(/^PIC/i, '');
  const libs = project.libraries(gen);
  const ldNeeded = !exists(elf) || res.compiled > 0 || objs.some(f => mtime(f) > mtime(elf)) || libs.some(l => mtime(l) > mtime(elf));
  const v = Number((tc.xc32Version || 'v2.50').replace(/[^\d.]/g, '').split('.')[0]) || 2;
  if (ldNeeded) {
    const lo = ldFlags(o.options || project.compilerOptions());
    const wl = [`--defsym=__MPLAB_BUILD=1`];
    if (o.debug) wl.push('--defsym=__MPLAB_DEBUG=1', '--defsym=__DEBUG=1', '-D=__DEBUG_D');
    wl.push(...lo.wl, '--no-code-in-dinit', '--no-dinit-in-serial-mem', `-Map=${map}`, '--memorysummary', memxml);
    const args = [`-mprocessor=${proc}`, ...lo.driver];
    if (o.debug && !args.includes('-g')) args.push('-g');
    args.push('-o', elf, ...objs, ...libs, `-DXPRJ_${project.configuration}=${project.configuration}`);
    if (v < 3) args.push('-no-legacy-libc');
    args.push('-Wl,' + wl.join(','));
    if (tc.dfp) args.push(`-mdfp=${tc.dfp}`);
    let finalArgs = args;
    if (args.join(' ').length > 24000) {
      const rsp = `${project.buildDir}/link.rsp`;
      writeText(rsp, args.map(a => /[\s"]/.test(a) ? `"${a.replace(/\\/g, '/').replace(/"/g, '\\"')}"` : a).join('\n'));
      finalArgs = [`@${rsp}`];
    }
    log(`  LD ${path.basename(elf)}`);
    const r = await run(path.join(tc.xc32Bin, exe('xc32-gcc')), finalArgs, project.fwDir);
    if (r.out.trim()) log(r.out.replace(/\s+$/, ''));
    res.diagnostics.push(...parseDiagnostics(r.out));
    if (r.code !== 0) { res.durationMs = Date.now() - t0; return res; }
    // 3. .hex
    const h = await run(path.join(tc.xc32Bin, exe('xc32-bin2hex')), [elf], project.fwDir);
    if (h.code !== 0) { log(h.out); res.diagnostics.push({ severity: 'error', message: 'xc32-bin2hex a échoué' }); res.durationMs = Date.now() - t0; return res; }
  } else log('  (édition de liens à jour)');
  res.ok = true; res.elf = elf; res.map = map; res.hex = elf.replace(/\.elf$/, '.hex');
  res.memory = parseMemory(readText(memxml) || '');
  res.durationMs = Date.now() - t0;
  return res;
}

export function parseMemory(xml: string): MemoryUsage | undefined {
  const get = (name: string) => {
    const m = new RegExp(`<memory\\s+name="${name}"[^>]*>([\\s\\S]*?)</memory>`).exec(xml);
    if (!m) return undefined;
    const n = (t: string) => Number((new RegExp(`<${t}>\\s*(\\d+)\\s*</${t}>`).exec(m[1]) || [])[1] || 0);
    return { used: n('used'), length: n('length') };
  };
  const p = get('program'), d = get('data');
  if (!p && !d) return undefined;
  return { flashUsed: p?.used || 0, flashTotal: p?.length || 0, ramUsed: d?.used || 0, ramTotal: d?.length || 0 };
}
