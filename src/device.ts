/* Données du PIC32MX795F512L : brochage (lu depuis Harmony), calculs d'horloge, valeurs dérivées pour le .mhc */

export interface PinInfo {
  num: number;          // numéro de broche TQFP-100
  name: string;         // RG15, VDD, ...
  port?: string;        // A..G
  bit?: number;
  functions: string[];  // fonctions alternatives
  fiveV: boolean;       // tolérant 5 V
  an?: number;          // entrée analogique ANx
  cn?: number;          // change notification CNx
}

/** Lit utilities/mhc/pin_xml/pins/MX_795_L.xml (boîtier "TQFP" = package 1). */
export function parsePinXml(xml: string, packageName = 'TQFP'): PinInfo[] {
  const pkg = new RegExp(`<package[^>]*id="(\\d+)"[^>]*name="${packageName}"`).exec(xml)?.[1] || '1';
  const pins: PinInfo[] = [];
  for (const m of xml.matchAll(/<pin name="([^"]+)">([\s\S]*?)<\/pin>/g)) {
    const body = m[2];
    const num = new RegExp(`<number package="${pkg}" pin="(\\d+)"`).exec(body)?.[1];
    if (!num) continue;
    const functions = Array.from(body.matchAll(/<function name="([^"]+)"/g), f => f[1]);
    const pm = /^R([A-K])(\d+)$/.exec(m[1]);
    const an = functions.map(f => /^AN(\d+)$/.exec(f)).find(Boolean);
    const cn = functions.map(f => /^CN(\d+)$/.exec(f)).find(Boolean);
    pins.push({
      num: Number(num), name: m[1], port: pm?.[1], bit: pm ? Number(pm[2]) : undefined, functions,
      fiveV: /<modifier value="5V"/.test(body), an: an ? Number(an[1]) : undefined, cn: cn ? Number(cn[1]) : undefined,
    });
  }
  return pins.sort((a, b) => a.num - b.num);
}

export interface PinState { name: string; dir: 'In' | 'Out'; lat: 'Low' | 'High'; mode: 'DIGITAL' | 'ANALOG'; pu: boolean; od: boolean; cn: boolean }

export function readPinState(get: (n: string) => string, p: PinInfo): PinState {
  const k = (s: string) => get(`BSP_PIN_${p.num}_${s}`);
  const mode = k('MODE');
  return {
    name: k('FUNCTION_NAME'), dir: k('DIR') === 'Out' ? 'Out' : 'In', lat: k('LAT') === 'High' ? 'High' : 'Low',
    mode: p.an !== undefined && mode !== 'DIGITAL' ? 'ANALOG' : 'DIGITAL',
    pu: k('PU') === 'True', od: k('OD') === 'True', cn: k('CN') === 'True',
  };
}

export function pinStateToSymbols(p: PinInfo, s: PinState): Record<string, string> {
  const r: Record<string, string> = {
    [`BSP_PIN_${p.num}_FUNCTION_NAME`]: s.name,
    [`BSP_PIN_${p.num}_DIR`]: s.dir === 'Out' ? 'Out' : '',
    [`BSP_PIN_${p.num}_LAT`]: s.lat === 'High' ? 'High' : '',
    [`BSP_PIN_${p.num}_PU`]: s.pu ? 'True' : '',
    [`BSP_PIN_${p.num}_OD`]: s.od ? 'True' : '',
    [`BSP_PIN_${p.num}_CN`]: s.cn ? 'True' : '',
  };
  if (p.port) {
    r[`BSP_PIN_${p.num}_PORT_PIN`] = String(p.bit);
    r[`BSP_PIN_${p.num}_PORT_CHANNEL`] = p.port;
    r[`BSP_PIN_${p.num}_MODE`] = p.an !== undefined ? s.mode : 'DIGITAL';
  }
  return r;
}

/** Valeurs calculées par le gestionnaire de broches de MHC (Java) et stockées dans le .mhc. */
export function derivedPortSymbols(pins: PinInfo[], get: (n: string) => string): Record<string, string> {
  let an = 0, cnpu = 0, cnen = 0;
  for (const p of pins) {
    if (!p.port) continue;
    const s = readPinState(get, p);
    if (p.an !== undefined && s.mode === 'ANALOG') an |= 1 << p.an;
    if (p.cn !== undefined && s.pu) cnpu |= 1 << p.cn;
    if (p.cn !== undefined && s.cn) cnen |= 1 << p.cn;
  }
  const hx = (n: number) => '0x' + (n >>> 0).toString(16);
  return { SYS_PORT_ADPCFG: hx(an), SYS_PORT_CNPU: hx(cnpu), SYS_PORT_CNEN: hx(cnen) };
}

/* ---------------------------------------------------------------- horloge */
export interface ClockResult {
  source: string; inputHz: number; pllInHz?: number; sysclk: number; pbclk: number; usbHz?: number;
  errors: string[]; warnings: string[];
}
const num = (s: string, re: RegExp, d: number) => { const m = re.exec(s || ''); return m ? Number(m[1]) : d; };

