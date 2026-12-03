/* PIC32 Studio – extension VS Code pour le PIC32MX795F512L (MPLAB Harmony v2 + BSP ETML-ES). */
import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { Pic32Project, STUDIO_DIR } from './project';
import { detectToolchain, Toolchain, PROGRAMMERS } from './toolchain';
import { build, BuildResult } from './build';
import { flash } from './flash';
import { generateAndWrite, getGenCache, LoadedConfig, loadConfig } from './codegenCore';
import { makeJavaRenderer } from './mhc/javaRenderer';
import { Renderer } from './mhc/generator';
import { ConfigPanel } from './configPanel';
import { ProjectTree } from './treeView';
import { writeIntellisense } from './intellisense';
import { createNewProject } from './newProject';
import { addMissingItems } from './mplabx';
import { createMplabForProject } from './mplabxCreate';
import { exists, posix, readText } from './util';

let output: vscode.OutputChannel;
let diagnostics: vscode.DiagnosticCollection;
let statusProject: vscode.StatusBarItem, statusBuild: vscode.StatusBarItem, statusFlash: vscode.StatusBarItem, statusMem: vscode.StatusBarItem;
let project: Pic32Project | undefined;
let tree: ProjectTree;
let lastBuild: BuildResult | undefined;
let busy = false;

const cfg = () => vscode.workspace.getConfiguration('pic32studio');

function toolchain(): Toolchain {
  return detectToolchain({
    xc32Path: cfg().get<string>('xc32Path') || undefined, mplabxPath: cfg().get<string>('mplabxPath') || undefined,
    dfpPath: cfg().get<string>('dfpPath') || undefined,
    xc32Version: project?.mplab?.toolchainVersion, dfpVersion: project?.mplab?.dfpVersion,
  });
}

function findProject(): Pic32Project | undefined {
  const harmony = cfg().get<string>('harmonyPath') || undefined;
  const cands: string[] = [];
  const ed = vscode.window.activeTextEditor?.document.uri;
  if (ed?.scheme === 'file') cands.push(path.dirname(ed.fsPath));
  for (const f of vscode.workspace.workspaceFolders || []) cands.push(f.uri.fsPath);
  for (const c of cands) {
    const fw = Pic32Project.locate(c);
    if (fw) return new Pic32Project(fw, harmony);
  }
  return undefined;
}

function refreshProject() {
  project = findProject();
  vscode.commands.executeCommand('setContext', 'pic32studio.active', !!project);
  if (project) {
    statusProject.text = `$(circuit-board) ${project.name}`;
    statusProject.tooltip = `${project.device}\n${project.fwDir}\nHarmony : ${project.harmonyRoot}`;
    statusProject.show(); statusBuild.show(); statusFlash.show();
  } else { statusProject.hide(); statusBuild.hide(); statusFlash.hide(); statusMem.hide(); }
  tree?.setProject(project, lastBuild);
}

function requireProject(): Pic32Project {
  if (!project) refreshProject();
  if (!project) throw new Error('Aucun projet PIC32 trouvé dans l’espace de travail. Ouvrez le dossier "firmware" d’un projet (ou créez-en un avec "PIC32 : Nouveau projet").');
  return project;
}

function renderer(): Renderer | undefined {
  if (cfg().get<string>('codegenEngine') !== 'java') return undefined;
  const tc = toolchain();
  const p = requireProject();
  const jar = `${p.harmonyRoot}/utilities/mhc/lib/freemarker.jar`;
  const java = cfg().get<string>('javaPath') || tc.java || 'java';
  if (!exists(jar)) { output.appendLine('freemarker.jar introuvable : moteur intégré utilisé.'); return undefined; }
  return makeJavaRenderer(java, jar, path.join(extCtx.extensionPath, 'java'));
}

let extCtx: vscode.ExtensionContext;

