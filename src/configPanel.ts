/* Panneau "Configurateur" (webview) : édition de la configuration Harmony du projet. */
import * as vscode from 'vscode';
import * as path from 'path';
import { LoadedConfig, loadConfig } from './codegenCore';
import { PanelCore } from './panelCore';
import { Pic32Project } from './project';

export class ConfigPanel {
  static current: ConfigPanel | undefined;
  private panel: vscode.WebviewPanel;
  core: PanelCore;
  private disposables: vscode.Disposable[] = [];

  get cfg() { return this.core.cfg; }

  static show(ctx: vscode.ExtensionContext, project: Pic32Project, onGenerate: (cfg: LoadedConfig) => Promise<void>) {
    if (ConfigPanel.current && ConfigPanel.current.cfg.project.fwDir === project.fwDir) { ConfigPanel.current.panel.reveal(); return ConfigPanel.current; }
    ConfigPanel.current?.panel.dispose();
    return vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'Chargement de la configuration Harmony…' }, async () => {
      await new Promise(r => setTimeout(r, 50));
      ConfigPanel.current = new ConfigPanel(ctx, loadConfig(project), onGenerate);
      return ConfigPanel.current;
    });
  }

  private constructor(private ctx: vscode.ExtensionContext, cfg: LoadedConfig, onGenerate: (cfg: LoadedConfig) => Promise<void>) {
    this.panel = vscode.window.createWebviewPanel('pic32studio.config', `Configurateur – ${cfg.project.name}`, vscode.ViewColumn.Active, {
      enableScripts: true, retainContextWhenHidden: true,
      localResourceRoots: [vscode.Uri.file(path.join(ctx.extensionPath, 'media'))],
    });
    this.core = new PanelCore(cfg, {
      post: m => this.panel.webview.postMessage(m),
      confirm: async (msg, action) => (await vscode.window.showWarningMessage(msg, { modal: true }, action)) === action,
      info: (title, detail) => { vscode.window.showInformationMessage(title, { modal: true, detail }); },
      warn: msg => { vscode.window.showWarningMessage(msg); },
      generate: onGenerate,
      openFile: abs => { vscode.window.showTextDocument(vscode.Uri.file(abs)); },
      notify: msg => { vscode.window.showInformationMessage(msg); },
      syncMplab: () => vscode.workspace.getConfiguration('pic32studio').get<boolean>('updateMplabProject', true),
    });
    this.panel.iconPath = vscode.Uri.file(path.join(ctx.extensionPath, 'media', 'chip.svg'));
    this.panel.webview.html = this.html();
    this.panel.onDidDispose(() => {
      if (this.core.dirty) vscode.window.showWarningMessage('Configurateur fermé : les modifications non générées ont été abandonnées.');
      ConfigPanel.current = undefined; this.disposables.forEach(d => d.dispose());
    }, null, this.disposables);
    this.panel.webview.onDidReceiveMessage(m => this.core.onMessage(m).catch(e => vscode.window.showErrorMessage(String(e?.message || e))), null, this.disposables);
  }

  get dirty() { return this.core.dirty; }
  refresh() { this.core.refresh(); }
  reloadFromDisk() { this.core.reloadFromDisk(); }

  private html(): string {
    const w = this.panel.webview;
    const media = (f: string) => w.asWebviewUri(vscode.Uri.file(path.join(this.ctx.extensionPath, 'media', f)));
    const nonce = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
    return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${w.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}'; img-src ${w.cspSource} data:;">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link rel="stylesheet" href="${media('configurator.css')}"><title>Configurateur</title></head>
<body><div id="app"></div><script nonce="${nonce}" src="${media('configurator.js')}"></script></body></html>`;
  }
}
