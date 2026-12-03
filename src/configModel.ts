/* Données envoyées au configurateur graphique (sans dépendance à VS Code). */
import { Item, ConfigItem } from './mhc/hconfig';
import { LoadedConfig } from './codegenCore';
import { computeClock, readPinState, PinState } from './device';

export interface UiConfig {
  k: 'config'; name: string; prompt: string; type: string; value: string; isDefault: boolean;
  options?: string[]; min?: number; max?: number; help?: string; inst?: number;
}
export interface UiMenu { k: 'menu'; title: string; children: UiNode[] }
export interface UiComment { k: 'comment'; text: string }
export type UiNode = UiConfig | UiMenu | UiComment;

export const PAGES: { id: string; title: string; path: string[]; icon: string }[] = [
  { id: 'tmr', title: 'Timers', icon: 'clock', path: ['Harmony Framework Configuration', 'Drivers', 'Timer'] },
  { id: 'oc', title: 'Output Compare / PWM', icon: 'pulse', path: ['Harmony Framework Configuration', 'Drivers', 'OC'] },
  { id: 'ic', title: 'Input Capture', icon: 'record', path: ['Harmony Framework Configuration', 'Drivers', 'IC'] },
  { id: 'adc', title: 'ADC (driver Harmony)', icon: 'graph', path: ['Harmony Framework Configuration', 'Drivers', 'ADC'] },
  { id: 'usart', title: 'UART / USART', icon: 'arrow-swap', path: ['Harmony Framework Configuration', 'Drivers', 'USART'] },
  { id: 'spi', title: 'SPI', icon: 'git-compare', path: ['Harmony Framework Configuration', 'Drivers', 'SPI'] },
  { id: 'i2c', title: 'I2C', icon: 'link', path: ['Harmony Framework Configuration', 'Drivers', 'I2C'] },
  { id: 'sys', title: 'Services système', icon: 'server', path: ['Harmony Framework Configuration', 'System Services'] },
  { id: 'devcfg', title: 'Bits de configuration', icon: 'settings', path: ['Device & Project Configuration', '$DEVICE Device Configuration'] },
  { id: 'bsp', title: 'BSP', icon: 'circuit-board', path: ['BSP Configuration'] },
  { id: 'all', title: 'Tous les réglages', icon: 'list-tree', path: [] },
];

const instOf = (name: string): number | undefined => {
  const m = /_IDX(\d+)(?:_|$)|_INST(?:ANCE)?_?(\d+)$|_IDX_(\d+)$|INSTANCE(\d+)$/.exec(name);
  if (!m) return undefined;
  return Number(m[1] ?? m[2] ?? m[3] ?? m[4]);
};

function findMenu(items: Item[], title: string): Item[][] {
  const res: Item[][] = [];
  const walk = (its: Item[]) => {
    for (const it of its) {
      if (it.k === 'menu') { if (it.title === title) res.push(it.items); else walk(it.items); }
      else if (it.k === 'ifblock' || it.k === 'choice') walk(it.items);
    }
  };
  walk(items);
  return res;
}

/** Contenu (menus/réglages visibles) d'une page du configurateur. */
export function exportPage(cfg: LoadedConfig, path: string[], filter?: string): UiNode[] {
  const { model } = cfg; const ev = model.ev; const db = model.db;
  let roots: Item[][] = [db.root];
  for (const t of path) roots = roots.flatMap(r => findMenu(r, t)).slice(0, 1);
  const f = filter?.toLowerCase();
  const menuVisible = (m: Extract<Item, { k: 'menu' }>) => m.depends.every(d => ev.test(d)) && m.ctx.every(d => ev.test(d));
  const conv = (its: Item[], seen: Set<string>): UiNode[] => {
    const out: UiNode[] = [];
    for (const it of its) {
      if (it.k === 'ifblock') { if (ev.test(it.cond)) out.push(...conv(it.items, seen)); }
      else if (it.k === 'choice') { if (it.depends.every(d => ev.test(d)) && it.ctx.every(d => ev.test(d))) out.push(...conv(it.items, seen)); }
      else if (it.k === 'menu') {
        if (!menuVisible(it) || /RTOS Configuration|_OLD_STATIC|BACKWARD_COMPATIBILITY/.test(it.title)) continue;
        const ch = conv(it.items, seen);
        if (ch.length) out.push({ k: 'menu', title: it.title.replace('$DEVICE', model.env.device), children: ch });
      } else if (it.k === 'comment') {
        if (!f && it.depends.every(d => ev.test(d)) && it.ctx.every(d => ev.test(d))) out.push({ k: 'comment', text: it.text });
      } else if (it.k === 'config') {
        const c = it as ConfigItem;
        if (!c.prompt || seen.has(c.name) || !ev.depsOk(c)) continue;
        if (f && !(c.name.toLowerCase().includes(f) || c.prompt.toLowerCase().includes(f))) continue;
        seen.add(c.name);
        out.push(uiConfig(cfg, c));
      }
    }
    return out;
  };
  const seen = new Set<string>();
  return roots.flatMap(r => conv(r, seen));
}

