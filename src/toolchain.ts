/* Détection de XC32, MPLAB X (IPE, Java, packs DFP) sur la machine. */
import * as path from 'path';
import * as os from 'os';
import { exists, listDirs, sortVersionsDesc, posix } from './util';

export interface Toolchain {
  xc32Bin?: string;        // .../xc32/v2.50/bin
  xc32Version?: string;
  mplabx?: string;         // .../MPLABX/v6.15
  ipecmd?: string;         // ipecmd.exe
  java?: string;           // java.exe livré avec MPLAB X
  dfp?: string;            // .../packs/Microchip/PIC32MX_DFP/1.5.259
}

const isWin = process.platform === 'win32';
const exe = (n: string) => isWin ? n + '.exe' : n;

function programFilesRoots(): string[] {
  const r = [process.env['ProgramFiles'], process.env['ProgramFiles(x86)'], 'C:/Program Files', 'C:/Program Files (x86)'];
  // XC32 / MPLAB X peuvent être installés sur un autre disque (ex. E:\Program Files\Microchip)
  if (isWin) for (const L of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
    if (!exists(`${L}:/`)) continue;
    r.push(`${L}:/Program Files`, `${L}:/Program Files (x86)`, `${L}:`);
  }
  r.push('/opt');
  return [...new Set(r.filter(Boolean).map(p => posix(p!)))].filter(p => exists(p + '/Microchip') || p === '/opt');
}

export interface ToolchainHints { xc32Path?: string; mplabxPath?: string; dfpPath?: string; xc32Version?: string; dfpVersion?: string }

export function detectToolchain(h: ToolchainHints = {}): Toolchain {
  const tc: Toolchain = {};
  // XC32
  const xcCandidates: string[] = [];
  if (h.xc32Path) xcCandidates.push(posix(h.xc32Path).replace(/\/bin\/?$/, ''));
  for (const root of programFilesRoots()) {
    const base = root + '/Microchip/xc32';
    let vers = sortVersionsDesc(listDirs(base));
    if (h.xc32Version) vers = [...vers.filter(v => v.replace(/^v/, '') === h.xc32Version!.replace(/^v/, '')), ...vers];
    for (const v of vers) xcCandidates.push(base + '/' + v);
    if (root === '/opt') for (const v of sortVersionsDesc(listDirs('/opt/microchip/xc32'))) xcCandidates.push('/opt/microchip/xc32/' + v);
  }
  for (const c of xcCandidates) {
    if (exists(path.join(c, 'bin', exe('xc32-gcc')))) { tc.xc32Bin = c + '/bin'; tc.xc32Version = path.basename(c); break; }
  }
  // MPLAB X
  const mxCandidates: string[] = [];
  if (h.mplabxPath) mxCandidates.push(posix(h.mplabxPath));
  for (const root of programFilesRoots()) {
    const base = root + '/Microchip/MPLABX';
    for (const v of sortVersionsDesc(listDirs(base))) mxCandidates.push(base + '/' + v);
  }
  for (const c of mxCandidates) {
    const ipe = [c + '/mplab_platform/mplab_ipe/' + exe('ipecmd'), c + '/mplab_platform/mplab_ipe/ipecmd.sh'].find(exists);
    if (ipe || exists(c + '/mplab_platform')) {
      tc.mplabx = c; tc.ipecmd = ipe;
      const jroot = c + '/sys/java';
      for (const j of listDirs(jroot)) { const je = `${jroot}/${j}/bin/${exe('java')}`; if (exists(je)) { tc.java = je; break; } }
      break;
    }
  }
  // DFP PIC32MX
  const dfpRoots: string[] = [];
  if (h.dfpPath) dfpRoots.push(posix(h.dfpPath));
  if (tc.mplabx) dfpRoots.push(tc.mplabx + '/packs/Microchip/PIC32MX_DFP');
  dfpRoots.push(posix(path.join(os.homedir(), '.mchp_packs/Microchip/PIC32MX_DFP')));
  for (const r of dfpRoots) {
    if (exists(r + '/xc32') || exists(r + '/include')) { tc.dfp = r; break; }
    let vers = sortVersionsDesc(listDirs(r));
    if (h.dfpVersion) vers = [...vers.filter(v => v === h.dfpVersion), ...vers];
    if (vers.length) { tc.dfp = r + '/' + vers[0]; break; }
  }
  return tc;
}

export const PROGRAMMERS: { id: string; label: string }[] = [
  { id: 'PK3', label: 'PICkit 3' },
  { id: 'PK4', label: 'PICkit 4' },
  { id: 'PK5', label: 'PICkit 5' },
  { id: 'ICD3', label: 'MPLAB ICD 3' },
  { id: 'ICD4', label: 'MPLAB ICD 4' },
  { id: 'ICD5', label: 'MPLAB ICD 5' },
  { id: 'SNAP', label: 'MPLAB Snap' },
  { id: 'PKOB', label: 'PICkit On Board (Starter Kit)' },
  { id: 'RICE', label: 'MPLAB REAL ICE' },
];
