// Compare le moteur TS au vrai FreeMarker (Java) et à la sortie MHC d'origine.
import * as fs from 'fs';
import * as path from 'path';
import { parseMhc } from '../src/mhc/mhcfile';
import { MhcModel, generate } from '../src/mhc/generator';
import { makeJavaRenderer } from '../src/mhc/javaRenderer';

const H = '/mnt/user-data/uploads/v2_06';
const mhcPath = process.argv[2];
const overrides = (process.argv[3] || '').split(',').filter(Boolean).map(s => s.split('='));
const mhc = parseMhc(fs.readFileSync(mhcPath, 'latin1'));
const read = (p: string) => { try { return fs.readFileSync(p, 'latin1'); } catch { return undefined; } };
const user = new Map(mhc.values);
for (const [k, v] of overrides) user.set(k, v);
const env = { harmonyRoot: H, device: 'PIC32MX795F512L', dataSheetId: 'DS60001156', read };
const m1 = new MhcModel(env, new Map(user));
const ts = generate(m1);
const m2 = new MhcModel(env, new Map(user));
const jv = generate(m2, { renderer: makeJavaRenderer('java', `${H}/utilities/mhc/lib/freemarker.jar`, '/home/claude/pic32-studio/java') });
const outDir = process.argv[4] || '/tmp/cmp';
fs.rmSync(outDir, { recursive: true, force: true });
let bad = 0;
for (const f of jv.files) {
  const t = ts.files.find(x => x.path === f.path);
  const a = path.join(outDir, 'java', f.path), b = path.join(outDir, 'ts', f.path);
  fs.mkdirSync(path.dirname(a), { recursive: true }); fs.mkdirSync(path.dirname(b), { recursive: true });
  fs.writeFileSync(a, f.content, 'latin1'); fs.writeFileSync(b, t ? t.content : '<<absent>>', 'latin1');
  const same = t && t.content === f.content;
  if (!same) { bad++; console.log('DIFF', f.path); }
}
console.log(`fichiers: ${jv.files.length}, différences TS/Java: ${bad}`);
const jw = [...new Set(jv.warnings)]; console.log('java warnings', jw.length, jw.slice(0, 15).join('\n'));
