/* Chargement de la configuration d'un projet et génération du code (sans dépendance à VS Code). */
import * as fs from 'fs';
import * as path from 'path';
import { Pic32Project, GenCache } from './project';
import { MhcFile, parseMhc, writeMhc } from './mhc/mhcfile';
import { MhcModel, generate, GenResult, Renderer, mapDst } from './mhc/generator';
import { parsePinXml, PinInfo, derivedPortSymbols, derivedClockSymbols } from './device';
import { merge3 } from './merge';
import { exists, posix, readText, timestamp, writeText } from './util';

export interface LoadedConfig {
  project: Pic32Project;
  model: MhcModel;
  mhc: MhcFile;
  original: Map<string, string>;
  pins: PinInfo[];
}

export function harmonyEnv(project: Pic32Project) {
  return { harmonyRoot: project.harmonyRoot, device: project.device, dataSheetId: 'DS60001156', read: readText };
}

export function loadConfig(project: Pic32Project): LoadedConfig {
  const H = project.harmonyRoot;
  if (!exists(H + '/utilities/mhc/config/harmony.hconfig')) throw new Error(`MPLAB Harmony introuvable dans "${H}". Réglez "pic32studio.harmonyPath".`);
  let text = readText(project.mhcPath);
  if (text === undefined) {
    // pas encore de configuration : on part de la configuration par défaut du BSP de l'école
    text = readText(`${H}/bsp/pic32mx_skes/config/default.mhc`) || '';
  }
  const mhc = parseMhc(text);
  const user = new Map(mhc.values);
  const hc = project.hconfigPath;
  const model = new MhcModel(harmonyEnv(project), user, hc ? { path: hc } : undefined);
  const pinXml = readText(`${H}/utilities/mhc/pin_xml/pins/MX_795_L.xml`) || '';
  return { project, model, mhc, original: new Map(mhc.values), pins: parsePinXml(pinXml) };
}

/** Recalcule les valeurs dérivées (registres de ports, fréquences) comme le fait MHC. */
export function applyDerived(cfg: LoadedConfig) {
  const get = (n: string) => cfg.model.get(n);
  const d = { ...derivedPortSymbols(cfg.pins, get), ...derivedClockSymbols(get) };
  for (const [k, v] of Object.entries(d)) if (cfg.model.get(k) !== v) cfg.model.set(k, v);
}

export function changedSymbols(cfg: LoadedConfig): Map<string, string> {
  const ch = new Map<string, string>();
  for (const [k, v] of cfg.model.user) if (cfg.original.get(k) !== v) ch.set(k, v);
  return ch;
}

export interface WriteReport {
  created: string[]; written: string[]; merged: { path: string; conflicts: number }[];
  unchanged: string[]; keptApp: string[]; removed: string[]; keptModified: string[];
  backupDir?: string; warnings: string[]; mhcSaved: boolean;
}

const APP_FILES = /^src\/(app\d*\.[ch]|main\.c)$/;

export function generateAndWrite(cfg: LoadedConfig, opts: { renderer?: Renderer; saveMhc?: boolean } = {}): { report: WriteReport; gen: GenResult } {
  const { project, model } = cfg;
  applyDerived(cfg);
  model.set('__dummy__', ''); model.user.delete('__dummy__');
  const gen = generate(model, { configuration: project.configuration, renderer: opts.renderer });
  const report: WriteReport = { created: [], written: [], merged: [], unchanged: [], keptApp: [], removed: [], keptModified: [], warnings: [...gen.warnings], mhcSaved: false };
  const ts = timestamp();
  const backupDir = `${project.studioDir}/backups/${ts}`;
  let backedUp = false;
  const backup = (rel: string, content: string) => { writeText(`${backupDir}/${rel}`, content); backedUp = true; };
  const baseDir = `${project.studioDir}/base`;

  // Version "de base" pour la fusion : dernière génération connue, sinon génération avec la config d'origine
  let originalGen: GenResult | undefined;
  const changed = changedSymbols(cfg);
  const baseFor = (rel: string, fresh: string): string => {
    const cached = readText(`${baseDir}/${rel}`);
    if (cached !== undefined) return cached;
    if (!changed.size) return fresh;
    if (!originalGen) {
      const m0 = new MhcModel(model.env, new Map(cfg.original), project.hconfigPath ? { path: project.hconfigPath } : undefined);
      originalGen = generate(m0, { configuration: project.configuration, renderer: opts.renderer });
    }
    return originalGen.files.find(f => f.path === rel)?.content ?? fresh;
  };

  for (const f of gen.files) {
    const abs = project.abs(f.path);
    const disk = readText(abs);
    if (APP_FILES.test(f.path)) {
      if (disk === undefined) { writeText(abs, f.content); report.created.push(f.path); }
      else report.keptApp.push(f.path);
      continue;
    }
    if (disk === undefined) { writeText(abs, f.content); report.created.push(f.path); }
    else if (disk === f.content) report.unchanged.push(f.path);
    else {
      const base = baseFor(f.path, f.content);
      if (disk === base) { backup(f.path, disk); writeText(abs, f.content); report.written.push(f.path); }
      else {
        const m = merge3(base, disk, f.content, disk.includes('\r\n') ? '\r\n' : '\n');
        if (m.text === disk) report.unchanged.push(f.path);
        else { backup(f.path, disk); writeText(abs, m.text); report.merged.push({ path: f.path, conflicts: m.conflicts }); }
      }
    }
    writeText(`${baseDir}/${f.path}`, f.content);
  }

  // fichiers générés précédemment mais plus nécessaires (driver désactivé)
  const prev = project.readGenCache();
  const now = new Set(gen.files.map(f => f.path));
  if (prev) for (const rel of prev.generated) {
    if (now.has(rel) || APP_FILES.test(rel)) continue;
    const abs = project.abs(rel); const disk = readText(abs);
    if (disk === undefined) continue;
    const base = readText(`${baseDir}/${rel}`);
    if (base === undefined || base === disk) { backup(rel, disk); fs.rmSync(abs, { force: true }); fs.rmSync(`${baseDir}/${rel}`, { force: true }); report.removed.push(rel); }
    else report.keptModified.push(rel);
  }

  // configuration .mhc (format MHC, relisible par MPLAB X)
  if (opts.saveMhc !== false) {
    const ch = changedSymbols(cfg);
    if (ch.size || !exists(project.mhcPath)) {
      const old = readText(project.mhcPath);
      if (old !== undefined) backup(project.rel(project.mhcPath), old);
      const isBool = (n: string) => model.ev.isBool(n);
      const isNum = (n: string) => (model.db.symbols.get(n) || []).some(d => d.type === 'int' || d.type === 'hex');
      writeText(project.mhcPath, writeMhc(cfg.mhc, ch, isBool, isNum));
      cfg.mhc = parseMhc(readText(project.mhcPath)!);
      cfg.original = new Map(model.user);
      report.mhcSaved = true;
    }
  }

  const cache: GenCache = {
    generated: gen.files.map(f => f.path),
    harmonySources: gen.harmonySources,
    includeDirs: gen.includeDirs,
    libraries: gen.libraries,
  };
  project.writeGenCache(cache);
  if (backedUp) report.backupDir = backupDir;
  return { report, gen };
}

