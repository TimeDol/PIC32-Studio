/* Rendu via le vrai FreeMarker 2.3.23 de MHC (Java), pour une sortie identique à MPLAB Harmony. */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { spawnSync } from 'child_process';
import { Renderer, serializeModel } from './generator';

export function makeJavaRenderer(javaExe: string, freemarkerJar: string, helperDir: string): Renderer {
  return (jobs, data, env) => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pic32studio-'));
    const warnings: string[] = [];
    const out = new Map<string, string>();
    try {
      fs.writeFileSync(path.join(tmp, 'model.txt'), serializeModel(data), 'utf8');
      const root = env.harmonyRoot.replace(/\/$/, '') + '/';
      const jl = jobs.map((j, i) => `${j.src.startsWith(root) ? j.src.slice(root.length) : j.src}\t${path.join(tmp, 'out', String(i))}`);
      fs.writeFileSync(path.join(tmp, 'jobs.txt'), jl.join('\n') + '\n', 'utf8');
      const cp = [freemarkerJar, helperDir].join(path.delimiter);
      const r = spawnSync(javaExe, ['-cp', cp, 'FtlRender', env.harmonyRoot, path.join(tmp, 'model.txt'), path.join(tmp, 'jobs.txt')], { encoding: 'utf8', timeout: 120000 });
      if (r.error) throw r.error;
      for (const l of (r.stderr || '').split(/\r?\n/)) if (/^(ERR|WARN)\t/.test(l)) warnings.push(l.replace(/\t/g, ' '));
      if (r.status !== 0) throw new Error(`FtlRender a échoué (code ${r.status}) : ${r.stderr}`);
      jobs.forEach((j, i) => {
        const f = path.join(tmp, 'out', String(i));
        if (fs.existsSync(f)) out.set(j.rel, fs.readFileSync(f, 'latin1'));
      });
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
    return { out, warnings };
  };
}
