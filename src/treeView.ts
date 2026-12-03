/* Vue "Projet PIC32" dans la barre latérale. */
import * as vscode from 'vscode';
import * as path from 'path';
import { Pic32Project } from './project';
import { BuildResult } from './build';
import { getGenCache } from './codegenCore';
import { walkFiles, posix } from './util';

type Node = vscode.TreeItem & { children?: Node[] };

export class ProjectTree implements vscode.TreeDataProvider<Node> {
  private _ev = new vscode.EventEmitter<Node | undefined>();
  readonly onDidChangeTreeData = this._ev.event;
  private project?: Pic32Project;
  private lastBuild?: BuildResult;

  setProject(p?: Pic32Project, b?: BuildResult) { this.project = p; this.lastBuild = b; this._ev.fire(undefined); }

  getTreeItem(n: Node) { return n; }

  getChildren(n?: Node): Node[] {
    if (n) return n.children || [];
    const p = this.project;
    if (!p) {
      const a = new vscode.TreeItem('Créer un nouveau projet…') as Node;
      a.command = { command: 'pic32studio.newProject', title: '' }; a.iconPath = new vscode.ThemeIcon('add');
      const b = new vscode.TreeItem('Aucun projet PIC32 ouvert') as Node; b.iconPath = new vscode.ThemeIcon('info');
      b.tooltip = 'Ouvrez le dossier "firmware" (ou le dossier du TP) d’un projet MPLAB Harmony.';
      return [b, a];
    }
    const action = (label: string, cmd: string, icon: string, desc?: string): Node => {
      const t = new vscode.TreeItem(label) as Node; t.command = { command: cmd, title: label }; t.iconPath = new vscode.ThemeIcon(icon); t.description = desc; return t;
    };
    const head = new vscode.TreeItem(p.name, vscode.TreeItemCollapsibleState.Expanded) as Node;
    head.description = p.device; head.iconPath = new vscode.ThemeIcon('circuit-board'); head.tooltip = `${p.fwDir}\nHarmony : ${p.harmonyRoot}`;
    let status = '';
    if (this.lastBuild) status = this.lastBuild.ok ? `réussie (${(this.lastBuild.durationMs / 1000).toFixed(1)} s)` : 'échec';
    head.children = [
      action('Compiler', 'pic32studio.build', 'play', status ? `dernière : ${status}` : 'F7'),
      action('Compiler et programmer', 'pic32studio.buildAndFlash', 'zap', 'F6'),
      action('Configurateur (Harmony)', 'pic32studio.openConfigurator', 'settings-gear'),
      action('Générer le code', 'pic32studio.generate', 'sync'),
      action('Options du compilateur XC32', 'pic32studio.compilerOptions', 'tools', `${p.optimization() || '-O0'}${p.compilerOptions()['C32/additional-warnings'] === 'true' ? ' -Wall' : ''}`),
      action('Tout recompiler', 'pic32studio.rebuild', 'refresh'),
      action('Nettoyer', 'pic32studio.clean', 'trash'),
      action('Programmateur…', 'pic32studio.selectProgrammer', 'plug', vscode.workspace.getConfiguration('pic32studio').get<string>('programmer') || p.mplab?.programmer || ''),
    ];
    const fileNode = (abs: string, label?: string, ctxValue?: string): Node => {
      const t = new vscode.TreeItem(vscode.Uri.file(abs)) as Node;
      if (label) t.label = label;
      t.command = { command: 'vscode.open', title: 'Ouvrir', arguments: [vscode.Uri.file(abs)] };
      t.contextValue = ctxValue; return t;
    };
    const group = (label: string, icon: string, children: Node[], open = false): Node => {
      const t = new vscode.TreeItem(label, open ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.Collapsed) as Node;
      t.iconPath = new vscode.ThemeIcon(icon); t.children = children; t.description = String(children.length); return t;
    };
    let gen; try { gen = getGenCache(p); } catch { gen = { generated: [], harmonySources: [], includeDirs: [], libraries: [] }; }
    const { sources, notInBuild } = p.buildSources(gen);
    const genSet = new Set(gen.generated.filter(r => !/^src\/(app\d*\.[ch]|main\.c)$/.test(r)).map(r => p.abs(r).toLowerCase()));
    const H = p.harmonyRoot.toLowerCase();
    const fwl = p.fwDir.toLowerCase() + '/';
    const inHarmonyLib = (s: string) => s.toLowerCase().startsWith(H + '/') && !s.toLowerCase().startsWith(fwl);
    const user = sources.filter(s => !genSet.has(s.toLowerCase()) && !inHarmonyLib(s))
      .concat(walkFiles(p.srcDir, r => /\.h$/.test(r) && !r.startsWith('system_config/')).map(r => posix(`${p.srcDir}/${r}`)));
    user.sort((a, b) => path.basename(a).localeCompare(path.basename(b)));
    const harmony = sources.filter(inHarmonyLib);
    const bspDir = `${p.harmonyRoot}/bsp/pic32mx_skes`;
    const bspHeaders = walkFiles(bspDir, r => /\.h$/.test(r) && !r.includes('/')).map(r => `${bspDir}/${r}`);
    const generated = gen.generated.map(r => p.abs(r)).filter(f => !/\/(app\d*\.[ch]|main\.c)$/.test(f));
    const nodes: Node[] = [
      head,
      group('Mes fichiers', 'file-code', user.map(f => fileNode(f, undefined, 'userFile')), true),
      group('BSP de l’école & Harmony', 'library', [...harmony, ...bspHeaders].map(f => fileNode(f))),
      group('Code généré (system_config)', 'gear', generated.map(f => { const n = fileNode(f, p.rel(f).replace(/^src\/system_config\/[^/]+\//, '')); return n; })),
    ];
    if (notInBuild.length) nodes.push(group('Hors compilation', 'warning', notInBuild.map(f => fileNode(f, undefined, 'notInBuild')), true));
    return nodes;
  }
}
