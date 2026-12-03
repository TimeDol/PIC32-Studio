import * as fs from 'fs';
import { Pic32Project } from '../src/project';
import { getGenCache } from '../src/codegenCore';
import { build } from '../src/build';
const fw = '/mnt/user-data/uploads/v2_06/apps/MINF/TP/TPX/firmware';
// créer les fichiers manquants pour le test
const H = '/mnt/user-data/uploads/v2_06';
for (const f of ['framework/system/int/src/sys_int_pic32.c']) if (!fs.existsSync(H+'/'+f)) { fs.mkdirSync(require('path').dirname(H+'/'+f), {recursive:true}); fs.writeFileSync(H+'/'+f, '//'); }
(async () => {
  const p = new Pic32Project(fw);
  const gen = getGenCache(p);
  const tc = { xc32Bin: '/tmp/fakexc32/bin', xc32Version: 'v2.50', dfp: '/x/dfp' };
  let r = await build({ project: p, gen, tc, rebuild: true, log: () => {} });
  console.log('build1', r.ok, r.compiled, '/', r.total, r.memory, r.hex);
  r = await build({ project: p, gen, tc, log: () => {} });
  console.log('build2 (incrémental)', r.ok, r.compiled, '/', r.total);
  const app = fw + '/src/app.c'; const t = fs.readFileSync(app, 'latin1');
  await new Promise(res => setTimeout(res, 20));
  fs.writeFileSync(app, t + '\n// BAD\n', 'latin1');
  r = await build({ project: p, gen, tc, log: () => {} });
  console.log('build3 (erreur)', r.ok, r.compiled, r.diagnostics);
  fs.writeFileSync(app, t, 'latin1');
  r = await build({ project: p, gen, tc, log: () => {} });
  console.log('build4', r.ok, r.compiled, r.notInBuild);
})();
