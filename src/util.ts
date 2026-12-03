import * as fs from 'fs';
import * as path from 'path';

/** Chemins avec des '/' (accepté par Node et XC32 sous Windows). */
export const posix = (p: string) => p.replace(/\\/g, '/');

export function exists(p: string) { try { fs.accessSync(p); return true; } catch { return false; } }
export function isDir(p: string) { try { return fs.statSync(p).isDirectory(); } catch { return false; } }
export function mtime(p: string) { try { return fs.statSync(p).mtimeMs; } catch { return 0; } }

/** Lecture "latin1" : les sources de l'école sont en Windows-1252, on conserve les octets tels quels. */
export function readText(p: string): string | undefined { try { return fs.readFileSync(p, 'latin1'); } catch { return undefined; } }
export function writeText(p: string, s: string) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s, 'latin1'); }

export function listDirs(p: string): string[] { try { return fs.readdirSync(p, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name); } catch { return []; } }

/** Tri de versions "v2.50", "v6.15", "1.5.259"… (plus récente en premier). */
export function sortVersionsDesc(names: string[]): string[] {
  const key = (s: string) => (s.match(/\d+/g) || []).map(Number);
  return [...names].sort((a, b) => {
    const ka = key(a), kb = key(b);
    for (let i = 0; i < Math.max(ka.length, kb.length); i++) { const d = (kb[i] ?? 0) - (ka[i] ?? 0); if (d) return d; }
    return 0;
  });
}

export function walkFiles(dir: string, filter: (rel: string) => boolean, rel = '', out: string[] = []): string[] {
  let ents: fs.Dirent[] = [];
  try { ents = fs.readdirSync(path.join(dir, rel), { withFileTypes: true }); } catch { return out; }
  for (const e of ents) {
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) { if (!e.name.startsWith('.')) walkFiles(dir, filter, r, out); }
    else if (filter(r)) out.push(r);
  }
  return out;
}

export function timestamp() {
  const d = new Date(); const z = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}-${z(d.getMinutes())}-${z(d.getSeconds())}`;
}

export function relPath(from: string, to: string) { return posix(path.relative(from, to)); }
