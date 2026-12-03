import * as path from 'path';
import { Pic32Project } from './project';
import { getGenCache } from './codegenCore';
import { detectToolchain } from './toolchain';
import { createMplabProject } from './mplabx';
import { writeMplabValues } from './compilerOptions';
import { walkFiles, posix } from './util';

/** Crée Nom.X pour un projet qui n'en a pas (nouveau projet PIC32 Studio). */
export function createMplabForProject(p: Pic32Project, programmer?: string): string {
  const gen = getGenCache(p);
  const { sources } = p.buildSources(gen);
  const headers = [...new Set([
    ...gen.generated.filter(r => /\.h$/.test(r)).map(r => p.abs(r)),
    ...walkFiles(p.srcDir, r => /\.h$/.test(r) && !r.startsWith('system_config/')).map(r => posix(`${p.srcDir}/${r}`)),
    ...walkFiles(`${p.harmonyRoot}/bsp/pic32mx_skes`, r => /\.h$/.test(r) && !r.includes('/')).map(r => `${p.harmonyRoot}/bsp/pic32mx_skes/${r}`),
  ])];
  const tc = detectToolchain({});
  const opts = p.compilerOptions();   // options XC32 choisies dans PIC32 Studio
  const x = createMplabProject(p.fwDir, p.name, {
    device: p.device, sources, headers, includeDirs: p.includeDirs(gen), libs: p.libraries(gen),
    xc32Version: tc.xc32Version, dfpVersion: tc.dfp ? path.basename(tc.dfp) : undefined, programmer,
  });
  writeMplabValues(x, opts);
  // désormais, MPLAB X et PIC32 Studio partagent les options via configurations.xml
  if (p.settings.compiler || p.settings.optimization !== undefined) { delete p.settings.compiler; delete p.settings.optimization; p.saveSettings(); }
  return x;
}
