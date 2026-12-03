/* Logique du configurateur indépendante de VS Code (réutilisée par les tests). */
import { LoadedConfig, loadConfig, applyDerived, bspConfigs, bspImportStatus, importBsp } from './codegenCore';
import { COMPILER_OPTIONS, ccFlags, ldFlags, defaultValues } from './compilerOptions';
import { PAGES, exportPage, summary, pinsData, clockData, interruptsData, lookupConfig } from './configModel';
import { pinStateToSymbols, timerFor, PinState } from './device';

export interface PanelHost {
  post(m: any): void;
  confirm(msg: string, action: string): Promise<boolean>;
  info(title: string, detail: string): void;
  warn(msg: string): void;
  generate(cfg: LoadedConfig): Promise<void>;
  openFile(abs: string): void;
  syncMplab?(): boolean;
  notify?(msg: string): void;      // écrire les options XC32 dans le projet MPLAB X (réglage updateMplabProject)
}

export class PanelCore {
  page = 'home';
  filter = '';
  constructor(public cfg: LoadedConfig, private host: PanelHost) { }

  get dirty() { return [...this.cfg.model.user].some(([k, v]) => this.cfg.original.get(k) !== v); }

  state() {
    applyDerived(this.cfg);
    const cfg = this.cfg;
    const sum = summary(cfg);
    let data: any = {};
    switch (this.page) {
      case 'home': break;
      case 'clock': data = clockData(cfg); break;
      case 'pins': data = pinsData(cfg); break;
      case 'int': data = { rows: interruptsData(cfg) }; break;
      case 'xc32': data = this.compilerData(); break;
      default: {
        const pg = PAGES.find(p => p.id === this.page);
        if (pg) data = { nodes: exportPage(cfg, pg.path, this.filter || undefined) };
        data.pbclk = sum.clock.pbclk;
        if (this.page === 'oc') data.timers = this.timerTable();
      }
    }
    if (this.page === 'pins' || this.page === 'bsp') data.bsp = this.bspData();
    return { type: 'state', page: this.page, dirty: this.dirty, summary: sum, pages: PAGES.map(p => ({ id: p.id, title: p.title, icon: p.icon })), data };
  }
  refresh() { this.host.post(this.state()); }

  private bspData() {
    const configs = bspConfigs(this.cfg.project);
    return { configs: configs.map(c => ({ ...c, status: bspImportStatus(this.cfg, c.file) })) };
  }

  private compilerData() {
    const p = this.cfg.project;
    const values = p.compilerOptions();
    const cc = ccFlags(values), ld = ldFlags(values);
    const target = p.compilerTarget(this.host.syncMplab?.() ?? true);
    return {
      options: COMPILER_OPTIONS, values, defaults: defaultValues(), target,
      where: target === 'mplab' ? `${p.mplab!.name}.X/nbproject/configurations.xml (partagé avec MPLAB X)` : '.pic32studio/project.json',
      preview: {
        cc: ['xc32-gcc', ...cc.pre, '-c', '…', ...p.defines().map(d => '-D' + d), ...cc.post].join(' '),
        ld: ['xc32-gcc', ...ld.driver, '-o', '….elf', '-Wl,' + ld.wl.join(',')].join(' '),
      },
    };
  }

  private timerTable() {
    const g = (n: string) => this.cfg.model.get(n);
    const t: Record<string, { period: number; prescale: number }> = {};
    for (let i = 0; i < 12; i++) if (g(`DRV_TMR_INST_${i}`) === 'y') {
      const id = /TMR_ID_(\d+)/.exec(g(`DRV_TMR_PERIPHERAL_ID_IDX${i}`))?.[1];
      if (id) t['TMR' + id] = { period: Number(g(`DRV_TMR_PERIOD_IDX${i}`)) || 0, prescale: Number(/(\d+)$/.exec(g(`DRV_TMR_PRESCALE_IDX${i}`))?.[1] || 1) };
    }
    return t;
  }

  set(name: string, value: any) {
    const v = value === true ? 'y' : value === false ? 'n' : String(value);
    this.cfg.model.set(name, v);
  }

  async onMessage(m: any) {
    switch (m.type) {
      case 'ready': break;
      case 'page': this.page = m.page; this.filter = ''; break;
      case 'filter': this.filter = m.text || ''; break;
      case 'set': this.set(m.name, m.value); break;
      case 'setMany': for (const [k, v] of Object.entries(m.values)) this.set(k, v); break;
      case 'setPin': {
        const p = this.cfg.pins.find(x => x.num === m.num);
        if (p) for (const [k, v] of Object.entries(pinStateToSymbols(p, m.state as PinState))) this.set(k, v);
        break;
      }
      case 'timerCalc': {
        const r = timerFor(m.pbclk, Number(m.hz), !!m.is32, !!m.typeA);
        if (!r) { this.host.warn('Fréquence impossible à atteindre avec ce timer (essayez le mode 32 bits ou une autre fréquence).'); break; }
        this.set(`DRV_TMR_PRESCALE_IDX${m.inst}`, `TMR_PRESCALE_VALUE_${r.prescale}`);
        this.set(`DRV_TMR_PERIOD_IDX${m.inst}`, String(r.period));
        if (Math.abs(r.errorPct) > 0.01) this.host.warn(`Fréquence obtenue : ${r.actualHz.toFixed(3)} Hz (erreur ${r.errorPct.toFixed(3)} %).`);
        break;
      }
      case 'revert':
        if (this.dirty && !(await this.host.confirm('Annuler toutes les modifications non générées ?', 'Annuler les modifications'))) break;
        this.cfg = loadConfig(this.cfg.project); break;
      case 'generate': await this.host.generate(this.cfg); break;
      case 'help': {
        const c = lookupConfig(this.cfg, m.name);
        if (c) this.host.info(`${c.prompt} (${c.name})`, c.help || 'Pas d’aide disponible pour ce réglage.');
        return;
      }
      case 'setCompiler': {
        const p = this.cfg.project;
        const v = p.compilerOptions(); v[m.id] = String(m.value ?? '');
        p.saveCompilerOptions(v, this.host.syncMplab?.() ?? true);
        break;
      }
      case 'resetCompiler': {
        if (!(await this.host.confirm('Remettre toutes les options du compilateur XC32 à leurs valeurs par défaut ?', 'Réinitialiser'))) break;
        this.cfg.project.saveCompilerOptions(defaultValues(), this.host.syncMplab?.() ?? true);
        break;
      }
      case 'bspImport': {
        const c = bspConfigs(this.cfg.project).find(x => x.file === m.file);
        if (!c) break;
        const what = m.mode === 'all' ? 'toute la configuration' : 'la configuration des broches';
        if (!(await this.host.confirm(`Importer ${what} de « ${c.label} » ?\nLes réglages actuels correspondants seront remplacés (vous pourrez annuler avant de générer).`, 'Importer'))) break;
        const n = importBsp(this.cfg, c.file, m.mode === 'all' ? 'all' : 'pins');
        (this.host.notify || this.host.warn)(n ? `${n} réglage(s) importé(s) depuis le BSP. Cliquez sur « Générer le code » pour les appliquer.` : 'La configuration du projet correspond déjà au BSP.');
        break;
      }
      case 'openFile': this.host.openFile(this.cfg.project.abs(m.path)); return;
    }
    this.refresh();
  }

  showPage(page: string) { this.page = page; this.filter = ''; this.refresh(); }

  reloadFromDisk() { if (!this.dirty) { this.cfg = loadConfig(this.cfg.project); this.refresh(); } }
}
