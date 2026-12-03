import * as fs from 'fs';
import * as path from 'path';
import { parseMhc } from '../src/mhc/mhcfile';
import { MhcModel, generate } from '../src/mhc/generator';

const H = '/mnt/user-data/uploads/v2_06';
const tp = process.argv[2] || 'TP1_TimerPwm';
const fw = `${H}/apps/MINF/TP/${tp}/firmware`;
const mhc = parseMhc(fs.readFileSync(`${fw}/src/system_config/default/default.mhc`, 'latin1'));
const read = (p: string) => { try { return fs.readFileSync(p, 'latin1'); } catch { return undefined; } };
const t0 = Date.now();
const model = new MhcModel({ harmonyRoot: H, device: 'PIC32MX795F512L', dataSheetId: 'DS60001156', read }, new Map(mhc.values),
  { path: `${fw}/${tp}.hconfig` });
const r = generate(model);
console.log('time', Date.now() - t0, 'ms; symbols', model.db.symbols.size, 'missing', model.db.missing.length);
const out = `/tmp/gen/${tp}`;
fs.rmSync(out, { recursive: true, force: true });
for (const f of r.files) { const p = path.join(out, f.path); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, f.content, 'latin1'); }
console.log('files:', r.files.map(f => f.path).join('\n  '));
console.log('harmonySources:', r.harmonySources.map(s => s.replace(H, '')).join('\n  '));
console.log('includes', r.includeDirs, 'libs', r.libraries);
const w = [...new Set(r.warnings)];
console.log('warnings', w.length); console.log(w.slice(0, 40).join('\n'));
console.log('missing sample', model.db.missing.slice(0, 20));