export function uiConfig(cfg: LoadedConfig, c: ConfigItem): UiConfig {
  const { model } = cfg; const ev = model.ev; const db = model.db;
  const u: UiConfig = {
    k: 'config', name: c.name, prompt: c.prompt || c.name, type: c.type || 'string',
    value: ev.value(c.name), isDefault: !model.user.has(c.name), help: c.help, inst: instOf(c.name),
  };
  if (c.range) {
    const parts = c.range.trim().split(/\s+/);
    if (parts.length === 1 && db.enums.has(parts[0])) u.options = db.enums.get(parts[0]);
    else if (parts.length >= 2) {
      const val = (s: string) => /^-?\d+$/.test(s) ? Number(s) : /^0x/i.test(s) ? parseInt(s, 16) : Number(ev.value(s));
      u.min = val(parts[0]); u.max = val(parts[1]);
    }
  }
  return u;
}

export function lookupConfig(cfg: LoadedConfig, name: string): UiConfig | undefined {
  const defs = cfg.model.db.symbols.get(name);
  const d = defs?.find(x => x.prompt) || defs?.[0];
  return d ? uiConfig(cfg, d) : undefined;
}

/* ---------------------------------------------------------------- vue d'ensemble */
const CLOCK_SYMS = ['FNOSC', 'POSCMOD', 'FPLLIDIV', 'FPLLMUL', 'FPLLODIV', 'FPBDIV', 'UPLLIDIV', 'UPLLEN', 'FSOSCEN', 'IESO', 'FCKSM', 'OSCIOFNC', 'FWDTEN', 'WDTPS', 'DEBUG', 'ICESEL'];

export function clockData(cfg: LoadedConfig) {
  const get = (n: string) => cfg.model.get(n);
  const syms: Record<string, { value: string; options: string[] }> = {};
  for (const s of CLOCK_SYMS) syms[s] = { value: get(s), options: cfg.model.db.enums.get('DEVCFG_' + s) || [] };
  return { syms, xtal: get('SYS_CLK_CONFIG_PRIMARY_XTAL'), clock: computeClock(get) };
}

