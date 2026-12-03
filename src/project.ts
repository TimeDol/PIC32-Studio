/* Modèle de projet PIC32 (dossier "firmware" façon MPLAB Harmony). */
import * as fs from 'fs';
import * as path from 'path';
import { exists, isDir, listDirs, posix, readText, walkFiles, writeText } from './util';
import { MplabProject, readMplabProject } from './mplabx';
import { CompilerValues, defaultValues, macros, readMplabValues, writeMplabValues } from './compilerOptions';

export interface ProjectSettings {
  name?: string;
  configuration?: string;
  device?: string;
  extraSources?: string[];    // chemins relatifs au dossier firmware
  excluded?: string[];        // chemins relatifs au dossier firmware
  ignoredNew?: string[];      // fichiers .c volontairement hors build
  includeDirs?: string[];
  defines?: string[];
  optimization?: string;     // ancien réglage (remplacé par compiler)
  compiler?: CompilerValues;  // options XC32 (projet sans MPLAB X, ou si la synchro MPLAB X est désactivée)
}

export interface GenCache {
  generated: string[];        // chemins relatifs (src/...)
  harmonySources: string[];   // absolus
  includeDirs: string[];
  libraries: string[];
}

export const STUDIO_DIR = '.pic32studio';
const SRC_EXT = /\.(c|cpp|S|s)$/;

export class Pic32Project {
  fwDir: string;
  name: string;
  configuration = 'default';
  device = 'PIC32MX795F512L';
  mplab?: MplabProject;
  settings: ProjectSettings = {};

  constructor(fwDir: string, public harmonyRootSetting?: string) {
    this.fwDir = posix(fwDir);
    const xDir = listDirs(fwDir).find(d => /\.X$/i.test(d) && exists(path.join(fwDir, d, 'nbproject', 'configurations.xml')));
    if (xDir) this.mplab = readMplabProject(path.join(fwDir, xDir));
    this.loadSettings();
    this.name = this.settings.name || this.mplab?.name || path.basename(path.dirname(this.fwDir)) || 'projet';
    if (this.mplab?.device) this.device = this.mplab.device;
    if (this.settings.device) this.device = this.settings.device;
    const confs = listDirs(path.join(fwDir, 'src', 'system_config'));
    this.configuration = this.settings.configuration || (confs.includes('default') ? 'default' : confs[0] || 'default');
  }

  /** Cherche un dossier firmware à partir d'un dossier ouvert dans VS Code. */
  static locate(start: string, depth = 3): string | undefined {
    const isFw = (d: string) => exists(path.join(d, STUDIO_DIR, 'project.json')) ||
      listDirs(d).some(x => /\.X$/i.test(x) && exists(path.join(d, x, 'nbproject', 'configurations.xml'))) ||
      listDirs(path.join(d, 'src', 'system_config')).some(c => exists(path.join(d, 'src', 'system_config', c, `${c}.mhc`)) || exists(path.join(d, 'src', 'system_config', c, 'default.mhc')));
    const queue: [string, number][] = [[start, 0]];
    while (queue.length) {
      const [d, n] = queue.shift()!;
      if (isFw(d)) return d;
      if (n < depth) for (const c of listDirs(d)) if (!c.startsWith('.') && c !== 'node_modules' && !/\.X$/i.test(c)) queue.push([path.join(d, c), n + 1]);
    }
    // remonter (si un fichier source est ouvert dans firmware/src/...)
    let d = start;
    for (let i = 0; i < 6; i++) { const p = path.dirname(d); if (p === d) break; d = p; if (isFw(d)) return d; }
    return undefined;
  }

  get studioDir() { return posix(path.join(this.fwDir, STUDIO_DIR)); }
  get srcDir() { return this.fwDir + '/src'; }
  get configDir() { return `${this.fwDir}/src/system_config/${this.configuration}`; }
  get mhcPath() {
    const a = `${this.configDir}/${this.configuration}.mhc`;
    return exists(a) ? a : `${this.configDir}/default.mhc`;
  }
  get hconfigPath(): string | undefined {
    const f = fs.readdirSync(this.fwDir).find(n => /\.hconfig$/i.test(n));
    return f ? `${this.fwDir}/${f}` : undefined;
  }
  get buildDir() { return `${this.studioDir}/build`; }

  /** Racine Harmony : réglage, ou déduite des chemins d'include du projet MPLAB X. */
  get harmonyRoot(): string {
    if (this.harmonyRootSetting && exists(this.harmonyRootSetting)) return posix(this.harmonyRootSetting).replace(/\/$/, '');
    const fromInc = this.mplab?.includeDirs.find(d => /\/framework$/.test(d) && !/system_config/.test(d));
    if (fromInc && exists(path.dirname(fromInc) + '/bsp')) return posix(path.dirname(fromInc));
    let d = this.fwDir;
    for (let i = 0; i < 8; i++) { if (exists(d + '/framework') && exists(d + '/bsp') && exists(d + '/utilities/mhc')) return d; const p = posix(path.dirname(d)); if (p === d) break; d = p; }
    return posix(this.harmonyRootSetting || 'C:/microchip/harmony/v2_06');
  }

