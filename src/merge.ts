/* Fusion à trois voies (diff3) ligne par ligne : préserve le code ajouté par l'élève
 * (ex. dans les ISR de system_interrupt.c) quand le fichier est régénéré. */

type Hunk = { bs: number; be: number; lines: string[] }; // remplace base[bs..be) par lines

function lcsHunks(base: string[], other: string[]): Hunk[] {
  // Myers simplifié par programmation dynamique sur les lignes (fichiers de quelques milliers de lignes max)
  // On retire d'abord préfixe et suffixe communs pour réduire la taille.
  let pre = 0;
  while (pre < base.length && pre < other.length && base[pre] === other[pre]) pre++;
  let suf = 0;
  while (suf < base.length - pre && suf < other.length - pre && base[base.length - 1 - suf] === other[other.length - 1 - suf]) suf++;
  const a = base.slice(pre, base.length - suf), b = other.slice(pre, other.length - suf);
  const n = a.length, m = b.length;
  const hunks: Hunk[] = [];
  if (n === 0 && m === 0) return hunks;
  if (n * m > 25_000_000) return [{ bs: pre, be: pre + n, lines: b }];
  const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  let i = 0, j = 0; let cur: Hunk | null = null;
  const flush = () => { if (cur) { hunks.push(cur); cur = null; } };
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) { flush(); i++; j++; continue; }
    if (!cur) cur = { bs: pre + i, be: pre + i, lines: [] };
    if (j < m && (i >= n || dp[i][j + 1] >= dp[i + 1][j])) { cur.lines.push(b[j]); j++; }
    else { i++; cur.be = pre + i; }
  }
  flush();
  return hunks;
}

export interface MergeResult { text: string; conflicts: number }

/** base = dernière version générée, ours = fichier sur disque (modifié par l'élève), theirs = nouvelle génération */
export function merge3(base: string, ours: string, theirs: string, eol = '\r\n'): MergeResult {
  if (ours === base) return { text: theirs, conflicts: 0 };
  if (theirs === base || theirs === ours) return { text: ours, conflicts: 0 };
  const B = base.split(/\r?\n/), O = ours.split(/\r?\n/), T = theirs.split(/\r?\n/);
  type SH = Hunk & { side: 'o' | 't' };
  const all: SH[] = [...lcsHunks(B, O).map(h => ({ ...h, side: 'o' as const })), ...lcsHunks(B, T).map(h => ({ ...h, side: 't' as const }))]
    .sort((x, y) => x.bs - y.bs || x.be - y.be);
  const out: string[] = []; let conflicts = 0; let pos = 0; let i = 0;
  while (i < all.length) {
    const group: SH[] = [all[i]]; let start = all[i].bs, end = all[i].be; i++;
    while (i < all.length && (all[i].bs < end || all[i].bs === start)) { group.push(all[i]); end = Math.max(end, all[i].be); i++; }
    for (; pos < start; pos++) out.push(B[pos]);
    const apply = (hs: SH[]) => { const r: string[] = []; let p = start; for (const h of hs) { for (; p < h.bs; p++) r.push(B[p]); r.push(...h.lines); p = Math.max(p, h.be); } for (; p < end; p++) r.push(B[p]); return r; };
    const go = group.filter(h => h.side === 'o'), gt = group.filter(h => h.side === 't');
    if (!go.length) out.push(...apply(gt));
    else if (!gt.length) out.push(...apply(go));
    else {
      const ro = apply(go), rt = apply(gt);
      if (ro.join('\n') === rt.join('\n')) out.push(...ro);
      else { conflicts++; out.push('<<<<<<< votre code', ...ro, '=======', ...rt, '>>>>>>> nouvelle génération (PIC32 Studio)'); }
    }
    pos = end;
  }
  for (; pos < B.length; pos++) out.push(B[pos]);
  return { text: out.join(eol), conflicts };
}