/** Calcule la liste des fichiers à compiler sans rien écrire (projet MPLAB importé, jamais généré ici). */
export function computeGenCache(project: Pic32Project): GenCache {
  const cfg = loadConfig(project);
  const gen = generate(cfg.model, { configuration: project.configuration, renderer: () => ({ out: new Map(), warnings: [] }) });
  // les fichiers générés présents sur le disque (même liste que MHC)
  const generated: string[] = [];
  for (const t of gen.directives.templates) {
    const rel = mapDst(t.dst, project.configuration);
    if (rel && !generated.includes(rel) && exists(project.abs(rel))) generated.push(rel);
  }
  return { generated, harmonySources: gen.harmonySources, includeDirs: gen.includeDirs, libraries: gen.libraries };
}

export function getGenCache(project: Pic32Project): GenCache {
  return project.readGenCache() || (() => { const c = computeGenCache(project); project.writeGenCache(c); return c; })();
}



/* ---------------------------------------------------------------- import de la configuration du BSP (bouton « Import » de MHC) */
export interface BspConfigFile { file: string; label: string }

/** Configurations proposées par le BSP de l'école (bsp/pic32mx_skes/<dossier>/*.mhc + fichier .name). */
export function bspConfigs(project: Pic32Project): BspConfigFile[] {
  const base = `${project.harmonyRoot}/bsp/pic32mx_skes`;
  const out: BspConfigFile[] = [];
  let dirs: string[] = [];
  try { dirs = fs.readdirSync(base, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name); } catch { return out; }
  for (const d of dirs) {
    let files: string[] = [];
    try { files = fs.readdirSync(`${base}/${d}`).filter(f => /\.mhc$/i.test(f)); } catch { continue; }
    for (const f of files) {
      const file = `${base}/${d}/${f}`;
      const label = (readText(file.replace(/\.mhc$/i, '.name')) || '').trim() || `${d}/${f}`;
      out.push({ file, label });
    }
  }
  return out;
}

const PIN_SYM = /^BSP_PIN_\d+_/;
/** Valeurs qu'apporterait l'import : seulement les broches, ou toute la configuration (sauf le nom de l'application). */
function importValues(cfg: LoadedConfig, file: string, mode: 'pins' | 'all'): Map<string, string> {
  const src = parseMhc(readText(file) || '').values;
  const vals = new Map<string, string>();
  for (const [k, v] of src) {
    if (mode === 'pins' && !PIN_SYM.test(k)) continue;
    if (/^APP_/.test(k)) continue;                // garde les noms/instances d'application du projet
    vals.set(k, v);
  }
  if (mode === 'pins') for (const k of cfg.model.user.keys()) if (PIN_SYM.test(k) && !vals.has(k)) vals.set(k, '');
  return vals;
}

/** Nombre de réglages qui changeraient, et noms de broches du BSP absents du projet. */
export function bspImportStatus(cfg: LoadedConfig, file: string) {
  const vals = importValues(cfg, file, 'pins');
  let diffs = 0, missingNames = 0, bspNames = 0;
  for (const [k, v] of vals) {
    const cur = cfg.model.get(k) ?? '';
    if (cur !== v) diffs++;
    if (/_FUNCTION_NAME$/.test(k) && v) { bspNames++; if (cur !== v) missingNames++; }
  }
  return { diffs, missingNames, bspNames, imported: missingNames === 0 };
}

/** Applique l'import (dans le modèle en mémoire : à enregistrer avec « Générer le code », annulable avec « Annuler »). */
export function importBsp(cfg: LoadedConfig, file: string, mode: 'pins' | 'all'): number {
  const vals = importValues(cfg, file, mode);
  const todo = [...vals].filter(([k, v]) => (cfg.model.get(k) ?? '') !== v);
  for (const [k, v] of todo) cfg.model.user.set(k, v);
  cfg.model.ev.invalidate();
  applyDerived(cfg);
  return todo.length;
}
