import { Pic32Project } from '../src/project';
import { createMplabForProject } from '../src/mplabxCreate';
import { readMplabProject } from '../src/mplabx';
const p = new Pic32Project('/tmp/newproj/TP9_Test/firmware', '/mnt/user-data/uploads/v2_06');
const x = createMplabForProject(p, 'PK3');
const r = readMplabProject(x)!;
console.log(x, r.items.length, r.includeDirs, r.programmer, r.device);
const p2 = new Pic32Project('/tmp/newproj/TP9_Test/firmware', '/mnt/user-data/uploads/v2_06');
console.log('rebuild list same:', p2.buildSources(require('../src/codegenCore').getGenCache(p2)).sources.length, p.buildSources(require('../src/codegenCore').getGenCache(p)).sources.length);
