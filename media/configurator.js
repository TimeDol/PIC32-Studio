// Configurateur graphique PIC32 Studio (webview)
(function () {
  const vscode = typeof acquireVsCodeApi === 'function' ? acquireVsCodeApi() : { postMessage: (m) => window.__mockPost && window.__mockPost(m), getState: () => null, setState: () => { } };
  let S = null;            // dernier état reçu
  let selPin = (vscode.getState() || {}).selPin || 17;
  let pinFilter = '', pinUsedOnly = false, searchText = '';
  const app = document.getElementById('app');
  const post = (m) => vscode.postMessage(m);

  /* ------------------------------------------------------------ helpers DOM */
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'class') e.className = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k === 'style') e.setAttribute('style', v);
      else if (k in e && typeof v !== 'string') e[k] = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(Infinity)) if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
    return e;
  }
  const svgNS = 'http://www.w3.org/2000/svg';
  function s(tag, attrs, ...kids) {
    const e = document.createElementNS(svgNS, tag);
    for (const [k, v] of Object.entries(attrs || {})) if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v);
    for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(String(c)));
    return e;
  }
  const fmtHz = (hz) => {
    if (hz === undefined || hz === null || !isFinite(hz)) return '–';
    const a = Math.abs(hz);
    if (a >= 1e6) return +(hz / 1e6).toFixed(3) + ' MHz';
    if (a >= 1e3) return +(hz / 1e3).toFixed(3) + ' kHz';
    return +hz.toFixed(3) + ' Hz';
  };
  const fmtT = (sec) => {
    if (!isFinite(sec)) return '–';
    if (sec >= 1) return +sec.toFixed(4) + ' s';
    if (sec >= 1e-3) return +(sec * 1e3).toFixed(4) + ' ms';
    if (sec >= 1e-6) return +(sec * 1e6).toFixed(3) + ' µs';
    return +(sec * 1e9).toFixed(1) + ' ns';
  };

  /* ------------------------------------------------------------ libellés lisibles */
  const OC_MODES = {
    OC_COMPARE_PWM_MODE_WITHOUT_FAULT_PROTECTION: 'PWM (sans protection défaut)',
    OC_COMPARE_PWM_MODE_WITH_FAULT_PROTECTION: 'PWM (avec protection défaut)',
    OC_DUAL_COMPARE_CONTINUOUS_PULSE_MODE: 'Double comparaison – impulsions continues',
    OC_DUAL_COMPARE_SINGLE_PULSE_MODE: 'Double comparaison – impulsion unique',
    OC_SET_HIGH_SINGLE_PULSE_MODE: 'Comparaison simple – mise à 1',
    OC_SET_LOW_SINGLE_PULSE_MODE: 'Comparaison simple – mise à 0',
    OC_TOGGLE_CONTINUOUS_PULSE_MODE: 'Comparaison – basculement continu',
    OC_COMPARE_TURN_OFF_MODE: 'Désactivé',
  };
  function pretty(v) {
    if (v === undefined || v === null) return '';
    let m;
    if (OC_MODES[v]) return OC_MODES[v];
    if ((m = /^TMR_PRESCALE_VALUE_(\d+)$/.exec(v))) return '1:' + m[1];
    if ((m = /^INT_PRIORITY_LEVEL(\d)$/.exec(v))) return 'Niveau ' + m[1];
    if (v === 'INT_DISABLE_INTERRUPT') return 'Désactivée';
    if ((m = /^INT_SUBPRIORITY_LEVEL(\d)$/.exec(v))) return 'Sous-niveau ' + m[1];
    if ((m = /^TMR_ID_(\d+)$/.exec(v))) return 'Timer ' + m[1];
    if ((m = /^OC_ID_(\d+)$/.exec(v))) return 'OC' + m[1];
    if ((m = /^IC_ID_(\d+)$/.exec(v))) return 'IC' + m[1];
    if ((m = /^USART_ID_(\d+)$/.exec(v))) return 'UART' + m[1];
    if ((m = /^SPI_ID_(\d+)$/.exec(v))) return 'SPI' + m[1];
    if ((m = /^I2C_ID_(\d+)$/.exec(v))) return 'I2C' + m[1];
    if ((m = /^DIV_(\d+)$/.exec(v))) return '÷' + m[1];
    if ((m = /^MUL_(\d+)$/.exec(v))) return '×' + m[1];
    if ((m = /^OC_TIMER_16BIT_TMR(\d)$/.exec(v))) return 'Timer ' + m[1] + ' (16 bits)';
    if ((m = /^OC_TIMER_32BIT_TMR(\d)_TMR(\d)$/.exec(v))) return `Timer ${m[1]}+${m[2]} (32 bits)`;
    if ((m = /^DRV_TMR_OPERATION_MODE_(\d+)_BIT$/.exec(v))) return m[1] + ' bits';
    if (v === 'DRV_TMR_CLKSOURCE_INTERNAL') return 'Interne (PBCLK)';
    if (v === 'DRV_TMR_CLKSOURCE_EXTERNAL_SYNCHRONOUS') return 'Externe (TxCK) synchrone';
    if (v === 'DRV_TMR_CLKSOURCE_EXTERNAL_ASYNCHRONOUS') return 'Externe (TxCK) asynchrone';
    if (v === 'STATIC') return 'Statique'; if (v === 'DYNAMIC') return 'Dynamique';
    if ((m = /^PS(\d+)$/.exec(v))) return '1:' + m[1];
    return v;
  }

  /* ------------------------------------------------------------ contrôles */
  function control(c, onSet) {
    const set = onSet || ((v) => post({ type: 'set', name: c.name, value: v }));
    const key = 'c:' + c.name;
    if (c.type === 'bool' || (c.type === '' && (c.value === 'y' || c.value === 'n'))) {
      return h('label', { class: 'switch', title: c.name }, h('input', { type: 'checkbox', checked: c.value === 'y', 'data-key': key, onchange: (e) => set(e.target.checked ? 'y' : 'n') }), h('span'));
    }
    if (c.options && c.options.length) {
      const opts = c.options.includes(c.value) || !c.value ? c.options : [c.value, ...c.options];
      return h('select', { 'data-key': key, title: c.value, onchange: (e) => set(e.target.value) },
        opts.map(o => h('option', { value: o, selected: o === c.value, title: o }, pretty(o))));
    }
    if (c.type === 'int' || c.type === 'hex' || c.min !== undefined) {
      return h('input', { type: c.type === 'hex' ? 'text' : 'number', value: c.value, min: c.min, max: c.max, 'data-key': key,
        onchange: (e) => { let v = e.target.value.trim(); if (c.type !== 'hex' && c.min !== undefined && v !== '') v = String(Math.min(c.max ?? Infinity, Math.max(c.min, Number(v)))); set(v); } });
    }
    return h('input', { type: 'text', value: c.value, 'data-key': key, onchange: (e) => set(e.target.value) });
  }
  function row(c) {
    return h('div', { class: 'row' + (c.isDefault ? ' default' : '') },
      h('div', { class: 'lbl' }, h('span', null, c.prompt, c.help ? h('span', { class: 'help', title: 'Aide', onclick: () => post({ type: 'help', name: c.name }) }, ' ⓘ') : null), h('span', { class: 'name' }, c.name)),
      h('div', { class: 'ctl' }, control(c)));
  }

  /* ------------------------------------------------------------ squelette */
  const NAV = [
    { sect: 'Projet' }, { id: 'home', title: 'Vue d’ensemble', ico: '⌂' }, { id: 'clock', title: 'Horloge', ico: '◷' }, { id: 'pins', title: 'Broches', ico: '⌗' }, { id: 'int', title: 'Interruptions', ico: '⚡' }, { id: 'xc32', title: 'Compilateur XC32', ico: '⚒' },
    { sect: 'Périphériques' }, { id: 'tmr', ico: '⏱' }, { id: 'oc', ico: '∿' }, { id: 'ic', ico: '◉' }, { id: 'adc', ico: '◢' }, { id: 'usart', ico: '⇄' }, { id: 'spi', ico: '⇆' }, { id: 'i2c', ico: '⇋' },
    { sect: 'Système' }, { id: 'sys', ico: '⚙' }, { id: 'devcfg', ico: '☰' }, { id: 'bsp', ico: '▣' }, { id: 'all', ico: '≡' },
  ];
  const MOD_OF = { tmr: 'Timers', oc: 'Output Compare', ic: 'Input Capture', adc: 'ADC', usart: 'USART', spi: 'SPI', i2c: 'I2C', bsp: 'BSP' };

  function render() {
    if (!S) { app.textContent = 'Chargement…'; return; }
    const main = document.querySelector('main');
    const scroll = main ? main.scrollTop : 0;
    const focusKey = document.activeElement && document.activeElement.getAttribute && document.activeElement.getAttribute('data-key');
    const sum = S.summary;
    const errs = sum.clock.errors.length;
    const header = h('header', null,
      h('span', { class: 'title' }, sum.project), h('span', { class: 'dev' }, sum.device),
      h('span', { class: 'badges' },
        h('span', { class: 'badge' + (errs ? ' err' : ''), title: 'Horloge système' }, 'SYSCLK ', h('b', null, fmtHz(sum.clock.sysclk))),
        h('span', { class: 'badge', title: 'Horloge des périphériques (timers, UART…)' }, 'PBCLK ', h('b', null, fmtHz(sum.clock.pbclk))),
        sum.warnings.length ? h('span', { class: 'badge err', title: sum.warnings.join('\n') }, `${sum.warnings.length} avertissement(s)`) : null,
        S.dirty ? h('span', { class: 'badge dirty' }, `${sum.changed.length} modification(s) non générée(s)`) : null),
      h('span', { class: 'spacer' }),
      h('button', { class: 'secondary', disabled: !S.dirty, onclick: () => post({ type: 'revert' }), title: 'Revenir à la configuration enregistrée' }, 'Annuler'),
      h('button', { onclick: () => post({ type: 'generate' }), title: 'Enregistrer la configuration (.mhc) et générer le code' }, 'Générer le code'));
    const pagesById = Object.fromEntries(S.pages.map(p => [p.id, p]));
    const enabled = new Set(sum.modules.map(m => m.name));
    const nav = h('nav', null, NAV.map(n => n.sect ? h('div', { class: 'sect' }, n.sect) :
      h('a', { class: S.page === n.id ? 'active' : '', onclick: () => { selectPage(n.id); } },
        h('span', { class: 'ico' }, n.ico), n.title || (pagesById[n.id] && pagesById[n.id].title) || n.id,
        MOD_OF[n.id] && enabled.has(MOD_OF[n.id]) ? h('span', { class: 'dot', title: 'activé' }) : null)));
    const m = h('main');
    try { m.append(...[page()].flat(Infinity).filter(x => x !== null && x !== undefined && x !== false)); } catch (e) { m.append(h('pre', { class: 'err' }, String(e && e.stack || e))); }
    app.replaceChildren(header, nav, m);
    m.scrollTop = scroll;
    if (focusKey) { const el = app.querySelector(`[data-key="${CSS.escape(focusKey)}"]`); if (el) el.focus(); }
  }
  function selectPage(id) { searchText = ''; post({ type: 'page', page: id }); const m = document.querySelector('main'); if (m) m.scrollTop = 0; }

  function page() {
    switch (S.page) {
      case 'home': return homePage();
      case 'clock': return clockPage();
      case 'pins': return pinsPage();
      case 'int': return intPage();
      case 'xc32': return compilerPage();
      default: return genericPage();
    }
  }

  /* ------------------------------------------------------------ vue d'ensemble */
  function homePage() {
    const sum = S.summary; const c = sum.clock;
    const pageOf = { 'Timers': 'tmr', 'Output Compare': 'oc', 'Input Capture': 'ic', 'ADC': 'adc', 'USART': 'usart', 'SPI': 'spi', 'I2C': 'i2c', 'BSP': 'bsp' };
    return [
      h('h1', null, 'Vue d’ensemble'),
      h('p', { class: 'lead' }, 'Configurez les périphériques du PIC32MX795F512L, puis cliquez sur « Générer le code ». Le code généré est identique à celui de MPLAB Harmony (MHC) : vos TP restent compatibles avec MPLAB X. Votre code dans app.c, main.c et dans les fonctions d’interruption est conservé.'),
      h('div', { class: 'grid' },
        h('div', { class: 'card' }, h('h3', null, 'Horloge'),
          h('div', { class: 'kv' },
            h('span', { class: 'k' }, 'Source'), h('span', null, c.source),
            h('span', { class: 'k' }, 'SYSCLK'), h('span', { class: 'big' }, fmtHz(c.sysclk)),
            h('span', { class: 'k' }, 'PBCLK'), h('span', null, fmtHz(c.pbclk)),
            h('span', { class: 'k' }, 'USB'), h('span', null, c.usbHz ? fmtHz(c.usbHz) : 'désactivé')),
          h('p', null, h('button', { class: 'secondary small', onclick: () => selectPage('clock') }, 'Modifier l’horloge'))),
        h('div', { class: 'card' }, h('h3', null, 'Modules actifs'),
          sum.modules.length ? h('div', { class: 'kv' }, sum.modules.map(md => [h('a', { style: 'cursor:pointer;color:var(--vscode-textLink-foreground)', onclick: () => selectPage(pageOf[md.name] || 'all') }, md.name), h('span', { class: 'muted' }, md.detail)])) : h('div', { class: 'muted' }, 'Aucun driver activé.')),
        h('div', { class: 'card' }, h('h3', null, 'Vérifications'),
          sum.warnings.length ? h('ul', { class: 'msgs' }, sum.warnings.map(w => h('li', { class: 'warn' }, w))) : h('div', { class: 'okc' }, '✓ Aucun problème détecté.')),
        h('div', { class: 'card' }, h('h3', null, 'Raccourcis'),
          h('div', { class: 'kv' },
            h('span', { class: 'kbd' }, 'F7'), h('span', null, 'Compiler'),
            h('span', { class: 'kbd' }, 'F6'), h('span', null, 'Compiler et programmer la carte'),
            h('span', { class: 'kbd' }, 'Maj+F7'), h('span', null, 'Tout recompiler')))),
      h('h2', null, 'Modifications en attente'),
      sum.changed.length ? h('table', { class: 'changes' }, h('thead', null, h('tr', null, h('th', null, 'Réglage'), h('th', null, 'Avant'), h('th', null, 'Après'))),
        h('tbody', null, sum.changed.slice(0, 300).map(ch => h('tr', null, h('td', { class: 'mono' }, ch.name), h('td', null, pretty(ch.from)), h('td', null, pretty(ch.to))))))
        : h('div', { class: 'muted' }, 'Aucune : la configuration correspond au code généré.'),
    ];
  }

  /* ------------------------------------------------------------ horloge */
  function clockPage() {
    const d = S.data, c = d.clock, sy = d.syms;
    const sel = (name, label) => h('div', null, h('div', { class: 't' }, label), control({ name, value: sy[name].value, options: sy[name].options, type: 'string' }));
    const usesPll = /PLL$/.test(sy.FNOSC.value);
    const pllBad = usesPll && (c.pllInHz < 4e6 || c.pllInHz > 5e6);
    return [
      h('h1', null, 'Horloge'),
      h('p', { class: 'lead' }, 'Chaîne d’horloge du PIC32MX. Les fréquences sont recalculées en direct ; les valeurs SYS_CLK_* de system_config.h sont mises à jour automatiquement.'),
      h('div', { class: 'clock' },
        h('div', { class: 'chain' },
          h('div', { class: 'blk' }, h('div', { class: 't' }, 'Quartz primaire (Hz)'),
            h('input', { type: 'number', value: d.xtal, 'data-key': 'xtal', onchange: (e) => post({ type: 'set', name: 'SYS_CLK_CONFIG_PRIMARY_XTAL', value: String(Math.round(Number(e.target.value))) }) }),
            sel('POSCMOD', 'Mode (POSCMOD)')),
          h('div', { class: 'arrow' }, '→'),
          h('div', { class: 'blk' + (pllBad ? ' bad' : '') }, sel('FPLLIDIV', 'Diviseur entrée PLL'), h('div', { class: 'f' }, fmtHz(c.pllInHz)), h('div', { class: 'muted', style: 'font-size:11px' }, '4 à 5 MHz')),
          h('div', { class: 'arrow' }, '→'),
          h('div', { class: 'blk' }, sel('FPLLMUL', 'Multiplicateur PLL')),
          h('div', { class: 'arrow' }, '→'),
          h('div', { class: 'blk' }, sel('FPLLODIV', 'Diviseur sortie PLL')),
          h('div', { class: 'arrow' }, '→'),
          h('div', { class: 'blk' }, sel('FNOSC', 'Source (FNOSC)')),
          h('div', { class: 'arrow' }, '→'),
          h('div', { class: 'blk out' + (c.sysclk > 80e6 ? ' bad' : '') }, h('div', { class: 't' }, 'SYSCLK (CPU)'), h('div', { class: 'f big' }, fmtHz(c.sysclk)), h('div', { class: 'muted', style: 'font-size:11px' }, 'max 80 MHz'))),
        h('div', { class: 'chain' },
          h('div', { class: 'blk out' }, h('div', { class: 't' }, 'SYSCLK'), h('div', { class: 'f' }, fmtHz(c.sysclk))),
          h('div', { class: 'arrow' }, '→'),
          h('div', { class: 'blk' }, sel('FPBDIV', 'Diviseur bus périph.')),
          h('div', { class: 'arrow' }, '→'),
          h('div', { class: 'blk out' }, h('div', { class: 't' }, 'PBCLK (périphériques)'), h('div', { class: 'f big' }, fmtHz(c.pbclk)))),
        h('div', { class: 'chain' },
          h('div', { class: 'blk' }, h('div', { class: 't' }, 'Quartz'), h('div', { class: 'f' }, fmtHz(Number(d.xtal)))),
          h('div', { class: 'arrow' }, '→'),
          h('div', { class: 'blk' }, sel('UPLLIDIV', 'Diviseur PLL USB')),
          h('div', { class: 'arrow' }, '→'),
          h('div', { class: 'blk' }, sel('UPLLEN', 'PLL USB (UPLLEN)')),
          h('div', { class: 'arrow' }, '→'),
          h('div', { class: 'blk out' }, h('div', { class: 't' }, 'Horloge USB'), h('div', { class: 'f' }, c.usbHz ? fmtHz(c.usbHz) : 'désactivée'), h('div', { class: 'muted', style: 'font-size:11px' }, '48 MHz requis')))),
      c.errors.length || c.warnings.length ? h('div', { class: 'card', style: 'margin-top:16px' }, h('ul', { class: 'msgs' }, c.errors.map(e => h('li', { class: 'err' }, e)), c.warnings.map(w => h('li', { class: 'warn' }, w)))) : null,
      h('h2', null, 'Autres réglages d’oscillateur et de chien de garde'),
      h('div', { class: 'card' },
        [['FSOSCEN', 'Oscillateur secondaire (SOSC)'], ['IESO', 'Démarrage à deux vitesses'], ['FCKSM', 'Commutation / surveillance d’horloge'], ['OSCIOFNC', 'Sortie CLKO'], ['FWDTEN', 'Chien de garde (WDT)'], ['WDTPS', 'Postscaler du WDT'], ['DEBUG', 'Débogueur'], ['ICESEL', 'Broches de programmation']]
          .map(([n, l]) => h('div', { class: 'row' }, h('div', { class: 'lbl' }, h('span', null, l), h('span', { class: 'name' }, n)), h('div', { class: 'ctl' }, control({ name: n, value: sy[n].value, options: sy[n].options, type: 'string' }))))),
    ];
  }

  /* ------------------------------------------------------------ broches */
  function pinColor(p) {
    if (!p.port) return 'var(--pin-pwr)';
    if (p.active && p.active.length) return 'var(--pin-per)';
    const st = p.state;
    if (st.mode === 'ANALOG') return 'var(--pin-an)';
    if (st.dir === 'Out') return 'var(--pin-out)';
    if (st.name) return 'var(--pin-in)';
    return 'var(--pin-free)';
  }
  function chipSvg(pins) {
    const W = 560, B0 = 95, B1 = W - 95, n = 25, pitch = (B1 - B0) / n, L = 16, T = 8.5;
    const svg = s('svg', { class: 'chip', viewBox: `0 0 ${W} ${W}`, width: '100%' });
    svg.append(s('rect', { x: B0, y: B0, width: B1 - B0, height: B1 - B0, rx: 6, fill: 'var(--card)', stroke: 'var(--border)' }));
    svg.append(s('circle', { cx: B0 + 14, cy: B0 + 14, r: 5, fill: 'var(--muted)' }));
    svg.append(s('text', { x: W / 2, y: W / 2 - 8, 'text-anchor': 'middle', 'font-size': 16, 'font-weight': 600 }, 'PIC32MX795F512L'));
    svg.append(s('text', { x: W / 2, y: W / 2 + 14, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--muted)' }, 'TQFP-100 · starter kit ETML-ES'));
    for (const p of pins) {
      const i = p.num - 1, side = Math.floor(i / n), k = i % n;
      let x, y, w, hh, tx, ty, rot = 0, anchor;
      if (side === 0) { x = B0 - L; y = B0 + k * pitch + (pitch - T) / 2; w = L; hh = T; tx = B0 - L - 3; ty = y + T - 1; anchor = 'end'; }
      else if (side === 1) { x = B0 + k * pitch + (pitch - T) / 2; y = B1; w = T; hh = L; tx = x + T - 1; ty = B1 + L + 3; rot = 90; anchor = 'start'; }
      else if (side === 2) { x = B1; y = B1 - (k + 1) * pitch + (pitch - T) / 2; w = L; hh = T; tx = B1 + L + 3; ty = y + T - 1; anchor = 'start'; }
      else { x = B1 - (k + 1) * pitch + (pitch - T) / 2; y = B0 - L; w = T; hh = L; tx = x + T - 1; ty = B0 - L - 3; rot = -90; anchor = 'start'; }
      const label = (p.state && p.state.name) ? p.state.name : p.name;
      const g = s('g', { class: 'pin' + (p.num === selPin ? ' sel' : ''), onclick: () => { selPin = p.num; vscode.setState({ selPin }); render(); } });
      g.append(s('title', null, `${p.num} · ${p.name}${p.state && p.state.name ? ' · ' + p.state.name : ''}\n${p.functions.join(', ')}${p.active.length ? '\nActif : ' + p.active.map(a => a.desc).join(', ') : ''}`));
      g.append(s('rect', { x, y, width: w, height: hh, fill: pinColor(p), rx: 1.5 }));
      const t = s('text', { x: tx, y: ty, 'font-size': 7.5, 'text-anchor': anchor, transform: rot ? `rotate(${rot} ${tx} ${ty})` : '' }, label.length > 12 ? label.slice(0, 11) + '…' : label);
      if (rot === -90) { t.setAttribute('text-anchor', 'start'); }
      g.append(t);
      if (k % 5 === 4 || k === 0) {
        const nx = side === 0 ? B0 + 6 : side === 2 ? B1 - 6 : x + T / 2, ny = side === 1 ? B1 - 6 : side === 3 ? B0 + 12 : y + T - 1;
        g.append(s('text', { x: nx, y: ny, 'font-size': 7, fill: 'var(--muted)', 'text-anchor': side === 0 ? 'start' : side === 2 ? 'end' : 'middle' }, String(p.num)));
      }
      svg.append(g);
    }
    return svg;
  }
  function seg(value, choices, onPick, disabled) {
    return h('span', { class: 'seg' }, choices.map(([v, l]) => h('button', { class: value === v ? 'on' : '', disabled, onclick: () => onPick(v) }, l)));
  }
  function setPin(p, patch) { post({ type: 'setPin', num: p.num, state: Object.assign({}, p.state, patch) }); }
  function pinEditor(p) {
    if (!p) return h('div', { class: 'muted' }, 'Cliquez sur une broche.');
    const st = p.state;
    const fns = h('div', null, p.functions.length ? p.functions.map(f => h('span', { class: 'fn' + (p.active.some(a => a.f === f) ? ' on' : ''), title: (p.active.find(a => a.f === f) || {}).desc || '' }, f)) : h('span', { class: 'muted' }, '—'));
    if (!st) return h('div', { class: 'card' }, h('h3', null, `Broche ${p.num} – ${p.name}`), h('div', { class: 'muted' }, 'Broche d’alimentation ou spéciale (non configurable).'), fns);
    return h('div', { class: 'card pinedit' },
      h('h3', null, `Broche ${p.num}`, h('span', { class: 'sub' }, `${p.name} · port ${p.port}, bit ${p.bit}${p.fiveV ? ' · tolérante 5 V' : ''}`)),
      h('div', { class: 'row' }, h('div', { class: 'lbl' }, 'Nom'), h('div', null, h('input', { type: 'text', value: st.name, placeholder: 'ex. LED0', 'data-key': 'pn' + p.num, onchange: (e) => setPin(p, { name: e.target.value.trim() }) }))),
      h('div', { class: 'row' }, h('div', { class: 'lbl' }, 'Direction'), h('div', null, seg(st.dir, [['In', 'Entrée'], ['Out', 'Sortie']], v => setPin(p, { dir: v })))),
      h('div', { class: 'row' }, h('div', { class: 'lbl' }, 'État initial'), h('div', null, seg(st.lat, [['Low', '0 (bas)'], ['High', '1 (haut)']], v => setPin(p, { lat: v }), st.dir !== 'Out'))),
      h('div', { class: 'row' }, h('div', { class: 'lbl' }, 'Mode'), h('div', null, seg(st.mode, [['DIGITAL', 'Numérique'], ['ANALOG', p.an !== undefined ? `Analogique (AN${p.an})` : 'Analogique']], v => setPin(p, { mode: v }), p.an === undefined))),
      h('div', { class: 'row' }, h('div', { class: 'lbl' }, 'Pull-up'), h('div', null, h('label', { class: 'switch', title: p.cn === undefined ? 'Pas de pull-up sur cette broche (pas de CN)' : `CN${p.cn}` }, h('input', { type: 'checkbox', checked: st.pu, disabled: p.cn === undefined, onchange: (e) => setPin(p, { pu: e.target.checked }) }), h('span')))),
      h('div', { class: 'row' }, h('div', { class: 'lbl' }, 'Drain ouvert'), h('div', null, h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: st.od, onchange: (e) => setPin(p, { od: e.target.checked }) }), h('span')))),
      h('div', { class: 'row' }, h('div', { class: 'lbl' }, 'Interruption CN'), h('div', null, h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: st.cn, disabled: p.cn === undefined, onchange: (e) => setPin(p, { cn: e.target.checked }) }), h('span')))),
      h('div', { class: 'row' }, h('div', { class: 'lbl' }, 'Fonctions'), fns));
  }
  function pinsPage() {
    const d = S.data; const pins = d.pins;
    const sel = pins.find(p => p.num === selPin);
    const f = pinFilter.toLowerCase();
    const rows = pins.filter(p => p.port).filter(p => !pinUsedOnly || (p.state.name || p.state.dir === 'Out' || p.active.length || p.state.pu))
      .filter(p => !f || [p.name, p.state.name, String(p.num), ...p.functions].join(' ').toLowerCase().includes(f));
    const ck = (p, k) => h('input', { type: 'checkbox', checked: p.state[k], disabled: (k === 'pu' || k === 'cn') && p.cn === undefined, onclick: (e) => e.stopPropagation(), onchange: (e) => setPin(p, { [k]: e.target.checked }) });
    return [
      h('h1', null, 'Broches'),
      h('p', { class: 'lead' }, 'Configuration initiale des ports (TRIS, LAT, ODC, AD1PCFG, CNPUE). Les noms correspondent à ceux du BSP de l’école. Les broches utilisées par un périphérique activé sont en orange.'),
      bspBanner(d.bsp),
      d.warnings.length ? h('div', { class: 'card', style: 'margin-bottom:12px' }, h('ul', { class: 'msgs' }, d.warnings.map(w => h('li', { class: 'warn' }, w)))) : null,
      h('div', { class: 'pins-layout' },
        h('div', null, chipSvg(pins),
          h('div', { class: 'legend' }, [['--pin-out', 'Sortie'], ['--pin-in', 'Entrée nommée'], ['--pin-an', 'Analogique'], ['--pin-per', 'Périphérique actif'], ['--pin-free', 'Libre'], ['--pin-pwr', 'Alimentation / spéciale']].map(([c, l]) => h('span', null, h('i', { style: `background:var(${c})` }), l)))),
        h('div', null, pinEditor(sel))),
      h('h2', null, 'Toutes les broches d’E/S'),
      h('div', { class: 'toolbar' },
        h('input', { type: 'text', placeholder: 'Filtrer (nom, port, fonction…)', value: pinFilter, 'data-key': 'pinfilter', oninput: (e) => { pinFilter = e.target.value; render(); } }),
        h('label', null, h('input', { type: 'checkbox', checked: pinUsedOnly, onchange: (e) => { pinUsedOnly = e.target.checked; render(); } }), ' seulement les broches utilisées')),
      h('table', null,
        h('thead', null, h('tr', null, ['#', 'Port', 'Nom', 'Direction', 'Init.', 'Mode', 'Pull-up', 'OD', 'CN', 'Fonctions'].map(t => h('th', null, t)))),
        h('tbody', null, rows.map(p => h('tr', { class: 'clickable' + (p.num === selPin ? ' selected' : ''), onclick: () => { selPin = p.num; vscode.setState({ selPin }); render(); } },
          h('td', null, p.num), h('td', { class: 'mono' }, p.name),
          h('td', null, h('input', { type: 'text', value: p.state.name, 'data-key': 'tn' + p.num, onclick: (e) => e.stopPropagation(), onchange: (e) => setPin(p, { name: e.target.value.trim() }) })),
          h('td', null, h('select', { onclick: (e) => e.stopPropagation(), onchange: (e) => setPin(p, { dir: e.target.value }) }, h('option', { value: 'In', selected: p.state.dir === 'In' }, 'Entrée'), h('option', { value: 'Out', selected: p.state.dir === 'Out' }, 'Sortie'))),
          h('td', null, h('select', { disabled: p.state.dir !== 'Out', onclick: (e) => e.stopPropagation(), onchange: (e) => setPin(p, { lat: e.target.value }) }, h('option', { value: 'Low', selected: p.state.lat === 'Low' }, '0'), h('option', { value: 'High', selected: p.state.lat === 'High' }, '1'))),
          h('td', null, p.an !== undefined ? h('select', { onclick: (e) => e.stopPropagation(), onchange: (e) => setPin(p, { mode: e.target.value }) }, h('option', { value: 'DIGITAL', selected: p.state.mode === 'DIGITAL' }, 'Num.'), h('option', { value: 'ANALOG', selected: p.state.mode === 'ANALOG' }, `AN${p.an}`)) : h('span', { class: 'muted' }, 'Num.')),
          h('td', null, ck(p, 'pu')), h('td', null, ck(p, 'od')), h('td', null, ck(p, 'cn')),
          h('td', null, p.functions.slice(0, 6).map(fn => h('span', { class: 'fn' + (p.active.some(a => a.f === fn) ? ' on' : '') }, fn)), p.functions.length > 6 ? h('span', { class: 'muted' }, ' …') : null))))),
    ];
  }


  /* ------------------------------------------------------------ import du BSP (bouton « Import » de MHC) */
  function bspBanner(bsp, always) {
    if (!bsp || !bsp.configs || !bsp.configs.length) return always ? h('div', { class: 'muted' }, 'Aucune configuration de BSP trouvée (bsp/pic32mx_skes/*/*.mhc).') : null;
    return bsp.configs.map(c => {
      const st = c.status;
      const todo = !st.imported;
      if (!todo && !always && st.diffs === 0) return null;
      return h('div', { class: 'card bspimp' + (todo ? ' todo' : '') },
        h('div', { class: 'bsptxt' },
          h('b', null, c.label),
          h('div', { class: todo ? 'warn' : 'muted' }, todo
            ? `Broches du BSP non importées : ${st.missingNames} nom(s) sur ${st.bspNames} manquant(s) (LED, boutons, LCD…).`
            : st.diffs ? `Broches importées ; ${st.diffs} réglage(s) de broche diffèrent du BSP (modifiés dans ce projet).` : '✓ Broches identiques au BSP.')),
        h('span', { class: 'spacer' }),
        h('button', { class: todo ? '' : 'secondary', onclick: () => post({ type: 'bspImport', file: c.file, mode: 'pins' }), title: 'Remplace la configuration des broches (noms, direction, état initial, pull-up…) par celle du BSP' }, 'Importer les broches'),
        h('button', { class: 'secondary', onclick: () => post({ type: 'bspImport', file: c.file, mode: 'all' }), title: 'Comme le bouton « Import » de MHC : toute la configuration par défaut de la carte (horloge, bits de config, drivers, broches)' }, 'Importer toute la configuration'));
    });
  }

  /* ------------------------------------------------------------ compilateur XC32 */
  const WARN_CHIPS = ['-Wextra', '-Wshadow', '-Wconversion', '-Wno-unused-parameter', '-std=gnu99'];
  function compilerPage() {
    const d = S.data, v = d.values;
    const setC = (id, value) => post({ type: 'setCompiler', id, value });
    const ctl = (o) => {
      const key = 'xc:' + o.id, val = v[o.id] ?? '';
      if (o.type === 'bool') return h('label', { class: 'switch', title: o.flag }, h('input', { type: 'checkbox', checked: val === 'true', 'data-key': key, onchange: (e) => setC(o.id, e.target.checked ? 'true' : 'false') }), h('span'));
      if (o.type === 'enum') return h('select', { 'data-key': key, onchange: (e) => setC(o.id, e.target.value) }, o.choices.map(c => h('option', { value: c.v, selected: c.v === val || (!val && c.v === 'default') }, c.l)));
      return h('input', { type: 'text', value: val, placeholder: o.placeholder || '', 'data-key': key, onchange: (e) => setC(o.id, e.target.value.trim()) });
    };
    const cats = [];
    for (const o of d.options) { let c = cats.find(x => x.name === o.cat); if (!c) cats.push(c = { name: o.cat, opts: [] }); c.opts.push(o); }
    const opt = v['C32/optimization-level'];
    const extra = (v['C32/appendMe'] || '').split(/\s+/).filter(Boolean);
    const chip = (w) => h('button', { class: 'chip' + (extra.includes(w) ? ' on' : ''), onclick: () => setC('C32/appendMe', (extra.includes(w) ? extra.filter(x => x !== w) : [...extra, w]).join(' ')) }, w);
    return [
      h('h1', null, 'Compilateur XC32'),
      h('p', { class: 'lead' }, 'Les mêmes options que dans MPLAB X (Project Properties → xc32-gcc / xc32-ld). Elles sont enregistrées immédiatement dans ', h('span', { class: 'mono' }, d.where),
        d.target === 'mplab' ? ' : MPLAB X utilise donc les mêmes réglages.' : '.', ' Les fichiers concernés sont recompilés automatiquement à la prochaine compilation.'),
      /-O[23s]/.test(opt || '') ? h('div', { class: 'card', style: 'margin-bottom:12px' }, h('ul', { class: 'msgs' }, h('li', { class: 'warn' }, `${opt} : selon la version de XC32 et la licence installée, ce niveau peut être réservé à la version PRO. Si c’est le cas, le compilateur l’indique par un avertissement et compile avec un niveau inférieur. Le débogage pas à pas est moins fidèle à partir de -O1.`))) : null,
      cats.map(c => [h('h2', null, c.name), h('div', { class: 'card' }, c.opts.map(o => h('div', { class: 'row' + ((v[o.id] ?? '') === (d.defaults[o.id] ?? '') ? ' default' : '') },
        h('div', { class: 'lbl' }, h('span', null, o.label, o.help ? h('span', { class: 'help', title: o.help }, ' ⓘ') : null), h('span', { class: 'name' }, `${o.section} · ${o.key}${o.flag ? '  (' + o.flag + ')' : ''}`)),
        h('div', { class: 'ctl' }, ctl(o)))),
        c.name === 'Avertissements' ? h('div', { class: 'row' }, h('div', { class: 'lbl' }, h('span', null, 'Avertissements GCC supplémentaires'), h('span', { class: 'name' }, 'ajoutés aux options supplémentaires de xc32-gcc')), h('div', { class: 'ctl chips' }, WARN_CHIPS.map(chip))) : null)]),
      h('h2', null, 'Lignes de commande'),
      h('div', { class: 'card' }, h('div', { class: 'muted' }, 'Compilation :'), h('pre', { class: 'cmd' }, d.preview.cc), h('div', { class: 'muted' }, 'Édition de liens :'), h('pre', { class: 'cmd' }, d.preview.ld)),
      h('p', null, h('button', { class: 'secondary', onclick: () => post({ type: 'resetCompiler' }) }, 'Valeurs par défaut')),
    ];
  }

  /* ------------------------------------------------------------ interruptions */
  function intPage() {
    const rows = S.data.rows;
    return [
      h('h1', null, 'Interruptions'),
      h('p', { class: 'lead' }, 'Priorités des interruptions des drivers activés. Les fonctions d’interruption sont générées dans system_config/…/system_interrupt.c : le code que vous y ajoutez est conservé lors des régénérations (fusion automatique). La priorité doit correspondre au niveau « iplNAUTO » de l’ISR, ce que le générateur fait pour vous.'),
      rows.length ? h('table', null, h('thead', null, h('tr', null, h('th', null, 'Source'), h('th', null, 'Priorité'), h('th', null, 'Sous-priorité'), h('th', null, 'Symbole'))),
        h('tbody', null, rows.map(r => h('tr', null, h('td', null, r.label), h('td', null, control(r.prio)), h('td', null, r.sub ? control(r.sub) : h('span', { class: 'muted' }, '—')), h('td', { class: 'mono muted', style: 'font-size:11px' }, r.prio.name)))))
        : h('div', { class: 'empty' }, 'Aucune interruption configurée par un driver.'),
    ];
  }

  /* ------------------------------------------------------------ pages génériques (menus hconfig) */
  function findIn(group, re) { return group.find(c => re.test(c.name)); }
  function timerCalc(group) {
    const pb = S.data.pbclk;
    const id = findIn(group, /^DRV_TMR_PERIPHERAL_ID_IDX/), ps = findIn(group, /^DRV_TMR_PRESCALE_IDX/), per = findIn(group, /^DRV_TMR_PERIOD_IDX/), mode = findIn(group, /^DRV_TMR_OPERATION_MODE_IDX/);
    if (!id || !ps || !per) return null;
    const inst = id.inst;
    const tmr = Number((/TMR_ID_(\d+)/.exec(id.value) || [])[1] || 0);
    const pre = Number((/(\d+)$/.exec(ps.value) || [])[1] || 1);
    const period = Number(per.value) || 0;
    const is32 = !!mode && /32_BIT/.test(mode.value) && (tmr === 2 || tmr === 4);
    const fTick = pb / pre, f = fTick / (period + 1);
    let unit = 'Hz';
    const inp = h('input', { type: 'number', placeholder: 'Fréquence', step: 'any', 'data-key': 'calc' + inst });
    const u = h('select', { onchange: (e) => { unit = e.target.value; } }, h('option', { value: 'Hz' }, 'Hz'), h('option', { value: 'ms' }, 'ms (période)'), h('option', { value: 'us' }, 'µs (période)'));
    const go = () => {
      const v = Number(inp.value); if (!(v > 0)) return;
      const hz = unit === 'Hz' ? v : unit === 'ms' ? 1000 / v : 1e6 / v;
      post({ type: 'timerCalc', inst, hz, pbclk: pb, is32, typeA: tmr === 1 });
    };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    return h('div', { class: 'calc' },
      h('span', null, 'Débordement / interruption : ', h('span', { class: 'res' }, `${fmtHz(f)} · ${fmtT(1 / f)}`), h('span', { class: 'muted' }, `  (tick ${fmtT(1 / fTick)}, max ${fmtT((is32 ? 4294967296 : 65536) / fTick)})`)),
      h('span', { style: 'flex:1' }),
      h('span', null, 'Calculer pour '), inp, u, h('button', { class: 'small', onclick: go }, 'Calculer'));
  }
  const OC_PIN = { 1: 'RD0 (broche 72)', 2: 'RD1 (broche 76)', 3: 'RD2 (broche 77)', 4: 'RD3 (broche 78)', 5: 'RD4 (broche 81)' };
  function ocCalc(group) {
    const id = findIn(group, /^DRV_OC_PERIPHERAL_ID_IDX/), tm = findIn(group, /^DRV_OC_16BIT_TIMERS_IDX|^DRV_OC_32BIT_TIMERS_IDX/), pw = findIn(group, /^DRV_OC_16BIT_PULSE_WIDTH_IDX|^DRV_OC_32BIT_PULSE_WIDTH_IDX/), mode = findIn(group, /^DRV_OC_COMPARE_MODES_IDX/);
    if (!id) return null;
    const ocn = Number((/OC_ID_(\d+)/.exec(id.value) || [])[1] || 0);
    const tn = tm ? (/TMR(\d)/.exec(tm.value) || [])[1] : undefined;
    const t = tn ? S.data.timers['TMR' + tn] : undefined;
    const bits = [h('span', null, `Sortie : OC${ocn} → ${OC_PIN[ocn] || '?'}`)];
    if (tm && !t) bits.push(h('span', { class: 'warn' }, ` ⚠ Le Timer ${tn} n’est configuré dans aucun driver Timer : activez-le dans la page Timers.`));
    if (t && pw && mode && /PWM/.test(mode.value)) {
      const f = S.data.pbclk / t.prescale / (t.period + 1);
      const duty = Math.min(100, 100 * Number(pw.value) / (t.period + 1));
      const inp = h('input', { type: 'number', min: 0, max: 100, step: 'any', placeholder: '%', 'data-key': 'duty' + id.inst });
      const go = () => { const v = Number(inp.value); if (isNaN(v)) return; post({ type: 'set', name: pw.name, value: String(Math.round(Math.max(0, Math.min(100, v)) / 100 * (t.period + 1))) }); };
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
      bits.push(h('span', { class: 'res' }, `  ·  PWM ${fmtHz(f)}, rapport cyclique ${duty.toFixed(1)} %`), h('span', { style: 'flex:1' }), h('span', null, 'Rapport cyclique '), inp, h('button', { class: 'small', onclick: go }, 'Appliquer'));
    }
    return h('div', { class: 'calc' }, bits);
  }
  function renderNodes(nodes, depth) {
    const out = []; let i = 0;
    while (i < nodes.length) {
      const n = nodes[i];
      if (n.k === 'menu') { out.push(h('details', { class: 'menu', open: depth < 1 || S.page === 'all' && !!searchText }, h('summary', null, n.title), h('div', { class: 'body' }, renderNodes(n.children, depth + 1)))); i++; continue; }
      if (n.k === 'comment') { out.push(h('div', { class: 'comment' }, n.text)); i++; continue; }
      if (n.inst === undefined) { out.push(row(n)); i++; continue; }
      const group = []; const inst = n.inst; const start = i;
      while (i < nodes.length && (nodes[i].k === 'comment' || (nodes[i].k === 'config' && nodes[i].inst === inst))) { group.push(nodes[i]); i++; }
      const cfgs = group.filter(g => g.k === 'config');
      const pid = cfgs.find(c => /PERIPHERAL_ID|_SPI_ID_|MODULE_ID/.test(c.name));
      const card = h('div', { class: 'inst' }, h('div', { class: 'ihead' }, `Instance ${inst}`, pid ? h('span', { class: 'pill' }, pretty(pid.value)) : null),
        group.map(g => g.k === 'comment' ? h('div', { class: 'comment' }, g.text) : row(g)));
      if (S.page === 'tmr') { const c = timerCalc(cfgs); if (c) card.append(c); }
      if (S.page === 'oc') { const c = ocCalc(cfgs); if (c) card.append(c); }
      out.push(card);
      if (i === start) i++;
    }
    return out;
  }
  const INTRO = {
    tmr: 'Drivers Timer Harmony (DRV_TMRn_…). Utilisez le calculateur de chaque instance pour obtenir le prescaler et la période à partir d’une fréquence ou d’une période voulue.',
    oc: 'Drivers Output Compare (PWM). La base de temps est le Timer 2 ou 3 : configurez-le aussi dans la page Timers.',
    ic: 'Drivers Input Capture.',
    adc: 'Driver ADC de Harmony. Remarque : les TP utilisent souvent les fonctions du BSP (Mc32DriverAdc.c), qui n’ont pas besoin de ce driver.',
    usart: 'Drivers USART (UART). Le mode « byte model » statique est le plus simple (DRV_USARTn_ReadByte / WriteByte).',
    spi: 'Drivers SPI Harmony.', i2c: 'Drivers I2C Harmony.',
    sys: 'Services système Harmony (horloge, ports, interruptions, débogage…).',
    devcfg: 'Bits de configuration (#pragma config) écrits dans system_init.c.',
    bsp: 'Sélection du BSP. Le BSP de l’école est « PIC32MX Starter Kit ETML-ES » (bsp/pic32mx_skes).',
    all: 'Tous les réglages Harmony disponibles pour ce projet, comme dans l’arbre de MHC. Utilisez la recherche.',
  };
  function genericPage() {
    const pg = S.pages.find(p => p.id === S.page) || { title: S.page };
    const nodes = S.data.nodes || [];
    const search = h('input', { type: 'text', placeholder: 'Rechercher un réglage (nom ou libellé)…', value: searchText, 'data-key': 'search',
      onkeydown: (e) => { if (e.key === 'Enter') { searchText = e.target.value; post({ type: 'filter', text: searchText }); } } });
    return [
      h('h1', null, pg.title),
      h('p', { class: 'lead' }, INTRO[S.page] || ''),
      S.page === 'bsp' ? bspBanner(S.data.bsp, true) : null,
      S.page === 'all' || S.page === 'sys' ? h('div', { class: 'toolbar' }, search, h('button', { class: 'secondary small', onclick: () => { searchText = search.value; post({ type: 'filter', text: searchText }); } }, 'Rechercher')) : null,
      nodes.length ? renderNodes(nodes, 0) : h('div', { class: 'empty' }, 'Aucun réglage disponible.'),
    ];
  }

  window.addEventListener('message', (ev) => {
    const m = ev.data;
    if (m && m.type === 'state') { S = m; render(); }
  });
  render();
  post({ type: 'ready' });
})();