/* ------------------------------------------------------------------ génération */
async function runGenerate(c?: LoadedConfig) {
  const p = requireProject();
  const conf = c || loadConfig(p);
  if (busy) { vscode.window.showWarningMessage('Une opération est déjà en cours.'); return; }
  busy = true;
  try {
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'Génération du code Harmony…' }, async () => {
      // laisser la notification s'afficher
      await new Promise(r => setTimeout(r, 30));
      const { report, gen } = generateAndWrite(conf, { renderer: renderer() });
      output.appendLine(`\n=== Génération (${new Date().toLocaleTimeString()}) ===`);
      for (const f of report.created) output.appendLine(`  + ${f}`);
      for (const f of report.written) output.appendLine(`  ~ ${f}`);
      for (const f of report.merged) output.appendLine(`  ⇄ ${f.path}${f.conflicts ? `  (${f.conflicts} conflit(s) !)` : ' (votre code a été conservé)'}`);
      for (const f of report.removed) output.appendLine(`  - ${f}`);
      for (const f of report.keptModified) output.appendLine(`  ! ${f} n'est plus généré mais contient vos modifications : conservé`);
      for (const w of [...new Set(report.warnings)].filter(w => !/framework\/net\//.test(w))) output.appendLine(`  ⚠ ${w}`);
      if (report.backupDir) output.appendLine(`  Sauvegarde des fichiers remplacés : ${report.backupDir}`);
      // garder le projet MPLAB X à jour (pour le débogage)
      if (p.mplab && cfg().get<boolean>('updateMplabProject', true)) {
        const files = [...gen.files.map(f => ({ abs: p.abs(f.path), header: /\.h$/.test(f.path) })).filter(f => !/\/(app\d*\.[ch]|main\.c)$/.test(f.abs)),
          ...gen.harmonySources.map(s => ({ abs: s, header: false }))];
        const n = addMissingItems(p.mplab.xDir, files);
        if (n) output.appendLine(`  ${n} fichier(s) ajouté(s) au projet MPLAB X (${path.basename(p.mplab.xDir)})`);
      }
      writeIntellisense(p, getGenCache(p), toolchain());
      const total = report.created.length + report.written.length + report.merged.length + report.removed.length;
      const conflicts = report.merged.filter(m => m.conflicts);
      if (conflicts.length) {
        const a = await vscode.window.showWarningMessage(`Génération terminée avec ${conflicts.length} fichier(s) en conflit : vérifiez les marqueurs <<<<<<<.`, 'Ouvrir');
        if (a) for (const c2 of conflicts) vscode.window.showTextDocument(vscode.Uri.file(p.abs(c2.path)), { preview: false });
      } else {
        vscode.window.showInformationMessage(total ? `Code généré : ${total} fichier(s) mis à jour${report.merged.length ? `, votre code conservé dans ${report.merged.length} fichier(s)` : ''}.` : 'Code généré : aucun changement.', 'Détails')
          .then(a => a && output.show(true));
      }
    });
  } finally { busy = false; tree.setProject(project, lastBuild); }
}

/* ------------------------------------------------------------------ compilation */
function toDiagnostics(res: BuildResult, p: Pic32Project) {
  diagnostics.clear();
  const map = new Map<string, vscode.Diagnostic[]>();
  for (const d of res.diagnostics) {
    if (!d.file) continue;
    const file = path.isAbsolute(d.file) ? d.file : path.resolve(p.fwDir, d.file);
    const line = Math.max(0, (d.line || 1) - 1), col = Math.max(0, (d.col || 1) - 1);
    const diag = new vscode.Diagnostic(new vscode.Range(line, col, line, 1000), d.message,
      d.severity === 'error' ? vscode.DiagnosticSeverity.Error : d.severity === 'warning' ? vscode.DiagnosticSeverity.Warning : vscode.DiagnosticSeverity.Information);
    diag.source = 'xc32';
    const k = vscode.Uri.file(file).toString();
    (map.get(k) || map.set(k, []).get(k)!).push(diag);
  }
  for (const [k, v] of map) diagnostics.set(vscode.Uri.parse(k), v);
}

