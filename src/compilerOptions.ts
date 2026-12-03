/*
 * Options du compilateur XC32, identiques à celles de MPLAB X (Project Properties > xc32-gcc / xc32-ld).
 * Les clés sont celles de nbproject/configurations.xml (sections <C32>, <C32-LD>, <C32Global>) et des
 * fichiers xc32/vX/mplab_xc32/*-options-mplab-opt.json : un réglage fait ici se retrouve dans MPLAB X et inversement.
 */
import * as path from 'path';
import { readText, writeText } from './util';

export type Section = 'C32' | 'C32-LD' | 'C32Global';
export interface OptSpec {
  id: string;                 // `${section}/${key}`
  section: Section;
  key: string;                // clé MPLAB X (property key, ou "appendMe")
  cat: string;                // catégorie (comme dans MPLAB X)
  label: string;
  help: string;
  type: 'bool' | 'enum' | 'string';
  def: string;                // valeur par défaut (bool : "true"/"false")
  flag?: string;              // émission si vrai (bool)
  choices?: { v: string; l: string }[];
  placeholder?: string;
}

const b = (section: Section, key: string, cat: string, flag: string, label: string, help: string, def = 'false'): OptSpec =>
  ({ id: `${section}/${key}`, section, key, cat, label, help, type: 'bool', def, flag });
const s = (section: Section, key: string, cat: string, label: string, help: string, placeholder = '', def = ''): OptSpec =>
  ({ id: `${section}/${key}`, section, key, cat, label, help, type: 'string', def, placeholder });
const SCHED = (n: string) => [{ v: 'default', l: 'Selon le niveau d’optimisation' }, { v: `no-${n}`, l: 'Désactivé' }, { v: n, l: 'Activé' }];