/** Fonctions périphériques actives (pour colorer les broches et détecter les conflits). */
export function activeFunctions(cfg: LoadedConfig): Map<string, string> {
  const get = (n: string) => cfg.model.get(n);
  const on = (n: string) => get(n) === 'y';
  const act = new Map<string, string>(); // fonction -> description
  const idx = (prefix: string, max = 12) => Array.from({ length: max }, (_, i) => i);
  if (on('USE_DRV_OC')) for (const i of idx('OC', 5)) if (on(`DRV_OC_INST_IDX${i}`)) {
    const id = /OC_ID_(\d+)/.exec(get(`DRV_OC_PERIPHERAL_ID_IDX${i}`))?.[1]; if (id) act.set('OC' + id, `Output Compare ${id} (driver OC${i})`);
  }
  if (on('USE_DRV_USART')) for (const i of idx('U', 6)) if (on(`DRV_USART_INST_IDX${i}`)) {
    const id = /USART_ID_(\d+)/.exec(get(`DRV_USART_PERIPHERAL_ID_IDX${i}`))?.[1];
    if (id) { act.set(`U${id}TX`, `UART${id} TX`); act.set(`U${id}RX`, `UART${id} RX`); const hs = get(`DRV_USART_HANDSHAKE_MODE_IDX${i}`); if (/FLOW_CONTROL/.test(hs)) { act.set(`U${id}RTS`, `UART${id} RTS`); act.set(`U${id}CTS`, `UART${id} CTS`); } }
  }
  if (on('USE_DRV_SPI')) for (const i of idx('S', 6)) if (on(`DRV_SPI_IDX${i}`) || on(`DRV_SPI_INST_IDX${i}`)) {
    const id = /SPI_ID_(\d+)/.exec(get(`DRV_SPI_SPI_ID_IDX${i}`) || get(`DRV_SPI_PERIPHERAL_ID_IDX${i}`))?.[1];
    if (id) for (const f of ['SDO', 'SDI', 'SCK']) act.set(`${f}${id}`, `SPI${id} ${f}`);
  }
  if (on('USE_DRV_I2C')) for (const i of idx('I', 5)) if (on(`DRV_I2C_INST_IDX${i}`)) {
    const id = /I2C_ID_(\d+)/.exec(get(`DRV_I2C_PERIPHERAL_ID_IDX${i}`))?.[1];
    if (id) { act.set(`SDA${id}`, `I2C${id} SDA`); act.set(`SCL${id}`, `I2C${id} SCL`); }
  }
  if (on('USE_DRV_IC')) for (const i of idx('IC', 5)) if (on(`DRV_IC_INST_IDX${i}`)) {
    const id = /IC_ID_(\d+)/.exec(get(`DRV_IC_PERIPHERAL_ID_IDX${i}`))?.[1]; if (id) act.set('IC' + id, `Input Capture ${id}`);
  }
  if (on('USE_DRV_TMR')) for (const i of idx('T', 12)) if (on(`DRV_TMR_INST_${i}`)) {
    const id = /TMR_ID_(\d+)/.exec(get(`DRV_TMR_PERIPHERAL_ID_IDX${i}`))?.[1];
    const cs = Object.keys(Object.fromEntries(cfg.model.user)).find(k => new RegExp(`^DRV_TMR_CLOCK_SOURCE_\\d_IDX${i}$`).test(k));
    if (id && cs && /EXTERNAL/.test(get(cs))) act.set(`T${id}CK`, `Horloge externe Timer${id}`);
  }
  if ((get('POSCMOD') || 'XT') !== 'OFF') { act.set('OSC1', 'Quartz primaire'); act.set('OSC2', 'Quartz primaire'); }
  if (get('FSOSCEN') === 'ON') { act.set('SOSCI', 'Quartz secondaire'); act.set('SOSCO', 'Quartz secondaire'); }
  return act;
}

export function pinsData(cfg: LoadedConfig) {
  const get = (n: string) => cfg.model.get(n);
  const act = activeFunctions(cfg);
  const warnings: string[] = [];
  const pins = cfg.pins.map(p => {
    const st: PinState | undefined = p.port ? readPinState(get, p) : undefined;
    const active = p.functions.filter(f => act.has(f)).map(f => ({ f, desc: act.get(f)! }));
    if (active.length > 1) warnings.push(`Broche ${p.num} (${p.name}) : conflit entre ${active.map(a => a.f).join(' et ')}.`);
    if (st && active.some(a => /RX$|SDI|^IC\d|CK$/.test(a.f)) && st.dir === 'Out') warnings.push(`Broche ${p.num} (${p.name}) : ${active.map(a => a.f).join('/')} est une entrée mais la broche est configurée en sortie.`);
    if (st && st.mode === 'ANALOG' && st.dir === 'Out') warnings.push(`Broche ${p.num} (${p.name}) : sortie configurée en mode analogique.`);
    return { ...p, state: st, active };
  });
  return { pins, warnings };
}