async function runBuild(rebuild = false): Promise<BuildResult | undefined> {
  const p = requireProject();
  if (busy) { vscode.window.showWarningMessage('Une opération est déjà en cours.'); return; }
  if (cfg().get<boolean>('saveBeforeBuild', true)) await vscode.workspace.saveAll(false);
  const tc = toolchain();
  if (!tc.xc32Bin) {
    const a = await vscode.window.showErrorMessage('Compilateur XC32 introuvable.', 'Choisir le dossier XC32…');
    if (a) await pickFolderSetting('xc32Path', 'Dossier d’installation de XC32 (ex. C:\\Program Files\\Microchip\\xc32\\v2.50)');
    return;
  }
  busy = true;
  output.clear(); output.show(true);
  output.appendLine(`=== ${rebuild ? 'Recompilation complète' : 'Compilation'} de ${p.name} (${p.device}) ===`);
  output.appendLine(`XC32 : ${tc.xc32Bin}${tc.dfp ? `\nDFP  : ${tc.dfp}` : ''}`);
  statusBuild.text = '$(sync~spin) Compilation…';
  let cancelled = false;
  try {
    const gen = getGenCache(p);
    const res = await vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: 'Compilation PIC32', cancellable: true }, async (_pr, tok) =>
      build({ project: p, gen, tc, rebuild, log: l => output.appendLine(l), isCancelled: () => (cancelled = tok.isCancellationRequested), jobs: cfg().get<number>('parallelJobs') || undefined }));
    lastBuild = res;
    toDiagnostics(res, p);
    const errs = res.diagnostics.filter(d => d.severity === 'error').length, warns = res.diagnostics.filter(d => d.severity === 'warning').length;
    output.appendLine('');
    if (res.cancelled) output.appendLine('Compilation annulée.');
    else if (res.ok) {
      const mem = res.memory;
      output.appendLine(`COMPILATION RÉUSSIE en ${(res.durationMs / 1000).toFixed(1)} s (${res.compiled}/${res.total} fichiers compilés, ${warns} avertissement(s))`);
      if (mem) output.appendLine(`Mémoire : Flash ${mem.flashUsed} / ${mem.flashTotal} octets (${(100 * mem.flashUsed / (mem.flashTotal || 1)).toFixed(1)} %), RAM ${mem.ramUsed} / ${mem.ramTotal} octets (${(100 * mem.ramUsed / (mem.ramTotal || 1)).toFixed(1)} %)`);
      output.appendLine(`Fichier .hex : ${res.hex}`);
      if (mem) { statusMem.text = `$(database) Flash ${(100 * mem.flashUsed / (mem.flashTotal || 1)).toFixed(0)} % · RAM ${(100 * mem.ramUsed / (mem.ramTotal || 1)).toFixed(0)} %`; statusMem.show(); }
    } else output.appendLine(`ÉCHEC DE LA COMPILATION : ${errs} erreur(s), ${warns} avertissement(s)`);
    if (!res.ok && !res.cancelled) vscode.commands.executeCommand('workbench.actions.view.problems');
    if (res.notInBuild.length) {
      const names = res.notInBuild.map(f => p.rel(f)).join(', ');
      vscode.window.showWarningMessage(`Fichier(s) présent(s) dans src mais non compilé(s) : ${names}`, 'Ajouter au build', 'Ignorer').then(a => {
        if (a === 'Ajouter au build') { p.settings.extraSources = [...new Set([...(p.settings.extraSources || []), ...res.notInBuild.map(f => p.rel(f))])]; p.saveSettings(); }
        else if (a === 'Ignorer') { p.settings.ignoredNew = [...new Set([...(p.settings.ignoredNew || []), ...res.notInBuild.map(f => p.rel(f))])]; p.saveSettings(); }
      });
    }
    return res;
  } finally {
    busy = false;
    statusBuild.text = '$(play) Compiler';
    tree.setProject(project, lastBuild);
  }
}

async function chooseProgrammer(): Promise<string | undefined> {
  const pick = await vscode.window.showQuickPick(PROGRAMMERS.map(p => ({ label: p.label, description: p.id, id: p.id })), { placeHolder: 'Programmateur utilisé' });
  if (!pick) return undefined;
  await cfg().update('programmer', pick.id, vscode.ConfigurationTarget.Global);
  return pick.id;
}

async function runFlash(buildFirst = true) {
  const p = requireProject();
  let res = lastBuild;
  if (buildFirst) { res = await runBuild(false); if (!res?.ok) return; }
  const hex = res?.hex && exists(res.hex) ? res.hex : `${p.buildDir}/dist/${p.name.replace(/[^\w.-]+/g, '_')}.hex`;
  if (!exists(hex)) { vscode.window.showErrorMessage('Aucun fichier .hex : compilez d’abord le projet.'); return; }
  const tc = toolchain();
  const ipe = cfg().get<string>('ipecmdPath') || tc.ipecmd;
  if (!ipe || !exists(ipe)) {
    const a = await vscode.window.showErrorMessage('ipecmd (MPLAB IPE) introuvable.', 'Choisir le dossier MPLAB X…');
    if (a) await pickFolderSetting('mplabxPath', 'Dossier MPLAB X (ex. C:\\Program Files\\Microchip\\MPLABX\\v6.15)');
    return;
  }
  let tool = cfg().get<string>('programmer') || p.mplab?.programmer;
  if (!tool) tool = await chooseProgrammer();
  if (!tool) return;
  busy = true;
  statusFlash.text = '$(sync~spin) Programmation…';
  output.show(true);
  output.appendLine(`\n=== Programmation (${PROGRAMMERS.find(x => x.id === tool)?.label || tool}) ===`);
  try {
    const r = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'Programmation de la carte…' }, () =>
      flash({ ipecmd: ipe, hex, device: p.device, tool: tool!, powerTarget: cfg().get<boolean>('powerTargetFromTool'), voltage: cfg().get<string>('targetVoltage'), cwd: `${p.buildDir}/ipe`, log: l => output.appendLine(l) }));
    if (r.ok) vscode.window.showInformationMessage('Carte programmée avec succès.');
    else vscode.window.showErrorMessage('Échec de la programmation : voir la sortie "PIC32 Studio".', 'Changer de programmateur').then(a => a && chooseProgrammer());
  } finally { busy = false; statusFlash.text = '$(zap) Programmer'; }
}

