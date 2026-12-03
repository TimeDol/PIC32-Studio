import * as path from 'path';
import { Pic32Project } from './project';
import { getGenCache } from './codegenCore';
import { detectToolchain } from './toolchain';
import { createMplabProject } from './mplabx';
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
  return createMplabProject(p.fwDir, p.name, {
    device: p.device, sources, headers, includeDirs: p.includeDirs(gen), libs: p.libraries(gen),
    xc32Version: tc.xc32Version, dfpVersion: tc.dfp ? path.basename(tc.dfp) : undefined, programmer,
  });
}
