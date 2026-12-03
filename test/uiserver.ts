import * as http from 'http';
import * as fs from 'fs';
import * as path from 'path';
import { Pic32Project } from '../src/project';
import { loadConfig, generateAndWrite } from '../src/codegenCore';
import { PanelCore } from '../src/panelCore';
const fw = process.argv[2];
const port = Number(process.argv[3] || 8765);
const cfg = loadConfig(new Pic32Project(fw));
let outbox: any[] = [];
const core = new PanelCore(cfg, {
  post: m => outbox.push(m), confirm: async () => true, info: (t, d) => console.log('INFO', t, d), warn: m => console.log('WARN', m),
  generate: async c => { const r = generateAndWrite(c); console.log('GEN', JSON.stringify({ w: r.report.written, m: r.report.merged, c: r.report.created })); }, openFile: () => { },
});
const theme = fs.readFileSync(path.join(__dirname, '..', 'test', 'theme.css'), 'utf8');
http.createServer(async (req, res) => {
  if (req.url === '/msg') {
    let body = ''; req.on('data', d => body += d); await new Promise(r => req.on('end', r));
    outbox = []; await core.onMessage(JSON.parse(body));
    res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(outbox)); return;
  }
  if (req.url!.startsWith('/media/')) { res.end(fs.readFileSync(path.join(__dirname, '..', req.url!))); return; }
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.end(`<!DOCTYPE html><html><head><meta charset="utf-8"><style>${theme}</style><link rel="stylesheet" href="/media/configurator.css"></head><body><div id="app"></div>
<script>window.__mockPost = async (m) => { const r = await fetch('/msg', { method: 'POST', body: JSON.stringify(m) }); for (const x of await r.json()) window.postMessage(x, '*'); };</script>
<script src="/media/configurator.js"></script></body></html>`);
}).listen(port, () => console.log('listening', port));