export const COMPILER_OPTIONS: OptSpec[] = [
  // ---- xc32-gcc : optimisation
  { id: 'C32/optimization-level', section: 'C32', key: 'optimization-level', cat: 'Optimisation', type: 'enum', def: '',
    label: 'Niveau d’optimisation', help: '0 : aucune optimisation (débogage le plus fidèle). 1 : optimisations de base (TP de l’école). 2/3 : vitesse. s : taille du code. Selon la version et la licence de XC32, -O2/-O3/-Os peuvent demander une licence PRO : le compilateur l’indique alors par un avertissement.',
    choices: [{ v: '', l: '0 (aucune)' }, { v: '-O1', l: '-O1' }, { v: '-O2', l: '-O2' }, { v: '-O3', l: '-O3' }, { v: '-Os', l: '-Os (taille)' }] },
  b('C32', 'enable-unroll-loops', 'Optimisation', '-funroll-loops', 'Dérouler les boucles', 'Déroule les boucles dont le nombre d’itérations est connu (code plus rapide mais plus gros).'),
  b('C32', 'enable-omit-frame-pointer', 'Optimisation', '-fomit-frame-pointer', 'Omettre le frame pointer', 'Libère un registre ; rend le débogage plus difficile.'),
  { id: 'C32/pre-instruction-scheduling', section: 'C32', key: 'pre-instruction-scheduling', cat: 'Optimisation', type: 'enum', def: 'default', label: 'Ordonnancement des instructions (avant allocation)', help: '-fschedule-insns / -fno-schedule-insns', choices: SCHED('schedule-insns') },
  { id: 'C32/post-instruction-scheduling', section: 'C32', key: 'post-instruction-scheduling', cat: 'Optimisation', type: 'enum', def: 'default', label: 'Ordonnancement des instructions (après allocation)', help: '-fschedule-insns2 / -fno-schedule-insns2', choices: SCHED('schedule-insns2') },
  b('C32Global', 'wpo-lto', 'Optimisation', '-flto', 'Optimisation à l’édition de liens (LTO)', 'Optimise le programme entier à l’édition de liens (-flto à la compilation et au lien).'),
  // ---- xc32-gcc : avertissements et messages
  b('C32', 'additional-warnings', 'Avertissements', '-Wall', 'Avertissements supplémentaires (-Wall)', 'Active la plupart des avertissements utiles (variables non utilisées, conversions douteuses, == / = …).', 'true'),
  b('C32', 'make-warnings-into-errors', 'Avertissements', '-Werror', 'Traiter les avertissements comme des erreurs', 'La compilation échoue s’il reste un avertissement.'),
  b('C32', 'support-ansi', 'Avertissements', '-ansi', 'Mode ANSI strict (-ansi)', 'Désactive les extensions GNU incompatibles avec ISO C90.'),
  b('C32', 'strict-ansi', 'Avertissements', '-pedantic', 'Avertissements ISO stricts (-pedantic)', 'Signale tout ce qui n’est pas conforme à la norme ISO C.'),
  b('C32', 'use-cci', 'Avertissements', '-mcci', 'Common C Interface (CCI)', 'Restreint le code à l’interface C commune aux compilateurs MPLAB XC.'),
  // ---- xc32-gcc : général
  b('C32', 'enable-symbols', 'Général', '-g', 'Informations de débogage (-g)', 'Nécessaire pour déboguer dans MPLAB X. N’augmente pas la taille du code programmé.', 'true'),
  b('C32', 'isolate-each-function', 'Général', '-ffunction-sections', 'Une section par fonction', 'Permet à l’éditeur de liens de supprimer les fonctions inutilisées (avec « Supprimer les sections inutilisées »).', 'true'),
  b('C32', 'place-data-into-section', 'Général', '-fdata-sections', 'Une section par variable', 'Comme ci-dessus pour les variables globales.'),
  b('C32', 'use-indirect-calls', 'Général', '-mlong-calls', 'Appels indirects (-mlong-calls)', 'Nécessaire seulement pour appeler du code situé à plus de 256 Mo (rare).'),
  b('C32', 'generate-16-bit-code', 'Général', '-mips16', 'Code MIPS16 (compact)', 'Génère des instructions 16 bits : code plus petit, un peu plus lent. Incompatible avec certaines ISR.'),
  b('C32Global', 'save-temps', 'Général', '-save-temps=obj', 'Garder les fichiers intermédiaires', 'Conserve les fichiers .i et .s (préprocesseur, assembleur) à côté des .o.'),
  s('C32', 'preprocessor-macros', 'Général', 'Macros du préprocesseur', 'Liste séparée par « ; » (ex. MA_MACRO;VITESSE=9600). Équivaut à -D.', 'MA_MACRO;VITESSE=9600'),
  s('C32', 'appendMe', 'Général', 'Options supplémentaires (xc32-gcc)', 'Ajoutées telles quelles à la fin de la ligne de commande (ex. -Wextra -Wshadow -std=gnu99).', '-Wextra -Wshadow'),
  // ---- xc32-ld
  s('C32-LD', 'heap-size', 'Éditeur de liens', 'Taille du tas (octets)', 'Mémoire pour malloc(). 0 = pas de tas. sprintf avec %f peut demander un tas.', '0', '0'),
  s('C32-LD', 'stack-size', 'Éditeur de liens', 'Taille minimale de la pile (octets)', 'Vide : toute la RAM libre sert de pile. L’éditeur de liens signale une erreur si la RAM ne suffit pas.', ''),
  b('C32-LD', 'remove-unused-sections', 'Éditeur de liens', '--gc-sections', 'Supprimer les sections inutilisées', 'Retire du programme les fonctions et données jamais utilisées.', 'true'),
  b('C32-LD', 'enable-check-sections', 'Éditeur de liens', '--no-check-sections', 'Ne pas vérifier le chevauchement des sections', ''),
  b('C32-LD', 'report-memory-usage', 'Éditeur de liens', '--report-mem', 'Rapport détaillé d’utilisation mémoire', 'Affiche dans la sortie la mémoire occupée par section.'),
  b('C32-LD', 'generate-cross-reference-file', 'Éditeur de liens', '--cref', 'Références croisées dans le .map', ''),
  b('C32-LD', 'warn-section-align', 'Éditeur de liens', '--warn-section-align', 'Avertir des sections réalignées', ''),
  s('C32-LD', 'appendMe', 'Éditeur de liens', 'Options supplémentaires (-Wl,…)', 'Séparées par des virgules, passées à l’éditeur de liens via -Wl,', '--defsym=MON_SYMBOLE=1'),
  s('C32-LD', 'oXC32ld-extra-opts', 'Éditeur de liens', 'Options supplémentaires (pilote)', 'Ajoutées telles quelles à la commande d’édition de liens.', ''),
];

export type CompilerValues = Record<string, string>;

export function defaultValues(): CompilerValues {
  return Object.fromEntries(COMPILER_OPTIONS.map(o => [o.id, o.def]));
}