export function summary(cfg: LoadedConfig) {
  const get = (n: string) => cfg.model.get(n);
  const c = computeClock(get);
  const mods: { name: string; detail: string }[] = [];
  const count = (prefix: string, re: RegExp) => [...Array(12).keys()].filter(i => get(prefix.replace('#', String(i))) === 'y').length;
  if (get('USE_DRV_TMR') === 'y') mods.push({ name: 'Timers', detail: `${count('DRV_TMR_INST_#', /./)} instance(s), mode ${get('DRV_TMR_DRIVER_MODE')}` });
  if (get('USE_DRV_OC') === 'y') mods.push({ name: 'Output Compare', detail: `${get('DRV_OC_INSTANCES_NUMBER')} instance(s)` });
  if (get('USE_DRV_IC') === 'y') mods.push({ name: 'Input Capture', detail: `${get('DRV_IC_INSTANCES_NUMBER')} instance(s)` });
  if (get('USE_DRV_ADC') === 'y') mods.push({ name: 'ADC', detail: `mode ${get('DRV_ADC_DRIVER_MODE')}` });
  if (get('USE_DRV_USART') === 'y') mods.push({ name: 'USART', detail: `${get('DRV_USART_INSTANCES_NUMBER')} instance(s), mode ${get('DRV_USART_DRIVER_MODE')}` });
  if (get('USE_DRV_SPI') === 'y') mods.push({ name: 'SPI', detail: `${get('DRV_SPI_INSTANCES_NUMBER')} instance(s)` });
  if (get('USE_DRV_I2C') === 'y') mods.push({ name: 'I2C', detail: `${get('DRV_I2C_INSTANCES_NUMBER')} instance(s)` });
  if (get('USE_BSP') === 'y') mods.push({ name: 'BSP', detail: get('BSP_PIC32MX_SKES') === 'y' ? 'PIC32MX Starter Kit ETML-ES' : 'autre' });
  const pd = pinsData(cfg);
  const changed = [...cfg.model.user].filter(([k, v]) => cfg.original.get(k) !== v).map(([k, v]) => ({ name: k, from: cfg.original.get(k) ?? '', to: v }));
  return { project: cfg.project.name, device: cfg.project.device, harmony: cfg.project.harmonyRoot, clock: c, modules: mods, warnings: [...c.errors, ...c.warnings, ...pd.warnings], changed };
}

/** Liste des interruptions configurées (priorités) pour la page dédiée. */
export function interruptsData(cfg: LoadedConfig) {
  const rows: { group: string; prio?: UiConfig; sub?: UiConfig; label: string }[] = [];
  const ev = cfg.model.ev;
  const all = [...cfg.model.db.symbols.values()].flat().filter(d => d.prompt && /PRIORITY|INT_PRIO/.test(d.name) && !/SUB_?PRIORITY|SUBPRIO/.test(d.name) && ev.depsOk(d));
  const seen = new Set<string>();
  for (const d of all) {
    if (seen.has(d.name)) continue; seen.add(d.name);
    const subName = [d.name.replace('PRIORITY', 'SUB_PRIORITY'), d.name.replace('PRIORITY', 'SUBPRIORITY'), d.name.replace('PRIO', 'SUBPRIO')].find(n => n !== d.name && cfg.model.db.symbols.has(n));
    const sub = subName ? cfg.model.db.symbols.get(subName)!.find(x => x.prompt) : undefined;
    const group = /^DRV_([A-Z0-9]+)_/.exec(d.name)?.[1] || /^SYS_([A-Z0-9]+)_/.exec(d.name)?.[1] || d.name.split('_')[0];
    const inst = instOf(d.name);
    let label = group + (inst !== undefined ? ` ${inst}` : '');
    const pid = inst !== undefined ? ev.value(`DRV_${group}_PERIPHERAL_ID_IDX${inst}`) : '';
    if (pid) label += ` (${pid})`;
    if (/XMIT|_TX_/.test(d.name)) label += ' – émission'; else if (/RCV|_RX_|RECEIVE/.test(d.name)) label += ' – réception'; else if (/_ERR_|ERROR/.test(d.name)) label += ' – erreur';
    rows.push({ group, label, prio: uiConfig(cfg, d), sub: sub ? uiConfig(cfg, sub) : undefined });
  }
  return rows;
}
