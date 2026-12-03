/*
 * Générateur de code "compatible MHC" : rend les templates FreeMarker de MPLAB Harmony v2
 * à partir de la configuration (.mhc) du projet.
 */
import { FtlEngine, FtlValue } from './ftl';
import { HconfigDb, Evaluator, collectDirectives, ActiveDirectives } from './hconfig';

export interface GenEnv {
  harmonyRoot: string;          // chemin harmony avec des '/'
  device: string;               // PIC32MX795F512L
  dataSheetId: string;          // DS60001156
  read: (absPath: string) => string | undefined;
  warn?: (m: string) => void;
}

/** Parties de Harmony réellement parcourues (le reste n'est pas utilisé par le configurateur). */
export const DEFAULT_ALLOW: RegExp[] = [
  /^config\//, /^utilities\/mhc\//, /^bsp\/config\//, /^bsp\/templates\//, /^bsp\/pic32mx_skes\//,
  /^framework\/config\//, /^framework\/driver\/config\//, /^framework\/system\/config\//,
  /^framework\/driver\/(adc|i2c|oc|spi|tmr|usart|ic)\//,
  /^framework\/system\/(common|clk|devcon|ports|int|debug|console|dma)\//,
  /^framework\/osal\//, /^framework\/peripheral\/config\//, /^framework\/peripheral\/[a-z0-9_]+\/(config|processor)\//,
];

export interface GeneratedFile { path: string; content: string; kind: 'system' | 'driver' | 'app' }
export interface GenResult {
  files: GeneratedFile[];
  harmonySources: string[];     // .c/.S de Harmony à compiler (chemins absolus)
  harmonyHeaders: string[];
  includeDirs: string[];        // chemins absolus supplémentaires (directives compiler)
  libraries: string[];
  warnings: string[];
  directives: ActiveDirectives;
}

export class MhcModel {
  db: HconfigDb;
  ev: Evaluator;
  warnings: string[] = [];
  constructor(public env: GenEnv, public user: Map<string, string>, projectHconfig?: { path: string; text?: string }, allow: RegExp[] = DEFAULT_ALLOW) {
    const warn = (m: string) => { this.warnings.push(m); env.warn?.(m); };
    this.db = new HconfigDb({
      harmonyRoot: env.harmonyRoot, device: env.device, dataSheetId: env.dataSheetId, read: env.read,
      allowSource: rel => allow.some(r => r.test(rel)), warn,
    });
    const root = projectHconfig?.path ?? env.harmonyRoot + '/utilities/mhc/config/harmony.hconfig';
    this.db.loadRoot(root, projectHconfig?.text);
    this.ev = new Evaluator(this.db, user);
  }

  set(name: string, value: string) { this.user.set(name, value); this.ev.invalidate(); }
  get(name: string) { return this.ev.value(name); }

  ftlModel(dir: ActiveDirectives): Record<string, FtlValue> {
    const m: Record<string, FtlValue> = {};
    for (const n of this.ev.allNames()) {
      const v = this.ev.value(n);
      m['CONFIG_' + n] = this.ev.isBool(n) ? v === 'y' : v;
    }
    for (const [k, v] of dir.lists) m['LIST_' + k] = v;
    m['HCONFIG_APP_INSTANCE'] = '0';
    return m;
  }
}

/** Convertit une destination MHC ($PROJECT_SOURCE_FILES/app/...) en chemin relatif au dossier firmware. */
export function mapDst(dst: string, configuration = 'default'): string | undefined {
  let d = dst.replace(/\$CONFIGURATION/g, configuration);
  const m = /^\$PROJECT_(?:SOURCE|HEADER)_FILES\/app\/(.*)$/.exec(d);
  if (m) return 'src/' + m[1];
  return undefined;
}

export interface RenderJob { src: string; rel: string }
/** Moteur de rendu : 'ts' (intégré) ou fonction externe (ex. vrai FreeMarker via Java). */
export type Renderer = (jobs: RenderJob[], data: Record<string, FtlValue>, env: GenEnv) => { out: Map<string, string>; warnings: string[] };

export const tsRenderer: Renderer = (jobs, data, env) => {
  const warnings: string[] = [];
  const eng = new FtlEngine({ root: env.harmonyRoot, loader: env.read, warn: m => warnings.push(m) });
  const out = new Map<string, string>();
  for (const j of jobs) {
    try { out.set(j.rel, eng.render(j.src, data)); }
    catch (e: any) { warnings.push(`Erreur dans ${j.src}: ${e.message}`); }
  }
  return { out, warnings };
};

/** Sérialise le modèle pour l'assistant Java (FtlRender). */
export function serializeModel(data: Record<string, FtlValue>): string {
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t');
  const lines: string[] = [];
  for (const [k, v] of Object.entries(data)) {
    if (typeof v === 'boolean') lines.push(`B\t${k}\t${v ? 'y' : 'n'}`);
    else if (Array.isArray(v)) { lines.push(`L\t${k}\t${v.length}`); for (const x of v) lines.push('\t' + esc(String(x))); }
    else if (typeof v === 'string') lines.push(`S\t${k}\t${esc(v)}`);
    else if (typeof v === 'number') lines.push(`S\t${k}\t${v}`);
  }
  return lines.join('\n') + '\n';
}

export function generate(model: MhcModel, opts: { configuration?: string; renderer?: Renderer } = {}): GenResult {
  const env = model.env;
  const dir = collectDirectives(model.db, model.ev);
  const data = model.ftlModel(dir);
  const jobs: RenderJob[] = [];
  const seen = new Set<string>();
  for (const t of dir.templates) {
    const rel = mapDst(t.dst, opts.configuration);
    if (!rel || seen.has(rel)) continue;
    seen.add(rel);
    jobs.push({ src: t.src, rel });
  }
  const { out, warnings } = (opts.renderer ?? tsRenderer)(jobs, data, env);
  const files: GeneratedFile[] = [];
  for (const j of jobs) {
    const content = out.get(j.rel);
    if (content === undefined) continue;
    const kind = /system_config\/[^/]+\/framework\//.test(j.rel) ? 'driver' : /system_config\//.test(j.rel) ? 'system' : 'app';
    files.push({ path: j.rel, content, kind });
  }
  const harmonySources: string[] = []; const harmonyHeaders: string[] = [];
  for (const f of dir.files) {
    if (!/^\$PROJECT_(SOURCE|HEADER)_FILES\//.test(f.dst)) continue;
    if (/\.(c|s|S|cpp)$/.test(f.src)) { if (!harmonySources.includes(f.src)) harmonySources.push(f.src); }
    else if (!harmonyHeaders.includes(f.src)) harmonyHeaders.push(f.src);
  }
  return { files, harmonySources, harmonyHeaders, includeDirs: dir.includes, libraries: dir.libraries, warnings: [...model.warnings, ...warnings], directives: dir };
}
