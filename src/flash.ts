/* Programmation de la carte avec MPLAB IPE en ligne de commande (ipecmd). */
import { spawn } from 'child_process';
import * as fs from 'fs';

export interface FlashOptions {
  ipecmd: string; hex: string; device: string; tool: string; powerTarget?: boolean; voltage?: string; cwd: string;
  log: (l: string) => void;
}

export function flashArgs(o: FlashOptions): string[] {
  const a = [`-TP${o.tool}`, `-P${o.device.replace(/^PIC/i, '')}`, `-F${o.hex}`, '-M', '-OL'];
  if (o.powerTarget) a.push(`-W${o.voltage || ''}`);
  return a;
}

export function flash(o: FlashOptions): Promise<{ ok: boolean; output: string }> {
  return new Promise(resolve => {
    fs.mkdirSync(o.cwd, { recursive: true });
    const args = flashArgs(o);
    o.log(`> ${o.ipecmd} ${args.join(' ')}`);
    let out = '';
    let p;
    try { p = spawn(o.ipecmd, args, { cwd: o.cwd, windowsHide: true }); }
    catch (e: any) { resolve({ ok: false, output: String(e.message || e) }); return; }
    const onData = (d: Buffer) => { const s = d.toString(); out += s; for (const l of s.split(/\r?\n/)) if (l.trim()) o.log(l); };
    p.stdout.on('data', onData); p.stderr.on('data', onData);
    p.on('error', e => resolve({ ok: false, output: out + e.message }));
    p.on('close', code => {
      const ok = code === 0 && !/Operation Failed|Error|failed/i.test(out.replace(/Errors? : 0/gi, ''));
      resolve({ ok: ok || /Program(ming)? (Succeeded|complete)|Verify Succeeded|Operation Succeeded/i.test(out), output: out });
    });
  });
}