/* ---------------------------------------------------------------- configurations.xml */
const decode = (s: string) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const encode = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const reEsc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function sectionRange(xml: string, sec: Section): [number, number] | undefined {
  const a = xml.indexOf(`<${sec}>`);
  if (a < 0) return undefined;
  const e = xml.indexOf(`</${sec}>`, a);
  return e < 0 ? undefined : [a + sec.length + 2, e];
}
function entryRe(key: string) {
  return key === 'appendMe' ? /<appendMe\s+value="([^"]*)"\s*\/>/ : new RegExp(`<property\\s+key="${reEsc(key)}"\\s+value="([^"]*)"\\s*/>`);
}

/** Valeurs présentes dans configurations.xml (première configuration). */
export function readValuesFromXml(xml: string): CompilerValues {
  const v: CompilerValues = {};
  for (const o of COMPILER_OPTIONS) {
    const r = sectionRange(xml, o.section); if (!r) continue;
    const m = entryRe(o.key).exec(xml.slice(r[0], r[1]));
    if (m) v[o.id] = decode(m[1]);
  }
  return v;
}

/** Écrit les valeurs dans configurations.xml (sans toucher au reste du fichier). */
export function writeValuesToXml(xml: string, values: CompilerValues): string {
  const eol = xml.includes('\r\n') ? '\r\n' : '\n';
  for (const o of COMPILER_OPTIONS) {
    if (!(o.id in values)) continue;
    const val = encode(values[o.id] ?? '');
    let r = sectionRange(xml, o.section);
    if (!val && (!r || !entryRe(o.key).test(xml.slice(r[0], r[1])))) continue;   // rien à écrire
    if (!r) {
      // section absente : on l'ajoute dans la première configuration
      const end = xml.indexOf('</conf>'); if (end < 0) continue;
      xml = xml.slice(0, end) + `  <${o.section}>${eol}      </${o.section}>${eol}    ` + xml.slice(end);
      r = sectionRange(xml, o.section)!;
    }
    const body = xml.slice(r[0], r[1]);
    const line = o.key === 'appendMe' ? `<appendMe value="${val}"/>` : `<property key="${o.key}" value="${val}"/>`;
    const m = entryRe(o.key).exec(body);
    let nb: string;
    if (m) nb = body.slice(0, m.index) + line + body.slice(m.index + m[0].length);
    else nb = body.replace(/\s*$/, '') + `${eol}        ${line}${eol}      `;
    xml = xml.slice(0, r[0]) + nb + xml.slice(r[1]);
  }
  return xml;
}

export function readMplabValues(xDir: string): CompilerValues {
  const xml = readText(path.join(xDir, 'nbproject', 'configurations.xml'));
  return xml ? readValuesFromXml(xml) : {};
}
export function writeMplabValues(xDir: string, values: CompilerValues) {
  const p = path.join(xDir, 'nbproject', 'configurations.xml');
  const xml = readText(p); if (!xml) return;
  const out = writeValuesToXml(xml, values);
  if (out !== xml) writeText(p, out);
}

/* ---------------------------------------------------------------- lignes de commande */
const on = (v: CompilerValues, id: string) => v[id] === 'true';
const words = (s?: string) => (s || '').trim().split(/\s+/).filter(Boolean);

/** Options de xc32-gcc (sans -I/-D/-o), dans l'ordre de MPLAB X. */
export function ccFlags(v: CompilerValues, asm = false): { pre: string[]; post: string[] } {
  const pre: string[] = [];
  if (asm) return { pre: on(v, 'C32/enable-symbols') ? ['-g'] : [], post: [] };
  for (const o of COMPILER_OPTIONS) {
    if (o.section === 'C32-LD' || o.type !== 'bool' || !on(v, o.id)) continue;
    pre.push(o.flag!);
  }
  const opt = v['C32/optimization-level']; if (opt) pre.push(opt);
  for (const k of ['C32/pre-instruction-scheduling', 'C32/post-instruction-scheduling']) {
    const x = v[k]; if (x && x !== 'default') pre.push('-f' + x);
  }
  return { pre, post: words(v['C32/appendMe']) };
}

export function macros(v: CompilerValues): string[] {
  return (v['C32/preprocessor-macros'] || '').split(';').map(s => s.trim()).filter(Boolean);
}

/** Options de l'édition de liens : arguments du pilote et liste -Wl. */
export function ldFlags(v: CompilerValues): { driver: string[]; wl: string[] } {
  const driver: string[] = [];
  if (on(v, 'C32Global/wpo-lto')) driver.push('-flto', v['C32/optimization-level'] || '-O0');
  if (on(v, 'C32/generate-16-bit-code')) driver.push('-mips16');
  driver.push(...words(v['C32-LD/oXC32ld-extra-opts']));
  const wl: string[] = [`--defsym=_min_heap_size=${(v['C32-LD/heap-size'] || '0').trim() || '0'}`];
  const st = (v['C32-LD/stack-size'] || '').trim(); if (st) wl.push(`--defsym=_min_stack_size=${st}`);
  for (const id of ['C32-LD/remove-unused-sections', 'C32-LD/enable-check-sections', 'C32-LD/report-memory-usage', 'C32-LD/generate-cross-reference-file', 'C32-LD/warn-section-align']) {
    if (on(v, id)) wl.push(COMPILER_OPTIONS.find(o => o.id === id)!.flag!);
  }
  wl.push(...(v['C32-LD/appendMe'] || '').split(',').map(s => s.trim()).filter(Boolean));
  return { driver, wl };
}