async function pickFolderSetting(key: string, title: string) {
  const r = await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, title });
  if (r?.[0]) await cfg().update(key, posix(r[0].fsPath), vscode.ConfigurationTarget.Global);
}

async function clean() {
  const p = requireProject();
  fs.rmSync(p.buildDir, { recursive: true, force: true });
  diagnostics.clear(); lastBuild = undefined; statusMem.hide();
  vscode.window.showInformationMessage('Fichiers de compilation supprimés.');
  tree.setProject(project, lastBuild);
}

/** Les sources de l'école sont en Windows-1252 : on évite que VS Code les corrompe en UTF-8. */
async function ensureEncoding(p: Pic32Project) {
  const wf = vscode.workspace.getWorkspaceFolder(vscode.Uri.file(p.fwDir));
  if (!wf) return;
  const enc = vscode.workspace.getConfiguration('files', wf.uri).inspect<string>('encoding');
  if (enc?.workspaceFolderValue || enc?.workspaceValue) return;
  if (extCtx.workspaceState.get('pic32studio.encodingAsked')) return;
  await extCtx.workspaceState.update('pic32studio.encodingAsked', true);
  const a = await vscode.window.showInformationMessage(
    'Les fichiers du cours (accents dans les commentaires) sont encodés en Windows-1252. Régler VS Code sur cet encodage pour ce projet (recommandé) ?', 'Oui', 'Non');
  if (a === 'Oui') await vscode.workspace.getConfiguration('files', wf.uri).update('encoding', 'windows1252', vscode.ConfigurationTarget.WorkspaceFolder);
}

