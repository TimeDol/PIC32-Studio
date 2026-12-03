/* Configuration de l'extension C/C++ (IntelliSense) : chemins d'include XC32, Harmony, BSP. */
import * as path from 'path';
import * as vscode from 'vscode';
import { Pic32Project, GenCache } from './project';
import { Toolchain } from './toolchain';
import { exists, listDirs, readText, writeText, posix } from './util';

export function intellisenseConfig(p: Pic32Project, gen: GenCache, tc: Toolchain) {
  const inc = p.includeDirs(gen);
  if (tc.xc32Bin) {
    const root = posix(path.dirname(tc.xc32Bin));
    // XC32 ≤ v4 : pic32mx/include ; XC32 v5/v6 : pic32m/include
    for (const t of ['pic32mx', 'pic32m']) {
      for (const d of [`${root}/${t}/include`, `${root}/${t}/include/lega-c`]) if (exists(d)) inc.push(d);
      for (const v of listDirs(`${root}/lib/gcc/${t}`)) { const d = `${root}/lib/gcc/${t}/${v}/include`; if (exists(d)) inc.push(d); }
    }
  }
  if (tc.dfp) for (const d of [`${tc.dfp}/include`, `${tc.dfp}/xc32/include`]) if (exists(d)) inc.push(d);
  const dev = p.device.replace(/^PIC/i, '');
  return {
    name: p.device,
    includePath: inc,
    defines: [`__${dev}__`, '__PIC32MX__', '__PIC32MX', '__XC32', '__XC32__', '__XC__', '__LANGUAGE_C__', '__LANGUAGE_C', '__C32__', '__mips__', '__PIC32_FEATURE_SET__=795',
      `XPRJ_${p.configuration}=${p.configuration}`, ...p.defines()],
    compilerPath: tc.xc32Bin ? posix(path.join(tc.xc32Bin, process.platform === 'win32' ? 'xc32-gcc.exe' : 'xc32-gcc')) : '',
    compilerArgs: [`-mprocessor=${dev}`, ...(tc.dfp ? [`-mdfp=${tc.dfp}`] : [])],
    cStandard: 'gnu99', cppStandard: 'gnu++98', intelliSenseMode: 'gcc-x86',
  };
}

/** Écrit/actualise .vscode/c_cpp_properties.json du dossier de travail (sans écraser les autres configurations). */
export function writeIntellisense(p: Pic32Project, gen: GenCache, tc: Toolchain) {
  const wf = vscode.workspace.getWorkspaceFolder(vscode.Uri.file(p.fwDir));
  const root = wf ? wf.uri.fsPath : p.fwDir;
  const file = path.join(root, '.vscode', 'c_cpp_properties.json');
  let json: any = { configurations: [], version: 4 };
  const old = readText(file);
  if (old) { try { json = JSON.parse(old.replace(/^\s*\/\/.*$/gm, '')); } catch { /* on remplace */ } }
  const conf = intellisenseConfig(p, gen, tc);
  json.configurations = [conf, ...(json.configurations || []).filter((c: any) => c.name !== conf.name)];
  json.version = json.version || 4;
  writeText(file, JSON.stringify(json, null, 4));
}
