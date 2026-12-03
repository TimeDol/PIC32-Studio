/* Lecture / écriture des fichiers de configuration MHC (*.mhc) en conservant l'ordre et les commentaires. */

export interface MhcFile {
  lines: string[];                 // lignes d'origine
  index: Map<string, number>;      // nom (sans CONFIG_) -> numéro de ligne
  values: Map<string, string>;     // nom (sans CONFIG_) -> valeur brute (sans guillemets)
  quoted: Map<string, boolean>;    // la valeur était-elle entre guillemets ?
}

export function parseMhc(text: string): MhcFile {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const f: MhcFile = { lines, index: new Map(), values: new Map(), quoted: new Map() };
  lines.forEach((l, i) => {
    const m = /^CONFIG_([A-Za-z0-9_]+)=(.*)$/.exec(l);
    if (!m) return;
    let v = m[2]; let q = false;
    if (v.startsWith('"') && v.endsWith('"') && v.length >= 2) { v = v.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\'); q = true; }
    f.index.set(m[1], i); f.values.set(m[1], v); f.quoted.set(m[1], q);
  });
  return f;
}

/** Applique des modifications et renvoie le texte du fichier .mhc. */
export function writeMhc(f: MhcFile, changes: Map<string, string>, isBool: (name: string) => boolean, isNumeric: (name: string) => boolean): string {
  const lines = [...f.lines];
  const appended: string[] = [];
  const fmt = (name: string, v: string) => {
    if (isBool(name) && (v === 'y' || v === 'n')) return `CONFIG_${name}=${v}`;
    const wasQuoted = f.quoted.get(name);
    if (wasQuoted === false || (wasQuoted === undefined && isNumeric(name) && /^(-?\d+|0x[0-9a-fA-F]+)$/.test(v))) return `CONFIG_${name}=${v}`;
    return `CONFIG_${name}="${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  };
  for (const [name, v] of changes) {
    const i = f.index.get(name);
    if (i !== undefined) lines[i] = fmt(name, v);
    else appended.push(fmt(name, v));
  }
  if (appended.length) {
    // insérer avant la dernière ligne vide éventuelle
    let end = lines.length; while (end > 0 && lines[end - 1] === '') end--;
    lines.splice(end, 0, '#', '# from PIC32 Studio', '#', ...appended);
  }
  return lines.join('\r\n');
}