/* ------------------------------------------------------------------ activation */
export function activate(ctx: vscode.ExtensionContext) {
  extCtx = ctx;
  output = vscode.window.createOutputChannel('PIC32 Studio');
  diagnostics = vscode.languages.createDiagnosticCollection('xc32');
  statusProject = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 50);
  statusProject.command = 'pic32studio.openConfigurator';
  statusBuild = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 49);
  statusBuild.text = '$(play) Compiler'; statusBuild.command = 'pic32studio.build'; statusBuild.tooltip = 'Compiler le projet (F7)';
  statusFlash = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 48);
  statusFlash.text = '$(zap) Programmer'; statusFlash.command = 'pic32studio.buildAndFlash'; statusFlash.tooltip = 'Compiler et programmer la carte (F6)';
  statusMem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 47);
  statusMem.command = 'pic32studio.showOutput';
  tree = new ProjectTree();
  ctx.subscriptions.push(output, diagnostics, statusProject, statusBuild, statusFlash, statusMem,
    vscode.window.registerTreeDataProvider('pic32studio.project', tree));

  const wrap = (f: (...a: any[]) => any) => async (...a: any[]) => { try { await f(...a); } catch (e: any) { vscode.window.showErrorMessage(String(e?.message || e)); output.appendLine(String(e?.stack || e)); } };
  const reg = (id: string, f: (...a: any[]) => any) => ctx.subscriptions.push(vscode.commands.registerCommand(id, wrap(f)));

  reg('pic32studio.build', () => runBuild(false));
  reg('pic32studio.rebuild', () => runBuild(true));
  reg('pic32studio.clean', clean);
  reg('pic32studio.flash', () => runFlash(false));
  reg('pic32studio.buildAndFlash', () => runFlash(true));
  reg('pic32studio.generate', () => runGenerate(ConfigPanel.current?.cfg));
  reg('pic32studio.openConfigurator', () => ConfigPanel.show(ctx, requireProject(), c => runGenerate(c)));
  const openAt = async (page: string) => { const pn = await ConfigPanel.show(ctx, requireProject(), c => runGenerate(c)); pn?.core.showPage(page); };
  reg('pic32studio.compilerOptions', () => openAt('xc32'));
  reg('pic32studio.importBsp', () => openAt('pins'));
  reg('pic32studio.selectProgrammer', chooseProgrammer);
  reg('pic32studio.showOutput', () => output.show());
  reg('pic32studio.refresh', () => { refreshProject(); });
  reg('pic32studio.newProject', async () => { const fw = await createNewProject(ctx, output, cfg().get<string>('harmonyPath') || 'C:/microchip/harmony/v2_06'); if (fw) refreshProject(); });
  reg('pic32studio.openBackups', () => { const p = requireProject(); vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(`${p.studioDir}/backups`)); });
  reg('pic32studio.updateIntellisense', () => { const p = requireProject(); writeIntellisense(p, getGenCache(p), toolchain()); vscode.window.showInformationMessage('Configuration IntelliSense mise à jour.'); });
  reg('pic32studio.addToBuild', (node: any) => {
    const p = requireProject(); const f = node?.resourceUri?.fsPath || vscode.window.activeTextEditor?.document.uri.fsPath; if (!f) return;
    p.settings.extraSources = [...new Set([...(p.settings.extraSources || []), p.rel(f)])];
    p.settings.excluded = (p.settings.excluded || []).filter(x => x !== p.rel(f));
    p.saveSettings(); tree.setProject(p, lastBuild);
  });
  reg('pic32studio.excludeFromBuild', (node: any) => {
    const p = requireProject(); const f = node?.resourceUri?.fsPath || vscode.window.activeTextEditor?.document.uri.fsPath; if (!f) return;
    p.settings.excluded = [...new Set([...(p.settings.excluded || []), p.rel(f)])];
    p.saveSettings(); tree.setProject(p, lastBuild);
  });
  reg('pic32studio.createMplabProject', async () => {
    const p = requireProject();
    if (p.mplab) { vscode.window.showInformationMessage(`Ce projet a déjà un projet MPLAB X : ${path.basename(p.mplab.xDir)}`); return; }
    const x = createMplabForProject(p, cfg().get<string>('programmer') || undefined);
    output.appendLine(`Projet MPLAB X créé : ${x}`);
    vscode.window.showInformationMessage(`Projet MPLAB X créé : ${path.basename(x)} (ouvrez-le dans MPLAB X avec File > Open Project).`);
    refreshProject();
  });
  reg('pic32studio.toolchainInfo', () => {
    const tc = toolchain(); const p = project;
    output.show(true);
    output.appendLine('\n=== Outils détectés ===');
    output.appendLine(`XC32      : ${tc.xc32Bin || 'introuvable'} ${tc.xc32Version || ''}`);
    output.appendLine(`MPLAB X   : ${tc.mplabx || 'introuvable'}`);
    output.appendLine(`ipecmd    : ${tc.ipecmd || 'introuvable'}`);
    output.appendLine(`DFP       : ${tc.dfp || 'introuvable'}`);
    output.appendLine(`Java      : ${tc.java || 'introuvable'}`);
    if (p) { output.appendLine(`Harmony   : ${p.harmonyRoot}`); output.appendLine(`Projet    : ${p.fwDir}`); }
  });

  ctx.subscriptions.push(
    vscode.workspace.onDidChangeWorkspaceFolders(() => refreshProject()),
    vscode.window.onDidChangeActiveTextEditor(() => { if (!project) refreshProject(); }),
    vscode.workspace.onDidChangeConfiguration(e => { if (e.affectsConfiguration('pic32studio')) refreshProject(); }),
  );
  // rechargement si le .mhc change sur le disque (ex. modifié par MPLAB X)
  const w = vscode.workspace.createFileSystemWatcher('**/src/system_config/*/*.mhc');
  w.onDidChange(() => ConfigPanel.current?.reloadFromDisk()); ctx.subscriptions.push(w);
  const w2 = vscode.workspace.createFileSystemWatcher('**/src/**/*.{c,h}');
  w2.onDidCreate(() => tree.setProject(project, lastBuild)); w2.onDidDelete(() => tree.setProject(project, lastBuild)); ctx.subscriptions.push(w2);

  refreshProject();
  if (project) {
    const p = project;
    ensureEncoding(p);
    if (!exists(path.join(p.fwDir, STUDIO_DIR, 'generated.json')) || !exists(path.join(vscode.workspace.getWorkspaceFolder(vscode.Uri.file(p.fwDir))?.uri.fsPath || p.fwDir, '.vscode', 'c_cpp_properties.json'))) {
      try { writeIntellisense(p, getGenCache(p), toolchain()); } catch (e: any) { output.appendLine(`IntelliSense : ${e.message}`); }
    }
  }
}

export function deactivate() { }
void readText;