  loadSettings() {
    const t = readText(path.join(this.fwDir, STUDIO_DIR, 'project.json'));
    if (t) { try { this.settings = JSON.parse(t); } catch { /* fichier corrompu : on ignore */ } }
  }
  saveSettings() { writeText(path.join(this.fwDir, STUDIO_DIR, 'project.json'), JSON.stringify(this.settings, null, 2)); }

  readGenCache(): GenCache | undefined {
    const t = readText(path.join(this.studioDir, 'generated.json'));
    if (!t) return undefined;
    try { return JSON.parse(t); } catch { return undefined; }
  }
  writeGenCache(c: GenCache) { writeText(path.join(this.studioDir, 'generated.json'), JSON.stringify(c, null, 2)); }

  abs(rel: string) { return posix(path.resolve(this.fwDir, rel)); }
  rel(abs: string) { return posix(path.relative(this.fwDir, abs)); }

  /** Fichiers .c/.S de l'utilisateur sous src/ (hors system_config). */
  userSourceCandidates(): string[] {
    return walkFiles(this.srcDir, r => SRC_EXT.test(r) && !r.startsWith('system_config/')).map(r => posix(`${this.srcDir}/${r}`));
  }

  /** Liste complète des sources à compiler. */
  buildSources(gen: GenCache): { sources: string[]; notInBuild: string[] } {
    const seen = new Set<string>(); const out: string[] = [];
    const push = (p: string) => { const k = posix(p).toLowerCase(); if (seen.has(k) || !exists(p)) return; seen.add(k); out.push(posix(p)); };
    const excluded = new Set((this.settings.excluded || []).map(r => this.abs(r).toLowerCase()));
    const keep = (p: string) => !excluded.has(posix(p).toLowerCase());
    // 1. fichiers générés
    for (const r of gen.generated) if (SRC_EXT.test(r)) { const p = this.abs(r); if (keep(p)) push(p); }
    // 2. fichiers Harmony (BSP, framework)
    for (const p of gen.harmonySources) if (keep(p)) push(p);
    // 3. fichiers de l'utilisateur
    const userList: string[] = [];
    if (this.mplab) {
      for (const it of this.mplab.items) {
        if (!SRC_EXT.test(it.path) || it.folder === 'ExternalFiles') continue;
        if (it.path.toLowerCase().startsWith((this.srcDir + '/system_config/').toLowerCase())) continue;
        userList.push(it.path);
      }
    } else userList.push(...this.userSourceCandidates());
    for (const r of this.settings.extraSources || []) userList.push(this.abs(r));
    for (const p of userList) if (keep(p)) push(p);
    // fichiers .c présents dans src/ mais absents du build
    const ignored = new Set((this.settings.ignoredNew || []).map(r => this.abs(r).toLowerCase()));
    const notInBuild = this.userSourceCandidates().filter(p => !seen.has(p.toLowerCase()) && !excluded.has(p.toLowerCase()) && !ignored.has(p.toLowerCase()));
    return { sources: out, notInBuild };
  }

  includeDirs(gen: GenCache): string[] {
    const H = this.harmonyRoot;
    const base = this.mplab?.includeDirs.length ? this.mplab.includeDirs : [
      this.srcDir, this.configDir, `${this.srcDir}/default`, `${H}/framework`, `${this.configDir}/framework`, `${H}/bsp/pic32mx_skes`];
    const all = [...base, ...gen.includeDirs, ...(this.settings.includeDirs || []).map(r => this.abs(r))];
    const seen = new Set<string>(); const out: string[] = [];
    for (const d of all) { const k = posix(d).toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push(posix(d)); } }
    return out;
  }

  libraries(gen: GenCache): string[] {
    const all = [...(this.mplab?.linkerLibs || []), ...gen.libraries];
    const seen = new Set<string>(); const out: string[] = [];
    for (const d of all) { const k = posix(d).toLowerCase(); if (!seen.has(k) && exists(d)) { seen.add(k); out.push(posix(d)); } }
    return out;
  }

  /** Options XC32 effectives : défauts < configurations.xml (relu à chaque fois) < project.json. */
  compilerOptions(): CompilerValues {
    const v = defaultValues();
    if (this.mplab) Object.assign(v, readMplabValues(this.mplab.xDir));
    if (this.settings.optimization !== undefined) v['C32/optimization-level'] = this.settings.optimization;
    Object.assign(v, this.settings.compiler || {});
    return v;
  }
  /** Où sont enregistrées les options : dans le projet MPLAB X (partagées avec MPLAB X) ou dans project.json. */
  compilerTarget(syncMplab = true): 'mplab' | 'json' { return this.mplab && syncMplab ? 'mplab' : 'json'; }
  saveCompilerOptions(values: CompilerValues, syncMplab = true) {
    if (this.compilerTarget(syncMplab) === 'mplab') {
      writeMplabValues(this.mplab!.xDir, values);
      delete this.settings.compiler; delete this.settings.optimization;
    } else {
      const d = defaultValues();
      this.settings.compiler = Object.fromEntries(Object.entries(values).filter(([k, x]) => d[k] !== x));
      delete this.settings.optimization;
    }
    this.saveSettings();
  }

  defines(): string[] { return [...new Set([...macros(this.compilerOptions()), ...(this.settings.defines || [])])]; }
  optimization(): string { return this.compilerOptions()['C32/optimization-level'] || ''; }
}
