/* Création d'un nouveau projet PIC32MX795F512L basé sur le BSP de l'école. */
import * as vscode from 'vscode';
import * as path from 'path';
import { Pic32Project, STUDIO_DIR } from './project';
import { generateAndWrite, loadConfig } from './codegenCore';
import { createMplabForProject } from './mplabxCreate';
import { exists, readText, writeText, posix } from './util';

export async function createNewProject(ctx: vscode.ExtensionContext, output: vscode.OutputChannel, harmonyRoot: string): Promise<string | undefined> {
  const H = posix(harmonyRoot).replace(/\/$/, '');
  if (!exists(`${H}/utilities/mhc/config/harmony.hconfig`)) {
    vscode.window.showErrorMessage(`MPLAB Harmony introuvable dans "${H}". Réglez "pic32studio.harmonyPath".`);
    return;
  }
  const name = await vscode.window.showInputBox({
    title: 'Nouveau projet PIC32', prompt: 'Nom du projet (ex. TP2_Uart)', value: 'MonProjet',
    validateInput: v => /^[A-Za-z_][A-Za-z0-9_\-]*$/.test(v) ? undefined : 'Lettres, chiffres, _ et - uniquement (pas d’espace).',
  });
  if (!name) return;
  const defParent = vscode.workspace.workspaceFolders?.[0]?.uri;
  const dest = await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, title: 'Dossier dans lequel créer le projet', defaultUri: defParent, openLabel: 'Créer ici' });
  if (!dest?.[0]) return;
  const fw = posix(path.join(dest[0].fsPath, name, 'firmware'));
  if (exists(fw)) { vscode.window.showErrorMessage(`Le dossier ${fw} existe déjà.`); return; }
  // fichier hconfig du projet (identique à celui créé par MHC)
  writeText(`${fw}/${name}.hconfig`, readText(`${H}/utilities/mhc/config/harmony.hconfig`) || '');
  // configuration de départ : configuration par défaut du BSP "PIC32MX Starter Kit ETML-ES"
  let mhc = readText(`${H}/bsp/pic32mx_skes/config/default.mhc`) || '';
  mhc = mhc.replace(/#\s+Project name:.*$/m, `#     Project name:    ${name}`);
  writeText(`${fw}/src/system_config/default/default.mhc`, mhc);
  writeText(`${fw}/${STUDIO_DIR}/project.json`, JSON.stringify({ name, configuration: 'default', device: 'PIC32MX795F512L', compiler: { 'C32/optimization-level': '-O1' } }, null, 2));
  writeText(`${fw}/.gitignore`, `${STUDIO_DIR}/build/\n${STUDIO_DIR}/backups/\n`);
  const p = new Pic32Project(fw, H);
  const cfg = loadConfig(p);
  const { report } = generateAndWrite(cfg);
  output.appendLine(`Nouveau projet ${name} créé dans ${fw} (${report.created.length} fichiers).`);
  const mx = await vscode.window.showInformationMessage('Créer aussi un projet MPLAB X (utile pour déboguer pas à pas avec MPLAB X) ?', 'Oui', 'Non');
  if (mx === 'Oui') { const x = createMplabForProject(new Pic32Project(fw, H)); output.appendLine(`Projet MPLAB X créé : ${x}`); }
  const a = await vscode.window.showInformationMessage(`Projet "${name}" créé.`, 'Ouvrir le dossier', 'Ajouter à l’espace de travail');
  if (a === 'Ouvrir le dossier') vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(path.dirname(fw)));
  else if (a === 'Ajouter à l’espace de travail') vscode.workspace.updateWorkspaceFolders(vscode.workspace.workspaceFolders?.length || 0, 0, { uri: vscode.Uri.file(path.dirname(fw)) });
  return fw;
}