export function computeClock(get: (n: string) => string): ClockResult {
  const fnosc = get('FNOSC') || 'PRIPLL';
  const poscmod = get('POSCMOD') || 'XT';
  const xtal = Number(get('SYS_CLK_CONFIG_PRIMARY_XTAL') || '8000000') || 8000000;
  const sosc = Number(get('SYS_CLK_CONFIG_SECONDARY_XTAL') || '32768') || 32768;
  const idiv = num(get('FPLLIDIV'), /DIV_(\d+)/, 2);
  const mul = num(get('FPLLMUL'), /MUL_(\d+)/, 20);
  const odiv = num(get('FPLLODIV'), /DIV_(\d+)/, 1);
  const pbdiv = num(get('FPBDIV'), /DIV_(\d+)/, 1);
  const frcdiv = num(get('SYS_CLK_FRCDIV'), /DIV_(\d+)/, 2);
  const errors: string[] = []; const warnings: string[] = [];
  const FRC = 8_000_000;
  let input = 0; let usesPll = false; let source = fnosc;
  switch (fnosc) {
    case 'PRIPLL': input = xtal; usesPll = true; break;
    case 'FRCPLL': input = FRC; usesPll = true; break;
    case 'PRI': input = xtal; break;
    case 'FRC': input = FRC; break;
    case 'FRCDIV': input = FRC / frcdiv; break;
    case 'FRCDIV16': input = FRC / 16; break;
    case 'SOSC': input = sosc; break;
    case 'LPRC': input = 31_250; break;
    default: input = xtal; source = fnosc;
  }
  if ((fnosc === 'PRIPLL' || fnosc === 'PRI') && poscmod === 'OFF') errors.push("L'oscillateur primaire est désactivé (POSCMOD = OFF) alors que FNOSC l'utilise.");
  let sysclk = input; let pllIn: number | undefined;
  if (usesPll) {
    pllIn = input / idiv;
    if (pllIn < 4_000_000 || pllIn > 5_000_000) errors.push(`Entrée de la PLL = ${(pllIn / 1e6).toFixed(3)} MHz : elle doit être entre 4 et 5 MHz (réglez FPLLIDIV).`);
    sysclk = pllIn * mul / odiv;
  }
  if (sysclk > 80_000_000) errors.push(`SYSCLK = ${(sysclk / 1e6).toFixed(2)} MHz dépasse le maximum de 80 MHz.`);
  const pbclk = sysclk / pbdiv;
  let usbHz: number | undefined;
  if ((get('UPLLEN') || 'ON') === 'ON') {
    const uidiv = num(get('UPLLIDIV'), /DIV_(\d+)/, 2);
    const uin = xtal / uidiv;
    usbHz = uin * 12;
    if (Math.abs(uin - 4_000_000) > 1) warnings.push(`USB : l'entrée de la PLL USB vaut ${(uin / 1e6).toFixed(3)} MHz (4 MHz requis, réglez UPLLIDIV).`);
  }
  if (poscmod === 'XT' && xtal > 10_000_000) warnings.push('Quartz > 10 MHz : utilisez POSCMOD = HS.');
  if (poscmod === 'HS' && xtal < 10_000_000) warnings.push('Quartz < 10 MHz : POSCMOD = XT est recommandé.');
  return { source, inputHz: input, pllInHz: pllIn, sysclk, pbclk, usbHz, errors, warnings };
}

export function derivedClockSymbols(get: (n: string) => string): Record<string, string> {
  const c = computeClock(get);
  const r: Record<string, string> = {
    SYS_CLK_FREQ: String(Math.round(c.sysclk)),
    SYS_CLK_PBCLK_FREQ: String(Math.round(c.pbclk)),
  };
  if (c.usbHz) r.SYS_CLK_UPLL_BEFORE_DIV2_FREQ = String(Math.round(c.usbHz));
  return r;
}

/* ---------------------------------------------------------------- calculateur de timer */
export const PRESCALERS_B = [1, 2, 4, 8, 16, 32, 64, 256];
export const PRESCALERS_A = [1, 8, 64, 256];

export interface TimerCalc { prescale: number; period: number; actualHz: number; errorPct: number }
/** Meilleur couple (prescaler, période) pour une fréquence d'interruption voulue. */
export function timerFor(pbclk: number, targetHz: number, is32 = false, typeA = false): TimerCalc | undefined {
  if (!(targetHz > 0)) return undefined;
  const max = is32 ? 0xFFFFFFFF : 0xFFFF;
  let best: TimerCalc | undefined;
  for (const ps of typeA ? PRESCALERS_A : PRESCALERS_B) {
    const ticks = pbclk / ps / targetHz;
    const period = Math.round(ticks) - 1;
    if (period < 1 || period > max) continue;
    const actual = pbclk / ps / (period + 1);
    const err = (actual - targetHz) / targetHz * 100;
    if (!best || Math.abs(err) < Math.abs(best.errorPct) - 1e-9 || (Math.abs(err) - Math.abs(best.errorPct) < 1e-9 && ps < best.prescale && Math.abs(err) <= Math.abs(best.errorPct))) {
      if (!best || Math.abs(err) < Math.abs(best.errorPct) - 1e-9) best = { prescale: ps, period, actualHz: actual, errorPct: err };
    }
  }
  return best;
}
