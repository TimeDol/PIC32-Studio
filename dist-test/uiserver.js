var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// test/uiserver.ts
var http = __toESM(require("http"));
var fs4 = __toESM(require("fs"));
var path4 = __toESM(require("path"));

// src/project.ts
var fs2 = __toESM(require("fs"));
var path3 = __toESM(require("path"));

// src/util.ts
var fs = __toESM(require("fs"));
var path = __toESM(require("path"));
var posix = (p) => p.replace(/\\/g, "/");
function exists(p) {
  try {
    fs.accessSync(p);
    return true;
  } catch {
    return false;
  }
}
function readText(p) {
  try {
    return fs.readFileSync(p, "latin1");
  } catch {
    return void 0;
  }
}
function writeText(p, s) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, s, "latin1");
}
function listDirs(p) {
  try {
    return fs.readdirSync(p, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  } catch {
    return [];
  }
}
function walkFiles(dir, filter, rel = "", out = []) {
  let ents = [];
  try {
    ents = fs.readdirSync(path.join(dir, rel), { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of ents) {
    const r = rel ? rel + "/" + e.name : e.name;
    if (e.isDirectory()) {
      if (!e.name.startsWith(".")) walkFiles(dir, filter, r, out);
    } else if (filter(r)) out.push(r);
  }
  return out;
}
function timestamp() {
  const d = /* @__PURE__ */ new Date();
  const z = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}-${z(d.getMinutes())}-${z(d.getSeconds())}`;
}

// src/mplabx.ts
var path2 = __toESM(require("path"));
function prop(section2, key) {
  const m = new RegExp(`<property\\s+key="${key}"\\s+value="([^"]*)"`, "s").exec(section2);
  return m ? decodeXml(m[1]) : void 0;
}
function section(xml, tag) {
  const m = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(xml);
  return m ? m[1] : "";
}
var decodeXml = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&apos;/g, "'").replace(/&amp;/g, "&");
function readMplabProject(xDir) {
  const xml = readText(path2.join(xDir, "nbproject", "configurations.xml"));
  if (!xml) return void 0;
  const abs = (p) => posix(path2.resolve(xDir, p.replace(/\\/g, "/")));
  const items = [];
  const rootFolders = ["HeaderFiles", "LinkerScript", "SourceFiles", "ExternalFiles"];
  for (const f of rootFolders) {
    const start = xml.indexOf(`<logicalFolder name="${f}"`);
    if (start < 0) continue;
    const end = folderEnd(xml, start);
    const body = xml.slice(start, end);
    for (const im of body.matchAll(/<itemPath>([^<]+)<\/itemPath>/g)) items.push({ path: abs(decodeXml(im[1])), folder: f });
  }
  const c32 = section(xml, "C32");
  const ld = section(xml, "C32-LD");
  const inc = (prop(c32, "extra-include-directories") || "").split(";").filter(Boolean).map(abs);
  const defs = (prop(c32, "preprocessor-macros") || "").split(";").map((s) => s.trim()).filter(Boolean);
  const libs = Array.from(xml.matchAll(/<linkerLibFileItem>([^<]+)<\/linkerLibFileItem>/g), (m) => abs(decodeXml(m[1])));
  const dev = /<targetDevice>([^<]+)<\/targetDevice>/.exec(xml)?.[1] || "PIC32MX795F512L";
  const tv = /<languageToolchainVersion>([^<]+)<\/languageToolchainVersion>/.exec(xml)?.[1];
  const dfp = /<pack name="PIC32MX_DFP"[^>]*version="([^"]+)"/.exec(xml)?.[1];
  const prog = /<(PICkit3|PICkit4|ICD3|ICD4|PICkit5|ICD5|Snap|RealICE)[A-Za-z]*PlatformTool>/.exec(xml)?.[1];
  return {
    xDir: posix(xDir),
    name: path2.basename(xDir).replace(/\.X$/i, ""),
    device: dev,
    toolchainVersion: tv,
    dfpVersion: dfp,
    items,
    includeDirs: inc,
    defines: defs,
    optimization: prop(c32, "optimization-level") || "",
    linkerLibs: libs,
    heapSize: prop(ld, "heap-size") || "0",
    stackSize: prop(ld, "stack-size") || "",
    ldExtra: prop(ld, "oXC32ld-extra-opts") || "",
    ccExtra: prop(c32, "oXC32gcc-extra-opts") || "",
    programmer: prog ? { PICkit3: "PK3", PICkit4: "PK4", PICkit5: "PK5", ICD3: "ICD3", ICD4: "ICD4", ICD5: "ICD5", Snap: "SNAP", RealICE: "RICE" }[prog] : void 0
  };
}
function folderEnd(xml, start) {
  const re = /<logicalFolder\b|<\/logicalFolder>/g;
  re.lastIndex = start;
  let depth = 0;
  let m;
  while (m = re.exec(xml)) {
    if (m[0] === "</logicalFolder>") {
      if (--depth === 0) return m.index;
    } else depth++;
  }
  return xml.length;
}

// src/project.ts
var STUDIO_DIR = ".pic32studio";
var SRC_EXT = /\.(c|cpp|S|s)$/;
var Pic32Project = class {
  constructor(fwDir, harmonyRootSetting) {
    this.harmonyRootSetting = harmonyRootSetting;
    this.fwDir = posix(fwDir);
    const xDir = listDirs(fwDir).find((d) => /\.X$/i.test(d) && exists(path3.join(fwDir, d, "nbproject", "configurations.xml")));
    if (xDir) this.mplab = readMplabProject(path3.join(fwDir, xDir));
    this.loadSettings();
    this.name = this.settings.name || this.mplab?.name || path3.basename(path3.dirname(this.fwDir)) || "projet";
    if (this.mplab?.device) this.device = this.mplab.device;
    if (this.settings.device) this.device = this.settings.device;
    const confs = listDirs(path3.join(fwDir, "src", "system_config"));
    this.configuration = this.settings.configuration || (confs.includes("default") ? "default" : confs[0] || "default");
  }
  harmonyRootSetting;
  fwDir;
  name;
  configuration = "default";
  device = "PIC32MX795F512L";
  mplab;
  settings = {};
  /** Cherche un dossier firmware à partir d'un dossier ouvert dans VS Code. */
  static locate(start, depth = 3) {
    const isFw = (d2) => exists(path3.join(d2, STUDIO_DIR, "project.json")) || listDirs(d2).some((x) => /\.X$/i.test(x) && exists(path3.join(d2, x, "nbproject", "configurations.xml"))) || listDirs(path3.join(d2, "src", "system_config")).some((c) => exists(path3.join(d2, "src", "system_config", c, `${c}.mhc`)) || exists(path3.join(d2, "src", "system_config", c, "default.mhc")));
    const queue = [[start, 0]];
    while (queue.length) {
      const [d2, n] = queue.shift();
      if (isFw(d2)) return d2;
      if (n < depth) {
        for (const c of listDirs(d2)) if (!c.startsWith(".") && c !== "node_modules" && !/\.X$/i.test(c)) queue.push([path3.join(d2, c), n + 1]);
      }
    }
    let d = start;
    for (let i = 0; i < 6; i++) {
      const p = path3.dirname(d);
      if (p === d) break;
      d = p;
      if (isFw(d)) return d;
    }
    return void 0;
  }
  get studioDir() {
    return posix(path3.join(this.fwDir, STUDIO_DIR));
  }
  get srcDir() {
    return this.fwDir + "/src";
  }
  get configDir() {
    return `${this.fwDir}/src/system_config/${this.configuration}`;
  }
  get mhcPath() {
    const a = `${this.configDir}/${this.configuration}.mhc`;
    return exists(a) ? a : `${this.configDir}/default.mhc`;
  }
  get hconfigPath() {
    const f = fs2.readdirSync(this.fwDir).find((n) => /\.hconfig$/i.test(n));
    return f ? `${this.fwDir}/${f}` : void 0;
  }
  get buildDir() {
    return `${this.studioDir}/build`;
  }
  /** Racine Harmony : réglage, ou déduite des chemins d'include du projet MPLAB X. */
  get harmonyRoot() {
    if (this.harmonyRootSetting && exists(this.harmonyRootSetting)) return posix(this.harmonyRootSetting).replace(/\/$/, "");
    const fromInc = this.mplab?.includeDirs.find((d2) => /\/framework$/.test(d2) && !/system_config/.test(d2));
    if (fromInc && exists(path3.dirname(fromInc) + "/bsp")) return posix(path3.dirname(fromInc));
    let d = this.fwDir;
    for (let i = 0; i < 8; i++) {
      if (exists(d + "/framework") && exists(d + "/bsp") && exists(d + "/utilities/mhc")) return d;
      const p = posix(path3.dirname(d));
      if (p === d) break;
      d = p;
    }
    return posix(this.harmonyRootSetting || "C:/microchip/harmony/v2_06");
  }
  loadSettings() {
    const t = readText(path3.join(this.fwDir, STUDIO_DIR, "project.json"));
    if (t) {
      try {
        this.settings = JSON.parse(t);
      } catch {
      }
    }
  }
  saveSettings() {
    writeText(path3.join(this.fwDir, STUDIO_DIR, "project.json"), JSON.stringify(this.settings, null, 2));
  }
  readGenCache() {
    const t = readText(path3.join(this.studioDir, "generated.json"));
    if (!t) return void 0;
    try {
      return JSON.parse(t);
    } catch {
      return void 0;
    }
  }
  writeGenCache(c) {
    writeText(path3.join(this.studioDir, "generated.json"), JSON.stringify(c, null, 2));
  }
  abs(rel) {
    return posix(path3.resolve(this.fwDir, rel));
  }
  rel(abs) {
    return posix(path3.relative(this.fwDir, abs));
  }
  /** Fichiers .c/.S de l'utilisateur sous src/ (hors system_config). */
  userSourceCandidates() {
    return walkFiles(this.srcDir, (r) => SRC_EXT.test(r) && !r.startsWith("system_config/")).map((r) => posix(`${this.srcDir}/${r}`));
  }
  /** Liste complète des sources à compiler. */
  buildSources(gen) {
    const seen = /* @__PURE__ */ new Set();
    const out = [];
    const push = (p) => {
      const k = posix(p).toLowerCase();
      if (seen.has(k) || !exists(p)) return;
      seen.add(k);
      out.push(posix(p));
    };
    const excluded = new Set((this.settings.excluded || []).map((r) => this.abs(r).toLowerCase()));
    const keep = (p) => !excluded.has(posix(p).toLowerCase());
    for (const r of gen.generated) if (SRC_EXT.test(r)) {
      const p = this.abs(r);
      if (keep(p)) push(p);
    }
    for (const p of gen.harmonySources) if (keep(p)) push(p);
    const userList = [];
    if (this.mplab) {
      for (const it of this.mplab.items) {
        if (!SRC_EXT.test(it.path) || it.folder === "ExternalFiles") continue;
        if (it.path.toLowerCase().startsWith((this.srcDir + "/system_config/").toLowerCase())) continue;
        userList.push(it.path);
      }
    } else userList.push(...this.userSourceCandidates());
    for (const r of this.settings.extraSources || []) userList.push(this.abs(r));
    for (const p of userList) if (keep(p)) push(p);
    const ignored = new Set((this.settings.ignoredNew || []).map((r) => this.abs(r).toLowerCase()));
    const notInBuild = this.userSourceCandidates().filter((p) => !seen.has(p.toLowerCase()) && !excluded.has(p.toLowerCase()) && !ignored.has(p.toLowerCase()));
    return { sources: out, notInBuild };
  }
  includeDirs(gen) {
    const H = this.harmonyRoot;
    const base = this.mplab?.includeDirs.length ? this.mplab.includeDirs : [
      this.srcDir,
      this.configDir,
      `${this.srcDir}/default`,
      `${H}/framework`,
      `${this.configDir}/framework`,
      `${H}/bsp/pic32mx_skes`
    ];
    const all = [...base, ...gen.includeDirs, ...(this.settings.includeDirs || []).map((r) => this.abs(r))];
    const seen = /* @__PURE__ */ new Set();
    const out = [];
    for (const d of all) {
      const k = posix(d).toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        out.push(posix(d));
      }
    }
    return out;
  }
  libraries(gen) {
    const all = [...this.mplab?.linkerLibs || [], ...gen.libraries];
    const seen = /* @__PURE__ */ new Set();
    const out = [];
    for (const d of all) {
      const k = posix(d).toLowerCase();
      if (!seen.has(k) && exists(d)) {
        seen.add(k);
        out.push(posix(d));
      }
    }
    return out;
  }
  defines() {
    return [...this.mplab?.defines || [], ...this.settings.defines || []];
  }
  optimization() {
    return this.settings.optimization ?? this.mplab?.optimization ?? "";
  }
};

// src/codegenCore.ts
var fs3 = __toESM(require("fs"));

// src/mhc/mhcfile.ts
function parseMhc(text) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const f = { lines, index: /* @__PURE__ */ new Map(), values: /* @__PURE__ */ new Map(), quoted: /* @__PURE__ */ new Map() };
  lines.forEach((l, i) => {
    const m = /^CONFIG_([A-Za-z0-9_]+)=(.*)$/.exec(l);
    if (!m) return;
    let v = m[2];
    let q = false;
    if (v.startsWith('"') && v.endsWith('"') && v.length >= 2) {
      v = v.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, "\\");
      q = true;
    }
    f.index.set(m[1], i);
    f.values.set(m[1], v);
    f.quoted.set(m[1], q);
  });
  return f;
}
function writeMhc(f, changes, isBool, isNumeric) {
  const lines = [...f.lines];
  const appended = [];
  const fmt = (name, v) => {
    if (isBool(name) && (v === "y" || v === "n")) return `CONFIG_${name}=${v}`;
    const wasQuoted = f.quoted.get(name);
    if (wasQuoted === false || wasQuoted === void 0 && isNumeric(name) && /^(-?\d+|0x[0-9a-fA-F]+)$/.test(v)) return `CONFIG_${name}=${v}`;
    return `CONFIG_${name}="${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  };
  for (const [name, v] of changes) {
    const i = f.index.get(name);
    if (i !== void 0) lines[i] = fmt(name, v);
    else appended.push(fmt(name, v));
  }
  if (appended.length) {
    let end = lines.length;
    while (end > 0 && lines[end - 1] === "") end--;
    lines.splice(end, 0, "#", "# from PIC32 Studio", "#", ...appended);
  }
  return lines.join("\r\n");
}

// src/mhc/ftl.ts
var UNDEF = /* @__PURE__ */ Symbol("undef");
var ReturnSignal = class {
};
var BreakSignal = class {
};
var FtlError = class extends Error {
  constructor(msg, tplPath, line) {
    super(tplPath ? `${tplPath}${line ? ":" + line : ""}: ${msg}` : msg);
    this.tplPath = tplPath;
    this.line = line;
  }
  tplPath;
  line;
};
function lexExpr(src) {
  const toks = [];
  let i = 0;
  const ops = ["..<", "..!", "..*", "??", "==", "!=", "<=", ">=", "&&", "||", "..", "+", "-", "*", "/", "%", "!", "=", "<", ">", "(", ")", "[", "]", "{", "}", ",", ":", ".", "?", ";"];
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (c === "r" && (src[i + 1] === '"' || src[i + 1] === "'")) {
      const q = src[i + 1];
      let j = i + 2;
      let s = "";
      while (j < src.length && src[j] !== q) {
        s += src[j];
        j++;
      }
      toks.push({ k: "str", v: s, raw: true });
      i = j + 1;
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      let s = "";
      while (j < src.length && src[j] !== c) {
        if (src[j] === "\\" && j + 1 < src.length) {
          const e = src[j + 1];
          s += e === "n" ? "\n" : e === "t" ? "	" : e === "r" ? "\r" : e;
          j += 2;
          continue;
        }
        s += src[j];
        j++;
      }
      toks.push({ k: "str", v: s, interp: s.includes("${") });
      i = j + 1;
      continue;
    }
    if (/[0-9]/.test(c)) {
      let j = i;
      while (j < src.length && /[0-9]/.test(src[j])) j++;
      if (src[j] === "." && /[0-9]/.test(src[j + 1] || "")) {
        j++;
        while (j < src.length && /[0-9]/.test(src[j])) j++;
      }
      toks.push({ k: "num", v: src.slice(i, j) });
      i = j;
      continue;
    }
    if (/[A-Za-z_$@]/.test(c)) {
      let j = i;
      while (j < src.length && /[A-Za-z0-9_$@]/.test(src[j])) j++;
      toks.push({ k: "id", v: src.slice(i, j) });
      i = j;
      continue;
    }
    if (c === "." && /[A-Za-z_]/.test(src[i + 1] || "") && (toks.length === 0 || toks[toks.length - 1].k === "op" && ![")", "]"].includes(toks[toks.length - 1].v))) {
      let j = i + 1;
      while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j++;
      toks.push({ k: "special", v: src.slice(i + 1, j) });
      i = j;
      continue;
    }
    let m = "";
    for (const o of ops) if (src.startsWith(o, i)) {
      m = o;
      break;
    }
    if (!m) throw new FtlError(`Caract\xE8re inattendu '${c}' dans l'expression: ${src}`);
    toks.push({ k: "op", v: m });
    i += m.length;
  }
  toks.push({ k: "eof", v: "" });
  return toks;
}
var ExprParser = class {
  constructor(toks) {
    this.toks = toks;
  }
  toks;
  p = 0;
  peek(o = 0) {
    return this.toks[this.p + o];
  }
  next() {
    return this.toks[this.p++];
  }
  isOp(v, o = 0) {
    const t = this.peek(o);
    return t.k === "op" && t.v === v;
  }
  isId(v) {
    const t = this.peek();
    return t.k === "id" && t.v === v;
  }
  expect(v) {
    const t = this.next();
    if (t.k !== "op" || t.v !== v) throw new FtlError(`'${v}' attendu, trouv\xE9 '${t.v}'`);
  }
  atEnd() {
    return this.peek().k === "eof";
  }
  parse() {
    return this.or();
  }
  or() {
    let a = this.and();
    while (this.isOp("||")) {
      this.next();
      a = { t: "bin", op: "||", a, b: this.and() };
    }
    return a;
  }
  and() {
    let a = this.eq();
    while (this.isOp("&&")) {
      this.next();
      a = { t: "bin", op: "&&", a, b: this.eq() };
    }
    return a;
  }
  eq() {
    let a = this.rel();
    while (this.isOp("==") || this.isOp("!=") || this.isOp("=")) {
      const op = this.next().v;
      a = { t: "bin", op: op === "=" ? "==" : op, a, b: this.rel() };
    }
    return a;
  }
  rel() {
    let a = this.range();
    for (; ; ) {
      const t = this.peek();
      let op;
      if (t.k === "op" && ["<", ">", "<=", ">="].includes(t.v)) op = t.v;
      else if (t.k === "id" && ["lt", "lte", "gt", "gte"].includes(t.v)) op = { lt: "<", lte: "<=", gt: ">", gte: ">=" }[t.v];
      if (!op) break;
      this.next();
      a = { t: "bin", op, a, b: this.range() };
    }
    return a;
  }
  range() {
    const a = this.add();
    if (this.isOp("..") || this.isOp("..<") || this.isOp("..!") || this.isOp("..*")) {
      const op = this.next().v;
      const t = this.peek();
      const endless = t.k === "eof" || t.k === "op" && [")", "]", ",", "}"].includes(t.v);
      if (endless) return { t: "range", a, excl: false };
      return { t: "range", a, b: this.add(), excl: op !== ".." };
    }
    return a;
  }
  add() {
    let a = this.mul();
    while (this.isOp("+") || this.isOp("-")) {
      const op = this.next().v;
      a = { t: "bin", op, a, b: this.mul() };
    }
    return a;
  }
  mul() {
    let a = this.unary();
    while (this.isOp("*") || this.isOp("/") || this.isOp("%")) {
      const op = this.next().v;
      a = { t: "bin", op, a, b: this.unary() };
    }
    return a;
  }
  unary() {
    if (this.isOp("!")) {
      this.next();
      return { t: "un", op: "!", e: this.unary() };
    }
    if (this.isOp("-")) {
      this.next();
      return { t: "un", op: "-", e: this.unary() };
    }
    if (this.isOp("+")) {
      this.next();
      return this.unary();
    }
    return this.postfix();
  }
  postfix() {
    let e = this.primary();
    for (; ; ) {
      if (this.isOp(".")) {
        this.next();
        const t = this.next();
        e = { t: "dot", e, name: t.v };
        continue;
      }
      if (this.isOp("[")) {
        this.next();
        const i = this.parse();
        this.expect("]");
        e = { t: "idx", e, i };
        continue;
      }
      if (this.isOp("(")) {
        this.next();
        const args = [];
        if (!this.isOp(")")) {
          do {
            args.push(this.parse());
          } while (this.isOp(",") && this.next());
        }
        this.expect(")");
        e = { t: "call", e, args };
        continue;
      }
      if (this.isOp("??")) {
        this.next();
        e = { t: "exists", e };
        continue;
      }
      if (this.isOp("?")) {
        this.next();
        const name = this.next().v;
        let args;
        if (this.isOp("(")) {
          this.next();
          args = [];
          if (!this.isOp(")")) {
            do {
              args.push(this.parse());
            } while (this.isOp(",") && this.next());
          }
          this.expect(")");
        }
        e = { t: "bi", e, name, args };
        continue;
      }
      if (this.isOp("!") && !this.isOp("=", 1)) {
        this.next();
        const t = this.peek();
        const startsPrimary = t.k === "str" || t.k === "num" || t.k === "id" && !["lt", "lte", "gt", "gte"].includes(t.v) || t.k === "special" || t.k === "op" && ["(", "["].includes(t.v);
        e = { t: "dflt", e, d: startsPrimary ? this.primary() : void 0 };
        continue;
      }
      break;
    }
    return e;
  }
  primary() {
    const t = this.next();
    if (t.k === "str") return t.interp ? { t: "istr", src: t.v } : { t: "lit", v: t.v };
    if (t.k === "num") return { t: "lit", v: Number(t.v) };
    if (t.k === "special") return { t: "special", name: t.v };
    if (t.k === "id") {
      if (t.v === "true") return { t: "lit", v: true };
      if (t.v === "false") return { t: "lit", v: false };
      return { t: "id", name: t.v };
    }
    if (t.k === "op" && t.v === "(") {
      const e = this.parse();
      this.expect(")");
      return e;
    }
    if (t.k === "op" && t.v === "[") {
      const items = [];
      if (!this.isOp("]")) {
        do {
          items.push(this.parse());
        } while (this.isOp(",") && this.next());
      }
      this.expect("]");
      return { t: "seq", items };
    }
    if (t.k === "op" && t.v === "{") {
      const items = [];
      if (!this.isOp("}")) {
        do {
          const k = this.parse();
          this.expect(":");
          items.push([k, this.parse()]);
        } while (this.isOp(",") && this.next());
      }
      this.expect("}");
      return { t: "hash", items };
    }
    throw new FtlError(`Expression invalide pr\xE8s de '${t.v}'`);
  }
};
function parseExpr(src) {
  const p = new ExprParser(lexExpr(src));
  const e = p.parse();
  if (!p.atEnd()) throw new FtlError(`Fin d'expression inattendue: '${p.peek().v}' dans ${src}`);
  return e;
}
function scanTagEnd(src, i) {
  let depth = 0;
  let q = null;
  for (; i < src.length; i++) {
    const c = src[i];
    if (q) {
      if (c === "\\") {
        i++;
        continue;
      }
      if (c === q) q = null;
      continue;
    }
    if (c === '"' || c === "'") {
      q = c;
      continue;
    }
    if (c === "(" || c === "[" || c === "{") depth++;
    else if (c === ")" || c === "]" || c === "}") depth--;
    else if (c === ">" && depth <= 0) return i + 1;
  }
  throw new FtlError("Balise non termin\xE9e");
}
function scanInterpEnd(src, i) {
  let depth = 1;
  let q = null;
  for (; i < src.length; i++) {
    const c = src[i];
    if (q) {
      if (c === "\\") {
        i++;
        continue;
      }
      if (c === q) q = null;
      continue;
    }
    if (c === '"' || c === "'") {
      q = c;
      continue;
    }
    if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) return i + 1;
    }
  }
  throw new FtlError("Interpolation non termin\xE9e");
}
function scanTags(src) {
  const tags = [];
  let i = 0;
  while (i < src.length) {
    const lt = src.indexOf("<", i);
    const dl = src.indexOf("${", i);
    let k = -1;
    if (lt < 0 && dl < 0) break;
    if (dl >= 0 && (lt < 0 || dl < lt)) k = dl;
    else k = lt;
    if (k === dl && dl >= 0 && (lt < 0 || dl < lt)) {
      const e = scanInterpEnd(src, dl + 2);
      tags.push({ kind: "interp", name: "", params: src.slice(dl + 2, e - 1), selfClose: false, start: dl, end: e });
      i = e;
      continue;
    }
    if (src.startsWith("<#--", k)) {
      const e = src.indexOf("-->", k + 4);
      const end = e < 0 ? src.length : e + 3;
      tags.push({ kind: "comment", name: "", params: "", selfClose: false, start: k, end });
      i = end;
      continue;
    }
    const m = /^<(\/?)([#@])([A-Za-z_][A-Za-z0-9_.]*)?/.exec(src.slice(k, k + 80));
    if (m && (m[3] || m[1] && m[2] === "@")) {
      const isEnd = m[1] === "/";
      const kindCh = m[2];
      const name = m[3] || "";
      const end = scanTagEnd(src, k + m[0].length);
      let inner = src.slice(k + m[0].length, end - 1);
      let selfClose = false;
      if (inner.trimEnd().endsWith("/")) {
        selfClose = true;
        inner = inner.trimEnd().slice(0, -1);
      }
      const kind = kindCh === "#" ? isEnd ? "end" : "dir" : isEnd ? "callend" : "call";
      tags.push({ kind, name, params: inner.trim(), selfClose, start: k, end });
      i = end;
      continue;
    }
    i = k + 1;
  }
  return tags;
}
function splitArgs(params) {
  const named = [];
  const pos = [];
  const toks = lexExpr(params);
  const p = new ExprParser(toks);
  const isNamedAt = (k) => toks[k].k === "id" && toks[k + 1] && toks[k + 1].k === "op" && toks[k + 1].v === "=";
  while (!p.atEnd()) {
    if (isNamedAt(p.p)) {
      const name = p.next().v;
      p.next();
      named.push([name, p.parse()]);
    } else pos.push(p.parse());
    if (p.isOp(",")) p.next();
  }
  return { named, pos };
}
var isWs = (c) => c !== void 0 && /\s/.test(c);
var trimmable = (s) => {
  for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) > 32) return false;
  return true;
};
var firstNL = (s) => {
  for (let i = 0; i < s.length; i++) if (s[i] === "\n" || s[i] === "\r") return i;
  return -1;
};
var lastNL = (s) => {
  for (let i = s.length - 1; i >= 0; i--) if (s[i] === "\n" || s[i] === "\r") return i;
  return -1;
};
function sib(n, d) {
  const p = n.parent;
  if (!p) return void 0;
  const i = p.children.indexOf(n);
  return p.children[i + d];
}
function firstLeaf(n) {
  while (n.children.length && !n.leafy) n = n.children[0];
  return n;
}
function lastLeaf(n) {
  while (n.children.length && !n.leafy) n = n.children[n.children.length - 1];
  return n;
}
function nextTerm(n) {
  const s = sib(n, 1);
  if (s) return firstLeaf(s);
  return n.parent ? nextTerm(n.parent) : void 0;
}
function prevTerm(n) {
  const s = sib(n, -1);
  if (s) return lastLeaf(s);
  return n.parent ? prevTerm(n.parent) : void 0;
}
function nonOut(n) {
  return !!n && !!n.nonOut;
}
function ignorable(n) {
  if (n.type === "trim") return true;
  if (n.type !== "text") return false;
  const t = n.text;
  if (t.length === 0) return true;
  if (!trimmable(t)) return false;
  const atTop = !n.parent?.parent;
  const prev = sib(n, -1), next = sib(n, 1);
  return (!prev && atTop || nonOut(prev)) && (!next && atTop || nonOut(next));
}
function heedsTrailing(n) {
  if (n.type === "interp") return true;
  if (n.type !== "text" || ignorable(n)) return false;
  for (const c of n.text) {
    if (c === "\n" || c === "\r") return false;
    if (!isWs(c)) return true;
  }
  return true;
}
function heedsOpening(n) {
  if (n.type === "interp") return true;
  if (n.type !== "text" || ignorable(n)) return false;
  const t = n.text;
  for (let i = t.length - 1; i >= 0; i--) {
    const c = t[i];
    if (c === "\n" || c === "\r") return false;
    if (!isWs(c)) return true;
  }
  return true;
}
function deliberateLeftTrim(T) {
  let result = false;
  for (let e = nextTerm(T); e && e.bl === T.el; e = nextTerm(e)) {
    if (e.type !== "trim") continue;
    if (!e.trimL && !e.trimR) result = true;
    if (e.trimL) {
      result = true;
      const t = T.text;
      const l = lastNL(t);
      if (l >= 0 || T.bc === 1) {
        const first = t.slice(0, l + 1), last = t.slice(l + 1);
        if (trimmable(last)) {
          T.text = first;
          T.ec = 0;
        } else {
          let i = 0;
          while (i < last.length && isWs(last[i])) i++;
          T.text = first + last.slice(i);
        }
      }
    }
  }
  return result;
}
function deliberateRightTrim(T) {
  let result = false;
  for (let e = prevTerm(T); e && e.el === T.bl; e = prevTerm(e)) {
    if (e.type !== "trim") continue;
    if (!e.trimL && !e.trimR) result = true;
    if (e.trimR) {
      result = true;
      const t = T.text;
      let f = firstNL(t);
      if (f === -1) return false;
      f++;
      if (t.length > f && f > 0 && t[f - 1] === "\r" && t[f] === "\n") f++;
      const printable = t.slice(f), firstLine = t.slice(0, f);
      if (trimmable(firstLine)) {
        T.text = printable;
        T.bl++;
        T.bc = 1;
      } else {
        let k = firstLine.length - 1;
        while (k >= 0 && isWs(t[k])) k--;
        const trimmed = t.slice(0, k + 1);
        let p2 = printable;
        if (trimmable(printable)) {
          let trimPart = true;
          for (let e2 = nextTerm(T); e2 && e2.bl === T.el; e2 = nextTerm(e2)) {
            if (heedsOpening(e2)) trimPart = false;
            if (e2.type === "trim" && e2.trimL) {
              trimPart = true;
              break;
            }
          }
          if (trimPart) p2 = "";
        }
        T.text = trimmed + p2;
      }
    }
  }
  return result;
}
function trailingToStrip(T) {
  const t = T.text;
  const l = lastNL(t);
  if (l === -1 && T.bc !== 1) return 0;
  if (!trimmable(t.slice(l + 1))) return 0;
  for (let e = nextTerm(T); e && e.bl === T.el; e = nextTerm(e)) if (heedsTrailing(e)) return 0;
  return t.length - (l + 1);
}
function openingToStrip(T) {
  const t = T.text;
  let n = firstNL(t);
  if (n === -1 && T.bc !== 1) return 0;
  n++;
  if (t.length > n && n > 0 && t[n - 1] === "\r" && t[n] === "\n") n++;
  if (!trimmable(t.slice(0, n))) return 0;
  for (let e = prevTerm(T); e && e.el === T.bl; e = prevTerm(e)) if (heedsOpening(e)) return 0;
  return n;
}
function cleanupText(T) {
  if (!T.text) return;
  const dl = deliberateLeftTrim(T);
  const dr = deliberateRightTrim(T);
  if (!T.text) return;
  if (T.parent && !T.parent.parent && !sib(T, -1)) return;
  const trailing = dl ? 0 : trailingToStrip(T);
  const opening = dr ? 0 : openingToStrip(T);
  if (!trailing && !opening) return;
  T.text = T.text.substring(opening, T.text.length - trailing);
  if (opening > 0) {
    T.bl++;
    T.bc = 1;
  }
  if (trailing > 0) T.ec = 0;
}
function cleanup(n) {
  for (const c of [...n.children]) {
    if (c.type === "text") cleanupText(c);
    else cleanup(c);
  }
  n.children = n.children.filter((c) => !ignorable(c));
}
function parseTemplate(src, path5) {
  const tags = scanTags(src);
  const lineStarts = [0];
  for (let i = 0; i < src.length; i++) if (src[i] === "\n") lineStarts.push(i + 1);
  const pos = (off) => {
    let lo = 0, hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = lo + hi + 1 >> 1;
      if (lineStarts[mid] <= off) lo = mid;
      else hi = mid - 1;
    }
    return [lo + 1, off - lineStarts[lo] + 1];
  };
  const mk = (type, start, end, extra = {}) => {
    const [bl, bc] = pos(start);
    const [el, ec] = pos(Math.max(start, end - 1));
    return { type, children: [], bl, bc, el, ec, ...extra };
  };
  const root = { type: "root", children: [], bl: 1, bc: 1, el: 1, ec: 1 };
  const stack = [root];
  const top = () => stack[stack.length - 1];
  const add = (n) => {
    n.parent = top();
    top().children.push(n);
    return n;
  };
  const closeTo = (n, end) => {
    const [el, ec] = pos(Math.max(0, end - 1));
    n.el = el;
    n.ec = ec;
  };
  let p = 0;
  for (const t of tags) {
    if (t.start > p) add(mk("text", p, t.start, { text: src.slice(p, t.start) }));
    p = t.end;
    const line = pos(t.start)[0];
    try {
      if (t.kind === "comment") {
        add(mk("comment", t.start, t.end, { nonOut: true }));
        continue;
      }
      if (t.kind === "interp") {
        add(mk("interp", t.start, t.end, { data: { e: parseExpr(t.params), line } }));
        continue;
      }
      if (t.kind === "call") {
        const { named, pos: posArgs } = splitArgs(t.params);
        const n = add(mk("call", t.start, t.end, { data: { target: parseExpr(t.name), named, pos: posArgs, line } }));
        if (!t.selfClose) stack.push(n);
        continue;
      }
      if (t.kind === "callend") {
        if (top().type === "call") {
          closeTo(top(), t.end);
          stack.pop();
        }
        continue;
      }
      if (t.kind === "end") {
        const name2 = t.name;
        const want = name2 === "if" ? ["cond", "if"] : name2 === "list" ? ["sep", "listelse", "list"] : name2 === "sep" ? ["sep"] : name2 === "assign" || name2 === "local" || name2 === "global" ? ["assign"] : name2 === "macro" || name2 === "function" ? ["macro"] : [];
        if (!want.length) continue;
        const target = want[want.length - 1];
        while (stack.length > 1 && top().type !== target) {
          closeTo(top(), t.start);
          stack.pop();
        }
        if (top().type === target) {
          closeTo(top(), t.end);
          stack.pop();
        } else throw new FtlError(`</#${name2}> sans ouverture`);
        continue;
      }
      const name = t.name;
      switch (name) {
        case "if": {
          const ifn = add(mk("if", t.start, t.end, { data: { line } }));
          stack.push(ifn);
          const c = add(mk("cond", t.start, t.end, { data: { cond: parseExpr(t.params) } }));
          stack.push(c);
          break;
        }
        case "elseif":
        case "else": {
          let q = stack.length - 1;
          while (q > 0 && !["cond", "list", "sep"].includes(stack[q].type)) q--;
          const f = stack[q];
          if (f.type === "cond") {
            while (stack.length - 1 > q) stack.pop();
            closeTo(f, t.start);
            stack.pop();
            const c = add(mk("cond", t.start, t.end, { data: { cond: name === "elseif" ? parseExpr(t.params) : void 0 } }));
            stack.push(c);
          } else {
            while (top().type !== "list") {
              closeTo(top(), t.start);
              stack.pop();
            }
            const le = add(mk("listelse", t.start, t.end));
            stack.push(le);
          }
          break;
        }
        case "list": {
          const m = /^([\s\S]+?)\s+as\s+([A-Za-z_][A-Za-z0-9_]*)\s*$/.exec(t.params);
          if (!m) throw new FtlError(`<#list> invalide: ${t.params}`);
          const n = add(mk("list", t.start, t.end, { data: { seq: parseExpr(m[1]), v: m[2], line } }));
          stack.push(n);
          break;
        }
        case "sep": {
          const n = add(mk("sep", t.start, t.end));
          stack.push(n);
          break;
        }
        case "break":
          add(mk("break", t.start, t.end));
          break;
        case "assign":
        case "local":
        case "global": {
          const scope = name === "assign" ? "ns" : name === "local" ? "local" : "global";
          const pr = t.params.trim();
          if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(pr) && !t.selfClose) {
            const n = add(mk("assign", t.start, t.end, { nonOut: true, leafy: true, data: { scope, pairs: [], capture: pr, line } }));
            stack.push(n);
          } else {
            const { named } = splitArgs(pr.replace(/\s*(\+\+|--)\s*$/, ""));
            add(mk("assign", t.start, t.end, { nonOut: true, data: { scope, pairs: named, line } }));
          }
          break;
        }
        case "macro":
        case "function": {
          const m = /^([A-Za-z_][A-Za-z0-9_]*)\s*([\s\S]*)$/.exec(t.params);
          if (!m) throw new FtlError("<#macro> invalide");
          const params = [];
          let catchAll;
          const ps = m[2].replace(/\s*=\s*/g, "=").trim();
          if (ps) {
            const re = /([A-Za-z_][A-Za-z0-9_]*)(\.\.\.)?(?:=("(?:[^"\\]|\\.)*"|'[^']*'|[^\s,]+))?/g;
            let mm;
            while (mm = re.exec(ps)) {
              if (mm[2]) {
                catchAll = mm[1];
                continue;
              }
              params.push({ name: mm[1], def: mm[3] !== void 0 ? parseExpr(mm[3]) : void 0 });
            }
          }
          const n = add(mk("macro", t.start, t.end, { nonOut: true, leafy: true, data: { name: m[1], params, catchAll } }));
          stack.push(n);
          break;
        }
        case "return":
          add(mk("return", t.start, t.end));
          break;
        case "stop":
          add(mk("stop", t.start, t.end));
          break;
        case "include": {
          const pth = t.params.replace(/\s+(parse|encoding|ignore_missing)\s*=.*$/, "");
          add(mk("include", t.start, t.end, { data: { path: parseExpr(pth), line } }));
          break;
        }
        case "lt":
          add(mk("trim", t.start, t.end, { trimL: true }));
          break;
        case "rt":
          add(mk("trim", t.start, t.end, { trimR: true }));
          break;
        case "t":
          add(mk("trim", t.start, t.end, { trimL: true, trimR: true }));
          break;
        case "nt":
          add(mk("trim", t.start, t.end));
          break;
        case "ftl":
        case "setting":
        case "import":
          add(mk("other", t.start, t.end, { nonOut: true }));
          break;
        case "flush":
        case "compress":
          add(mk("other", t.start, t.end));
          break;
        default:
          throw new FtlError(`Directive non support\xE9e <#${name}>`);
      }
    } catch (e) {
      if (e instanceof FtlError && !e.tplPath) throw new FtlError(e.message, path5, line);
      throw e;
    }
  }
  if (p < src.length) add(mk("text", p, src.length, { text: src.slice(p) }));
  while (stack.length > 1) {
    closeTo(top(), src.length);
    stack.pop();
  }
  cleanup(root);
  const macros = [];
  const conv = (ns) => {
    const out = [];
    for (const n of ns) {
      const d = n.data;
      switch (n.type) {
        case "text":
          if (n.text) out.push({ n: "text", s: n.text });
          break;
        case "interp":
          out.push({ n: "interp", e: d.e, line: d.line });
          break;
        case "if":
          out.push({ n: "if", branches: n.children.filter((c) => c.type === "cond").map((c) => ({ cond: c.data.cond, body: conv(c.children) })), line: d.line });
          break;
        case "list": {
          const body = [];
          let sep;
          let els;
          for (const c of n.children) {
            if (c.type === "sep") sep = conv(c.children);
            else if (c.type === "listelse") els = conv(c.children);
            else body.push(c);
          }
          out.push({ n: "list", seq: d.seq, v: d.v, body: conv(body), sep, els, line: d.line });
          break;
        }
        case "sep":
          out.push({ n: "sep" });
          break;
        case "break":
          out.push({ n: "break" });
          break;
        case "assign":
          if (d.capture) out.push({ n: "assign", scope: d.scope, pairs: [], capture: { name: d.capture, body: conv(n.children) }, line: d.line });
          else out.push({ n: "assign", scope: d.scope, pairs: d.pairs, line: d.line });
          break;
        case "macro": {
          const m = { n: "macro", name: d.name, params: d.params, body: conv(n.children), catchAll: d.catchAll };
          macros.push(m);
          out.push(m);
          break;
        }
        case "call":
          out.push({ n: "callm", target: d.target, named: d.named, pos: d.pos, line: d.line });
          break;
        case "include":
          out.push({ n: "include", path: d.path, line: d.line });
          break;
        case "return":
          out.push({ n: "return" });
          break;
        case "stop":
          out.push({ n: "stop" });
          break;
      }
    }
    return out;
  };
  const nodes = conv(root.children);
  return { path: path5, nodes, macros };
}
var FtlEngine = class {
  constructor(opt) {
    this.opt = opt;
  }
  opt;
  cache = /* @__PURE__ */ new Map();
  load(absPath) {
    const key = absPath.replace(/\\/g, "/");
    let t = this.cache.get(key);
    if (t) return t;
    const src = this.opt.loader(key);
    if (src === void 0) throw new FtlError(`Template introuvable: ${key}`);
    t = parseTemplate(src, key);
    this.cache.set(key, t);
    return t;
  }
  resolve(p, from) {
    p = p.replace(/\\/g, "/");
    if (p.startsWith("/")) return this.opt.root.replace(/\/$/, "") + p;
    if (from) return from.replace(/[^/]*$/, "") + p;
    return this.opt.root.replace(/\/$/, "") + "/" + p;
  }
  render(absPath, model) {
    const ctx = new Context(this, model);
    const t = this.load(absPath);
    return ctx.runTemplate(t);
  }
  renderString(src, model, name = "inline") {
    const ctx = new Context(this, model);
    return ctx.runTemplate(parseTemplate(src, name));
  }
};
var Context = class {
  constructor(eng, model) {
    this.eng = eng;
    this.model = model;
  }
  eng;
  model;
  ns = {};
  locals = [];
  loopInfo = [];
  out = [];
  tplStack = [];
  runTemplate(t) {
    this.hoist(t);
    this.tplStack.push(t);
    try {
      this.exec(t.nodes);
    } catch (e) {
      if (!(e instanceof ReturnSignal)) throw e;
    }
    this.tplStack.pop();
    return this.out.join("");
  }
  hoist(t) {
    for (const m of t.macros) this.ns[m.name] = { kind: "macro", name: m.name, params: m.params, body: m.body, tpl: t, catchAll: m.catchAll };
  }
  get tpl() {
    return this.tplStack[this.tplStack.length - 1];
  }
  lookup(name) {
    for (let i = this.locals.length - 1; i >= 0; i--) if (name in this.locals[i]) return this.locals[i][name];
    if (name in this.ns) return this.ns[name];
    if (name in this.model) return this.model[name];
    return UNDEF;
  }
  warn(msg) {
    this.eng.opt.warn?.(msg);
  }
  exec(nodes) {
    for (const n of nodes) this.execNode(n);
  }
  execNode(n) {
    switch (n.n) {
      case "text":
        this.out.push(n.s);
        return;
      case "interp": {
        const v = this.evalAt(n.e, n.line);
        this.out.push(this.toStr(v));
        return;
      }
      case "if": {
        for (const b of n.branches) {
          if (!b.cond || this.truthy(this.evalAt(b.cond, n.line))) {
            this.exec(b.body);
            return;
          }
        }
        return;
      }
      case "list": {
        const seqV = this.evalAt(n.seq, n.line);
        const seq = this.toSeq(seqV);
        if (seq.length === 0) {
          if (n.els) this.exec(n.els);
          return;
        }
        const scope = {};
        const info = {};
        this.locals.push(scope);
        this.loopInfo.push(info);
        try {
          for (let i = 0; i < seq.length; i++) {
            scope[n.v] = seq[i];
            info[n.v] = { index: i, hasNext: i < seq.length - 1 };
            try {
              this.exec(n.body);
            } catch (e) {
              if (e instanceof BreakSignal) break;
              throw e;
            }
            if (n.sep && i < seq.length - 1) this.exec(n.sep);
          }
        } finally {
          this.locals.pop();
          this.loopInfo.pop();
        }
        return;
      }
      case "sep":
        return;
      case "break":
        throw new BreakSignal();
      case "assign": {
        if (n.capture) {
          const saved = this.out;
          this.out = [];
          this.exec(n.capture.body);
          const s = this.out.join("");
          this.out = saved;
          this.setVar(n.scope, n.capture.name, s);
          return;
        }
        for (const [k, e] of n.pairs) this.setVar(n.scope, k, this.evalAt(e, n.line));
        return;
      }
      case "macro":
        this.ns[n.name] = { kind: "macro", name: n.name, params: n.params, body: n.body, tpl: this.tpl, catchAll: n.catchAll };
        return;
      case "callm":
        return this.callMacro(n);
      case "include": {
        const p = this.toStr(this.evalAt(n.path, n.line));
        const abs = this.eng.resolve(p, this.tpl.path);
        let t;
        try {
          t = this.eng.load(abs);
        } catch (e) {
          this.warn(`include ignor\xE9 (${e.message})`);
          return;
        }
        this.hoist(t);
        this.tplStack.push(t);
        try {
          this.exec(t.nodes);
        } finally {
          this.tplStack.pop();
        }
        return;
      }
      case "return":
        throw new ReturnSignal();
      case "stop":
        throw new FtlError("<#stop> rencontr\xE9", this.tpl.path);
      case "noop":
        return;
    }
  }
  setVar(scope, k, v) {
    if (scope === "local" && this.locals.length) {
      this.locals[this.locals.length - 1][k] = v;
      return;
    }
    this.ns[k] = v;
  }
  callMacro(n) {
    const target = this.evalAt(n.target, n.line);
    if (!target || typeof target !== "object" || target.kind !== "macro") {
      this.warn(`${this.tpl.path}:${n.line}: macro inconnue`);
      return;
    }
    const m = target;
    const scope = {};
    const named = new Map(n.named.map(([k, e]) => [k, this.evalAt(e, n.line)]));
    m.params.forEach((p, i) => {
      if (named.has(p.name)) scope[p.name] = named.get(p.name);
      else if (i < n.pos.length) scope[p.name] = this.evalAt(n.pos[i], n.line);
      else if (p.def) scope[p.name] = this.eval(p.def);
      else scope[p.name] = UNDEF;
    });
    if (m.catchAll) {
      const extra = {};
      for (const [k, v] of named) if (!m.params.some((p) => p.name === k)) extra[k] = v;
      scope[m.catchAll] = extra;
    }
    this.locals.push(scope);
    this.loopInfo.push({});
    this.tplStack.push(m.tpl);
    try {
      this.exec(m.body);
    } catch (e) {
      if (!(e instanceof ReturnSignal)) throw e;
    } finally {
      this.locals.pop();
      this.loopInfo.pop();
      this.tplStack.pop();
    }
  }
  evalAt(e, line) {
    try {
      return this.eval(e);
    } catch (err) {
      if (err instanceof FtlError && !err.tplPath) throw new FtlError(err.message, this.tpl?.path, line);
      throw err;
    }
  }
  /* -------------------------------------------- conversions */
  truthy(v) {
    if (v === UNDEF || v === null) return false;
    if (typeof v === "boolean") return v;
    if (typeof v === "string") {
      const s = v.trim().toLowerCase();
      return !(s === "" || s === "n" || s === "false" || s === "no");
    }
    if (typeof v === "number") return v !== 0;
    if (Array.isArray(v)) return v.length > 0;
    return true;
  }
  toStr(v) {
    if (v === UNDEF || v === null) return "";
    if (typeof v === "string") return v;
    if (typeof v === "number") return Number.isInteger(v) ? String(v) : String(v);
    if (typeof v === "boolean") return v ? "true" : "false";
    if (Array.isArray(v)) return v.map((x) => this.toStr(x)).join(",");
    if (v.kind === "match") return v.groups[0] || "";
    return "";
  }
  toNum(v) {
    if (typeof v === "number") return v;
    if (typeof v === "boolean") return v ? 1 : 0;
    if (typeof v === "string") {
      const s = v.trim();
      const n = /^0x/i.test(s) ? parseInt(s, 16) : Number(s);
      return isNaN(n) ? 0 : n;
    }
    return 0;
  }
  toSeq(v) {
    if (Array.isArray(v)) return v;
    if (v === UNDEF || v === null || v === "") return [];
    if (typeof v === "object" && !v.kind) return Object.values(v);
    return [v];
  }
  equals(a, b) {
    if (a === UNDEF || b === UNDEF) {
      const o = a === UNDEF ? b : a;
      if (o === UNDEF) return true;
      return o === false || o === "" || o === "n" || o === 0;
    }
    if (typeof a === "boolean" || typeof b === "boolean") {
      const ta = typeof a === "boolean" ? a : this.truthy(a);
      const tb = typeof b === "boolean" ? b : this.truthy(b);
      if (typeof a === "string" && !["y", "n", "true", "false", ""].includes(a.toLowerCase())) return false;
      if (typeof b === "string" && !["y", "n", "true", "false", ""].includes(b.toLowerCase())) return false;
      return ta === tb;
    }
    if (typeof a === "number" && typeof b === "number") return a === b;
    if (typeof a === "number" || typeof b === "number") {
      const sa = this.toStr(a).trim(), sb = this.toStr(b).trim();
      if (sa === sb) return true;
      const na = Number(sa), nb = Number(sb);
      return !isNaN(na) && !isNaN(nb) && sa !== "" && sb !== "" && na === nb;
    }
    return this.toStr(a) === this.toStr(b);
  }
  hasContent(v) {
    if (v === UNDEF || v === null) return false;
    if (typeof v === "string") return v.length > 0;
    if (Array.isArray(v)) return v.length > 0;
    if (typeof v === "object" && !v.kind) return Object.keys(v).length > 0;
    return true;
  }
  /* -------------------------------------------- évaluation */
  eval(e) {
    switch (e.t) {
      case "lit":
        return e.v;
      case "istr": {
        const tpl = parseTemplate(e.src, (this.tpl?.path || "inline") + "#str");
        const saved = this.out;
        this.out = [];
        try {
          this.exec(tpl.nodes);
        } finally {
        }
        const r = this.out.join("");
        this.out = saved;
        return r;
      }
      case "id":
        return this.lookup(e.name);
      case "special": {
        if (e.name === "vars" || e.name === "data_model" || e.name === "globals" || e.name === "main" || e.name === "namespace") {
          return new Proxy({}, { get: (_t, k) => this.lookup(k), has: (_t, k) => this.lookup(k) !== UNDEF });
        }
        if (e.name === "now") return (/* @__PURE__ */ new Date()).toISOString();
        if (e.name === "template_name" || e.name === "current_template_name") return this.tpl.path;
        return UNDEF;
      }
      case "un": {
        const v = this.eval(e.e);
        if (e.op === "!") return !this.truthy(v);
        return -this.toNum(v);
      }
      case "bin": {
        if (e.op === "&&") return this.truthy(this.eval(e.a)) && this.truthy(this.eval(e.b));
        if (e.op === "||") return this.truthy(this.eval(e.a)) || this.truthy(this.eval(e.b));
        const a = this.eval(e.a), b = this.eval(e.b);
        switch (e.op) {
          case "==":
            return this.equals(a, b);
          case "!=":
            return !this.equals(a, b);
          case "<":
            return this.cmp(a, b) < 0;
          case "<=":
            return this.cmp(a, b) <= 0;
          case ">":
            return this.cmp(a, b) > 0;
          case ">=":
            return this.cmp(a, b) >= 0;
          case "+":
            if (Array.isArray(a) && Array.isArray(b)) return [...a, ...b];
            if (typeof a === "number" && typeof b === "number") return a + b;
            if (typeof a === "string" || typeof b === "string" || a === UNDEF || b === UNDEF) return this.toStr(a) + this.toStr(b);
            if (typeof a === "object" && typeof b === "object") return { ...a, ...b };
            return this.toNum(a) + this.toNum(b);
          case "-":
            return this.toNum(a) - this.toNum(b);
          case "*":
            return this.toNum(a) * this.toNum(b);
          case "/":
            return this.toNum(a) / this.toNum(b);
          case "%":
            return this.toNum(a) % this.toNum(b);
        }
        throw new FtlError(`Op\xE9rateur inconnu ${e.op}`);
      }
      case "range": {
        const a = this.toNum(this.eval(e.a));
        let b = e.b ? this.toNum(this.eval(e.b)) : a + 1e5;
        if (e.excl) b = b - (b >= a ? 1 : -1);
        const r = [];
        if (b >= a) for (let i = a; i <= b; i++) r.push(i);
        else for (let i = a; i >= b; i--) r.push(i);
        return r;
      }
      case "dot": {
        const o = this.eval(e.e);
        if (o && typeof o === "object" && !Array.isArray(o)) {
          const v = o[e.name];
          return v === void 0 ? UNDEF : v;
        }
        return UNDEF;
      }
      case "idx": {
        const o = this.eval(e.e);
        const iv = this.eval(e.i);
        if (Array.isArray(iv)) {
          if (typeof o === "string") return o.substring(iv[0], iv[iv.length - 1] + 1);
          if (Array.isArray(o)) return iv.map((i) => o[i]).filter((x) => x !== void 0);
          return UNDEF;
        }
        if (Array.isArray(o)) {
          const v = o[this.toNum(iv)];
          return v === void 0 ? UNDEF : v;
        }
        if (typeof o === "string") return o.charAt(this.toNum(iv));
        if (o && typeof o === "object") {
          const v = o[this.toStr(iv)];
          return v === void 0 ? UNDEF : v;
        }
        return UNDEF;
      }
      case "exists":
        return this.safe(() => this.eval(e.e)) !== UNDEF;
      case "dflt": {
        const v = this.safe(() => this.eval(e.e));
        if (v === UNDEF || v === null) return e.d ? this.eval(e.d) : "";
        return v;
      }
      case "seq":
        return e.items.map((x) => this.eval(x));
      case "hash": {
        const o = {};
        for (const [k, v] of e.items) o[this.toStr(this.eval(k))] = this.eval(v);
        return o;
      }
      case "call": {
        const f = this.eval(e.e);
        if (f && typeof f === "object" && f.kind === "macro") {
          const saved = this.out;
          this.out = [];
          this.callMacro({ n: "callm", target: e.e, named: [], pos: e.args, line: 0 });
          const s = this.out.join("");
          this.out = saved;
          return s;
        }
        return UNDEF;
      }
      case "bi":
        return this.builtin(e);
    }
  }
  safe(f) {
    try {
      return f();
    } catch {
      return UNDEF;
    }
  }
  cmp(a, b) {
    if (typeof a === "string" && typeof b === "string" && (isNaN(Number(a)) || isNaN(Number(b)))) return a < b ? -1 : a > b ? 1 : 0;
    return this.toNum(a) - this.toNum(b);
  }
  builtin(e) {
    const name = e.name;
    if (name === "index" || name === "counter" || name === "has_next" || name === "is_last" || name === "is_first" || name === "item_parity") {
      if (e.e.t === "id") {
        for (let i = this.loopInfo.length - 1; i >= 0; i--) {
          const li = this.loopInfo[i][e.e.name];
          if (li) {
            if (name === "index") return li.index;
            if (name === "counter") return li.index + 1;
            if (name === "has_next") return li.hasNext;
            if (name === "is_last") return !li.hasNext;
            if (name === "is_first") return li.index === 0;
            return li.index % 2 ? "even" : "odd";
          }
        }
      }
    }
    if (name === "has_content") return this.hasContent(this.safe(() => this.eval(e.e)));
    if (name === "exists" || name === "is_defined") return this.safe(() => this.eval(e.e)) !== UNDEF;
    const v = this.eval(e.e);
    const args = (e.args || []).map((a) => this.eval(a));
    const s = () => this.toStr(v);
    switch (name) {
      case "number":
      case "int": {
        const n = this.toNum(v);
        return name === "int" ? Math.trunc(n) : n;
      }
      case "c":
      case "string":
        if (typeof v === "boolean" && name === "string" && args.length === 2) return v ? this.toStr(args[0]) : this.toStr(args[1]);
        if (typeof v === "boolean") return v ? "true" : "false";
        return s();
      case "upper_case":
        return s().toUpperCase();
      case "lower_case":
        return s().toLowerCase();
      case "cap_first": {
        const x = s();
        return x.charAt(0).toUpperCase() + x.slice(1);
      }
      case "uncap_first": {
        const x = s();
        return x.charAt(0).toLowerCase() + x.slice(1);
      }
      case "capitalize":
        return s().replace(/\b\w/g, (c) => c.toUpperCase());
      case "trim":
        return s().trim();
      case "length":
        return s().length;
      case "size":
        return Array.isArray(v) ? v.length : v && typeof v === "object" ? Object.keys(v).length : 0;
      case "join":
        return this.toSeq(v).map((x) => this.toStr(x)).join(args.length ? this.toStr(args[0]) : "");
      case "contains":
        return s().includes(this.toStr(args[0]));
      case "seq_contains":
        return this.toSeq(v).some((x) => this.equals(x, args[0]));
      case "seq_index_of":
        return this.toSeq(v).findIndex((x) => this.equals(x, args[0]));
      case "starts_with":
        return s().startsWith(this.toStr(args[0]));
      case "ends_with":
        return s().endsWith(this.toStr(args[0]));
      case "index_of":
        return s().indexOf(this.toStr(args[0]));
      case "last_index_of":
        return s().lastIndexOf(this.toStr(args[0]));
      case "replace": {
        const flags = args[2] ? this.toStr(args[2]) : "";
        if (flags.includes("r")) return s().replace(new RegExp(this.toStr(args[0]), "g" + (flags.includes("i") ? "i" : "")), this.toStr(args[1]));
        return s().split(this.toStr(args[0])).join(this.toStr(args[1]));
      }
      case "split":
        return s().split(this.toStr(args[0]));
      case "substring":
        return s().substring(this.toNum(args[0]), args[1] !== void 0 ? this.toNum(args[1]) : void 0);
      case "left_pad":
        return s().padStart(this.toNum(args[0]), args[1] !== void 0 ? this.toStr(args[1]) : " ");
      case "right_pad":
        return s().padEnd(this.toNum(args[0]), args[1] !== void 0 ? this.toStr(args[1]) : " ");
      case "reverse":
        return [...this.toSeq(v)].reverse();
      case "sort":
        return [...this.toSeq(v)].sort((a, b) => this.cmp(a, b));
      case "first":
        return this.toSeq(v)[0] ?? UNDEF;
      case "last": {
        const q = this.toSeq(v);
        return q.length ? q[q.length - 1] : UNDEF;
      }
      case "keys":
        return v && typeof v === "object" ? Object.keys(v) : [];
      case "values":
        return v && typeof v === "object" ? Object.values(v) : [];
      case "matches": {
        const re = new RegExp("^(?:" + this.toStr(args[0]) + ")$", "s");
        const m = re.exec(s());
        return { kind: "match", ok: !!m, groups: m ? Array.from(m, (x) => x ?? "") : [] };
      }
      case "groups":
        return v && typeof v === "object" && v.kind === "match" ? v.groups : [];
      case "interpret": {
        const t = parseTemplate(s(), (this.tpl?.path || "inline") + "#interpret");
        return { kind: "macro", name: "interpret", params: [], body: t.nodes, tpl: t };
      }
      case "eval": {
        try {
          return this.eval(parseExpr(s()));
        } catch {
          return UNDEF;
        }
      }
      case "boolean":
        return this.truthy(v);
      case "abs":
        return Math.abs(this.toNum(v));
      case "round":
        return Math.round(this.toNum(v));
      case "floor":
        return Math.floor(this.toNum(v));
      case "ceiling":
        return Math.ceil(this.toNum(v));
      case "html":
      case "xml":
      case "xhtml":
      case "no_esc":
      case "esc":
        return s();
      case "chop_linebreak":
        return s().replace(/\r?\n$/, "");
      case "word_list":
        return s().trim().split(/\s+/);
      case "is_string":
        return typeof v === "string";
      case "is_number":
        return typeof v === "number";
      case "is_boolean":
        return typeof v === "boolean";
      case "is_sequence":
        return Array.isArray(v);
      case "is_hash":
        return !!v && typeof v === "object" && !Array.isArray(v);
      case "is_macro":
        return !!v && typeof v === "object" && v.kind === "macro";
    }
    this.warn(`built-in ?${name} non support\xE9`);
    return v;
  }
};

// src/mhc/hconfig.ts
function lexH(s) {
  const out = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (c === '"') {
      let j2 = i + 1;
      let v = "";
      while (j2 < s.length && s[j2] !== '"') {
        if (s[j2] === "\\") {
          v += s[j2 + 1];
          j2 += 2;
          continue;
        }
        v += s[j2++];
      }
      out.push('"' + v);
      i = j2 + 1;
      continue;
    }
    const two = s.slice(i, i + 2);
    if (["&&", "||", "!=", "<=", ">=", "=="].includes(two)) {
      out.push(two === "==" ? "=" : two);
      i += 2;
      continue;
    }
    if ("()!=<>".includes(c)) {
      out.push(c);
      i++;
      continue;
    }
    let j = i;
    while (j < s.length && /[A-Za-z0-9_.$+\-]/.test(s[j])) j++;
    if (j === i) {
      i++;
      continue;
    }
    out.push(s.slice(i, j));
    i = j;
  }
  return out;
}
function parseH(src) {
  const t = lexH(src);
  let p = 0;
  const peek = () => t[p];
  const or = () => {
    let a = and();
    while (peek() === "||") {
      p++;
      a = { t: "or", a, b: and() };
    }
    return a;
  };
  const and = () => {
    let a = un();
    while (peek() === "&&") {
      p++;
      a = { t: "and", a, b: un() };
    }
    return a;
  };
  const un = () => {
    if (peek() === "!") {
      p++;
      return { t: "not", e: un() };
    }
    return cmp();
  };
  const cmp = () => {
    const a = prim();
    const op = peek();
    if (op === "=" || op === "!=" || op === "<" || op === ">" || op === "<=" || op === ">=") {
      p++;
      return { t: "cmp", op, a, b: prim() };
    }
    return a;
  };
  const prim = () => {
    const x = t[p++];
    if (x === void 0) return { t: "str", v: "" };
    if (x === "(") {
      const e = or();
      if (peek() === ")") p++;
      return e;
    }
    if (x.startsWith('"')) return { t: "str", v: x.slice(1) };
    return { t: "sym", name: x };
  };
  return or();
}
function stripComment(l) {
  let q = false;
  for (let i = 0; i < l.length; i++) {
    const c = l[i];
    if (c === "\\" && q) {
      i++;
      continue;
    }
    if (c === '"') q = !q;
    else if (c === "#" && !q) return l.slice(0, i);
  }
  return l;
}
var HconfigDb = class {
  constructor(env) {
    this.env = env;
    this.ftl = new FtlEngine({ root: env.harmonyRoot.replace(/\/$/, "") + "/utilities/mhc/config", loader: (p) => env.read(p), warn: () => {
    } });
  }
  env;
  root = [];
  symbols = /* @__PURE__ */ new Map();
  enums = /* @__PURE__ */ new Map();
  selectedBy = /* @__PURE__ */ new Map();
  choices = [];
  missing = [];
  ftl;
  substitute(p) {
    return p.replace(/\$HARMONY_VERSION_PATH/g, this.env.harmonyRoot.replace(/\/$/, "")).replace(/\$DATA_SHEET_ID/g, this.env.dataSheetId).replace(/\$DEVICE/g, this.env.device);
  }
  symbolSubst(p, ev) {
    return p.replace(/\$SYMBOL\(([A-Za-z0-9_]+)\s*,[^)]*\)/g, (_m, n) => ev.value(n));
  }
  rel(abs) {
    const r = this.env.harmonyRoot.replace(/\/$/, "") + "/";
    return abs.startsWith(r) ? abs.slice(r.length) : abs;
  }
  loadRoot(absPath, text) {
    const items = this.parseFile(absPath, [], text);
    this.root.push(...items);
  }
  readLines(absPath, text, instance) {
    let src = text ?? this.env.read(absPath);
    if (src === void 0) {
      this.missing.push(this.rel(absPath));
      return void 0;
    }
    if (instance !== void 0 || absPath.endsWith(".ftl")) {
      try {
        src = this.ftl.renderString(src, { INSTANCE: instance ?? 0 }, absPath);
      } catch (e) {
        this.env.warn?.(`hconfig FTL ${absPath}: ${e.message}`);
        return void 0;
      }
    }
    return src.replace(/\r\n/g, "\n").split("\n").map((t, i) => ({ text: t, file: absPath, no: i + 1 }));
  }
  parseFile(absPath, ctx, text, instance) {
    const lines = this.readLines(absPath, text, instance);
    if (!lines) return [];
    const st = { i: 0 };
    return this.parseBlock(lines, st, ctx, null);
  }
  /** Lit une "instruction logique" : joint les lignes de continuation (&&, ||, \). */
  logical(lines, st) {
    while (st.i < lines.length) {
      const L = lines[st.i];
      const raw = L.text;
      const t = stripComment(raw).trim();
      st.i++;
      if (!t) continue;
      let full = t;
      while (st.i < lines.length) {
        const nx = stripComment(lines[st.i].text).trim();
        if (full.endsWith("\\")) {
          full = full.slice(0, -1) + " " + nx;
          st.i++;
          continue;
        }
        if (/^(&&|\|\|)/.test(nx) || /(&&|\|\|)$/.test(full)) {
          full += " " + nx;
          st.i++;
          continue;
        }
        break;
      }
      return { text: full, raw, line: L };
    }
    return null;
  }
  parseBlock(lines, st, ctx, end) {
    const items = [];
    let cur = null;
    for (; ; ) {
      const save = st.i;
      const L = this.logical(lines, st);
      if (!L) return items;
      const t = L.text;
      const kw = (/^[A-Za-z_]+/.exec(t) || [""])[0];
      const rest = t.slice(kw.length).trim();
      if (end && kw === end) return items;
      if (kw === "endmenu" || kw === "endif" || kw === "endchoice") {
        if (end !== kw) {
          if (end) {
            st.i = save;
            return items;
          }
          continue;
        }
        return items;
      }
      if (t.startsWith("---help---")) {
        let h = "";
        while (st.i < lines.length && !lines[st.i].text.includes("---endhelp---")) {
          h += lines[st.i].text.trim() + "\n";
          st.i++;
        }
        st.i++;
        if (cur && cur.k === "config") cur.help = h.trim();
        continue;
      }
      if (kw === "help" && rest === "" && cur) {
        const base = /^\s*/.exec(L.raw)[0].length;
        let h = "";
        while (st.i < lines.length && (lines[st.i].text.trim() === "" || /^\s*/.exec(lines[st.i].text)[0].length > base)) {
          h += lines[st.i].text.trim() + "\n";
          st.i++;
        }
        if (cur.k === "config") cur.help = h.trim();
        continue;
      }
      switch (kw) {
        case "mainmenu":
          cur = null;
          continue;
        case "config":
        case "menuconfig": {
          const c = { k: "config", name: rest.split(/\s+/)[0], type: "", defaults: [], depends: [], selects: [], file: L.line.file, line: L.line.no, ctx };
          items.push(c);
          cur = c;
          this.addSym(c);
          continue;
        }
        case "menu": {
          const m = { k: "menu", title: unq(rest), depends: [], items: [], ctx, file: L.line.file };
          items.push(m);
          for (; ; ) {
            const s2 = st.i;
            const A = this.logical(lines, st);
            if (!A) break;
            const k2 = (/^[A-Za-z_]+/.exec(A.text) || [""])[0];
            if (k2 === "depends") {
              m.depends.push(parseH(A.text.replace(/^depends\s+on\s+/, "")));
              continue;
            }
            if (k2 === "visible") {
              m.depends.push(parseH(A.text.replace(/^visible\s+if\s+/, "")));
              continue;
            }
            st.i = s2;
            break;
          }
          m.items = this.parseBlock(lines, st, [...ctx, ...m.depends], "endmenu");
          cur = null;
          continue;
        }
        case "choice": {
          const ch = { k: "choice", depends: [], items: [], ctx };
          items.push(ch);
          this.choices.push(ch);
          for (; ; ) {
            const s2 = st.i;
            const A = this.logical(lines, st);
            if (!A) break;
            const k2 = (/^[A-Za-z_]+/.exec(A.text) || [""])[0];
            const r2 = A.text.slice(k2.length).trim();
            if (k2 === "prompt") {
              ch.prompt = unq(r2);
              continue;
            }
            if (k2 === "default") {
              ch.defaultSym = r2.split(/\s+/)[0];
              continue;
            }
            if (k2 === "depends") {
              ch.depends.push(parseH(r2.replace(/^on\s+/, "")));
              continue;
            }
            if (A.text.startsWith("---help---")) {
              while (st.i < lines.length && !lines[st.i].text.includes("---endhelp---")) st.i++;
              st.i++;
              continue;
            }
            if (["bool", "tristate", "optional", "persistent"].includes(k2)) continue;
            st.i = s2;
            break;
          }
          ch.items = this.parseBlock(lines, st, [...ctx, ...ch.depends], "endchoice");
          for (const it of ch.items) if (it.k === "config") {
            it.choice = ch;
            if (!it.type) it.type = "bool";
          }
          cur = null;
          continue;
        }
        case "comment": {
          const c = { k: "comment", text: unq(rest), depends: [], ctx };
          items.push(c);
          cur = c;
          continue;
        }
        case "ifblock":
        case "if": {
          const cond = parseH(rest);
          const body = this.parseBlock(lines, st, [...ctx, cond], "endif");
          items.push({ k: "ifblock", cond, items: body });
          cur = null;
          continue;
        }
        case "enum": {
          const name = rest.split(/\s+/)[0];
          let vals = rest.slice(name.length).replace(/^\s*exclusive/, "");
          while (st.i < lines.length) {
            const nx = stripComment(lines[st.i].text).trim();
            if (nx === "") {
              st.i++;
              if (vals.trim()) break;
              else continue;
            }
            if (nx.startsWith('"') || nx.startsWith("||")) {
              vals += " " + nx;
              st.i++;
              continue;
            }
            break;
          }
          const values = Array.from(vals.matchAll(/"([^"]*)"/g), (m) => m[1]);
          this.enums.set(name, values);
          items.push({ k: "enum", name, values });
          cur = null;
          continue;
        }
        case "source": {
          const m = /^"([^"]+)"(?:\s+(\d+)\s+instances?)?/.exec(rest);
          if (!m) continue;
          const abs = this.substitute(m[1]);
          const rel = this.rel(abs);
          if (this.env.allowSource && !this.env.allowSource(rel)) continue;
          if (m[2]) {
            const n = Number(m[2]);
            for (let i = 0; i < n; i++) items.push(...this.parseFile(abs, ctx, void 0, i));
          } else items.push(...this.parseFile(abs, ctx));
          cur = null;
          continue;
        }
        case "template":
        case "file": {
          const m = /^(\S+)\s+"([^"]+)"\s+to\s+"([^"]+)"(?:\s+if\s+(.+))?/.exec(rest);
          if (m) items.push({ k: kw, name: m[1], src: m[2], dst: m[3], ctx, file: L.line.file, cond: m[4] ? parseH(m[4]) : void 0 });
          cur = null;
          continue;
        }
        case "add": {
          const m = /^"((?:[^"\\]|\\.)*)"\s+to\s+list\s+(\S+)(?:\s+if\s+(.+))?/.exec(rest);
          if (m) items.push({ k: "add", name: m[2], src: m[1].replace(/\\(.)/g, "$1"), dst: m[2], ctx, file: L.line.file, cond: m[3] ? parseH(m[3]) : void 0 });
          cur = null;
          continue;
        }
        case "library": {
          const m = /^(\S+)\s+"([^"]+)"/.exec(rest);
          if (m) items.push({ k: "library", name: m[1], src: m[2], dst: "", ctx, file: L.line.file });
          cur = null;
          continue;
        }
        case "compiler": {
          const m = /^(\S+)\s+(\S+)\s+"([^"]+)"/.exec(rest);
          if (m) items.push({ k: "compiler", name: m[1], src: m[3], dst: m[2], ctx, file: L.line.file });
          cur = null;
          continue;
        }
        case "import":
        case "execute":
        case "launch":
        case "code":
        case "endcode":
        case "list":
        case "command":
          cur = null;
          continue;
      }
      if (!cur) continue;
      if (cur.k === "config") {
        const c = cur;
        if (["bool", "string", "int", "hex", "tristate"].includes(kw)) {
          c.type = kw;
          const pm = /^"([^"]*)"(?:\s+if\s+(.*))?/.exec(rest);
          if (pm) c.prompt = pm[1];
          continue;
        }
        if (kw === "prompt") {
          c.prompt = unq(rest);
          continue;
        }
        if (kw === "default" || kw === "def_bool" || kw === "def_tristate") {
          if (kw === "def_bool") c.type = "bool";
          const m = /^("(?:[^"\\]|\\.)*"|\S+(?:\s*\(.*?\))?)(?:\s+if\s+(.+))?$/.exec(rest);
          if (m) c.defaults.push({ v: m[1].startsWith('"') ? { t: "str", v: m[1].slice(1, -1).replace(/\\(.)/g, "$1") } : parseH(m[1]), cond: m[2] ? parseH(m[2]) : void 0 });
          continue;
        }
        if (kw === "depends") {
          c.depends.push(parseH(rest.replace(/^on\s+/, "")));
          continue;
        }
        if (kw === "select" || kw === "imply") {
          const m = /^(\S+)(?:\s+if\s+(.+))?/.exec(rest);
          if (m) {
            c.selects.push({ sym: m[1], cond: m[2] ? parseH(m[2]) : void 0 });
            this.addSel(m[1], c.name, m[2] ? parseH(m[2]) : void 0);
          }
          continue;
        }
        if (kw === "range") {
          c.range = rest;
          continue;
        }
        if (kw === "persistent") {
          c.persistent = true;
          continue;
        }
        if (kw === "set" || kw === "option" || kw === "visible" || kw === "optional") continue;
      } else if (cur.k === "comment") {
        if (kw === "depends") {
          cur.depends.push(parseH(rest.replace(/^on\s+/, "")));
          continue;
        }
      }
    }
  }
  addSym(c) {
    const l = this.symbols.get(c.name);
    if (l) l.push(c);
    else this.symbols.set(c.name, [c]);
  }
  addSel(target, by, cond) {
    const l = this.selectedBy.get(target);
    const e = { by, cond };
    if (l) l.push(e);
    else this.selectedBy.set(target, [e]);
  }
};
function unq(s) {
  const m = /^"([^"]*)"/.exec(s.trim());
  return m ? m[1] : s.trim();
}
var Evaluator = class {
  constructor(db, user) {
    this.db = db;
    this.user = user;
  }
  db;
  user;
  cache = /* @__PURE__ */ new Map();
  busy = /* @__PURE__ */ new Set();
  invalidate() {
    this.cache.clear();
  }
  isBool(name) {
    const d = this.db.symbols.get(name);
    if (d) return d.some((x) => x.type === "bool" || x.type === "tristate");
    const u = this.user.get(name);
    return u === "y" || u === "n";
  }
  /** Valeur brute ('y'/'n' pour les booléens, chaîne sinon). */
  value(name) {
    if (this.user.has(name)) return this.user.get(name);
    const c = this.cache.get(name);
    if (c !== void 0) return c;
    if (this.busy.has(name)) return "";
    this.busy.add(name);
    let v;
    try {
      v = this.compute(name);
    } finally {
      this.busy.delete(name);
    }
    this.cache.set(name, v);
    return v;
  }
  compute(name) {
    const defs = this.db.symbols.get(name);
    const bool = this.isBool(name);
    const sel = this.db.selectedBy.get(name);
    if (sel) {
      for (const s of sel) if (this.value(s.by) === "y" && (!s.cond || this.test(s.cond))) return "y";
    }
    if (!defs) return bool ? "n" : "";
    for (const d of defs) {
      if (!this.depsOk(d)) continue;
      if (d.choice) {
        const ch = d.choice;
        const members = ch.items.filter((i) => i.k === "config");
        const explicit = members.find((m) => this.user.get(m.name) === "y");
        if (explicit) return explicit.name === name ? "y" : "n";
        return ch.defaultSym === name ? "y" : ch.defaultSym ? "n" : members[0]?.name === name ? "y" : "n";
      }
      for (const df of d.defaults) {
        if (df.cond && !this.test(df.cond)) continue;
        return this.valOf(df.v, bool);
      }
    }
    return bool ? "n" : "";
  }
  depsOk(d) {
    for (const e of d.ctx) if (!this.test(e)) return false;
    for (const e of d.depends) if (!this.test(e)) return false;
    return true;
  }
  /** Le symbole est-il visible (dépendances satisfaites) ? */
  visible(name) {
    const defs = this.db.symbols.get(name);
    if (!defs) return true;
    return defs.some((d) => this.depsOk(d));
  }
  valOf(e, bool) {
    if (e.t === "str") return e.v;
    if (e.t === "sym") {
      if (e.name === "y" || e.name === "n") return e.name;
      if (this.db.symbols.has(e.name) || this.user.has(e.name)) return this.value(e.name);
      return e.name;
    }
    return this.test(e) ? "y" : bool ? "n" : "";
  }
  atom(e) {
    if (e.t === "str") return e.v;
    if (e.t === "sym") {
      if (e.name === "y" || e.name === "n") return e.name;
      if (this.db.symbols.has(e.name) || this.user.has(e.name) || this.db.selectedBy.has(e.name)) return this.value(e.name);
      if (/^-?\d+$/.test(e.name) || /^0x[0-9a-f]+$/i.test(e.name)) return e.name;
      return e.name;
    }
    return this.test(e) ? "y" : "n";
  }
  test(e) {
    switch (e.t) {
      case "and":
        return this.test(e.a) && this.test(e.b);
      case "or":
        return this.test(e.a) || this.test(e.b);
      case "not":
        return !this.test(e.e);
      case "str":
        return e.v !== "" && e.v !== "n";
      case "sym": {
        if (e.name === "y") return true;
        if (e.name === "n") return false;
        const known = this.db.symbols.has(e.name) || this.user.has(e.name) || this.db.selectedBy.has(e.name);
        if (!known) return false;
        const v = this.value(e.name);
        return v !== "" && v !== "n";
      }
      case "cmp": {
        const a = this.atom(e.a), b = this.atom(e.b);
        const na = Number(a), nb = Number(b);
        const num2 = a !== "" && b !== "" && !isNaN(na) && !isNaN(nb);
        switch (e.op) {
          case "=":
            return num2 ? na === nb : a === b;
          case "!=":
            return num2 ? na !== nb : a !== b;
          case "<":
            return num2 ? na < nb : a < b;
          case ">":
            return num2 ? na > nb : a > b;
          case "<=":
            return num2 ? na <= nb : a <= b;
          case ">=":
            return num2 ? na >= nb : a >= b;
        }
      }
    }
    return false;
  }
  /** Liste de tous les noms de symboles connus. */
  allNames() {
    const s = /* @__PURE__ */ new Set([...this.db.symbols.keys(), ...this.user.keys(), ...this.db.selectedBy.keys()]);
    return [...s];
  }
};
function collectDirectives(db, ev) {
  const out = { templates: [], files: [], lists: /* @__PURE__ */ new Map(), libraries: [], includes: [] };
  const walk = (items) => {
    for (const it of items) {
      switch (it.k) {
        case "ifblock":
          if (ev.test(it.cond)) walk(it.items);
          break;
        case "menu":
          if (it.depends.every((d) => ev.test(d))) walk(it.items);
          break;
        case "choice":
          if (it.depends.every((d) => ev.test(d))) walk(it.items);
          break;
        case "template":
        case "file":
        case "add":
        case "library":
        case "compiler":
          if (it.cond && !ev.test(it.cond)) break;
          if (it.k === "template") out.templates.push({ name: it.name, src: db.substitute(it.src), dst: db.symbolSubst(it.dst, ev) });
          else if (it.k === "file") out.files.push({ name: it.name, src: db.substitute(it.src), dst: it.dst });
          else if (it.k === "add") {
            const l = out.lists.get(it.dst);
            if (l) l.push(it.src);
            else out.lists.set(it.dst, [it.src]);
          } else if (it.k === "library") out.libraries.push(db.substitute(it.src));
          else if (it.k === "compiler" && it.dst === "includepath") out.includes.push(db.substitute(it.src));
          break;
      }
    }
  };
  walk(db.root);
  return out;
}

// src/mhc/generator.ts
var DEFAULT_ALLOW = [
  /^config\//,
  /^utilities\/mhc\//,
  /^bsp\/config\//,
  /^bsp\/templates\//,
  /^bsp\/pic32mx_skes\//,
  /^framework\/config\//,
  /^framework\/driver\/config\//,
  /^framework\/system\/config\//,
  /^framework\/driver\/(adc|i2c|oc|spi|tmr|usart|ic)\//,
  /^framework\/system\/(common|clk|devcon|ports|int|debug|console|dma)\//,
  /^framework\/osal\//,
  /^framework\/peripheral\/config\//,
  /^framework\/peripheral\/[a-z0-9_]+\/(config|processor)\//
];
var MhcModel = class {
  constructor(env, user, projectHconfig, allow = DEFAULT_ALLOW) {
    this.env = env;
    this.user = user;
    const warn = (m) => {
      this.warnings.push(m);
      env.warn?.(m);
    };
    this.db = new HconfigDb({
      harmonyRoot: env.harmonyRoot,
      device: env.device,
      dataSheetId: env.dataSheetId,
      read: env.read,
      allowSource: (rel) => allow.some((r) => r.test(rel)),
      warn
    });
    const root = projectHconfig?.path ?? env.harmonyRoot + "/utilities/mhc/config/harmony.hconfig";
    this.db.loadRoot(root, projectHconfig?.text);
    this.ev = new Evaluator(this.db, user);
  }
  env;
  user;
  db;
  ev;
  warnings = [];
  set(name, value) {
    this.user.set(name, value);
    this.ev.invalidate();
  }
  get(name) {
    return this.ev.value(name);
  }
  ftlModel(dir) {
    const m = {};
    for (const n of this.ev.allNames()) {
      const v = this.ev.value(n);
      m["CONFIG_" + n] = this.ev.isBool(n) ? v === "y" : v;
    }
    for (const [k, v] of dir.lists) m["LIST_" + k] = v;
    m["HCONFIG_APP_INSTANCE"] = "0";
    return m;
  }
};
function mapDst(dst, configuration = "default") {
  let d = dst.replace(/\$CONFIGURATION/g, configuration);
  const m = /^\$PROJECT_(?:SOURCE|HEADER)_FILES\/app\/(.*)$/.exec(d);
  if (m) return "src/" + m[1];
  return void 0;
}
var tsRenderer = (jobs, data, env) => {
  const warnings = [];
  const eng = new FtlEngine({ root: env.harmonyRoot, loader: env.read, warn: (m) => warnings.push(m) });
  const out = /* @__PURE__ */ new Map();
  for (const j of jobs) {
    try {
      out.set(j.rel, eng.render(j.src, data));
    } catch (e) {
      warnings.push(`Erreur dans ${j.src}: ${e.message}`);
    }
  }
  return { out, warnings };
};
function generate(model, opts = {}) {
  const env = model.env;
  const dir = collectDirectives(model.db, model.ev);
  const data = model.ftlModel(dir);
  const jobs = [];
  const seen = /* @__PURE__ */ new Set();
  for (const t of dir.templates) {
    const rel = mapDst(t.dst, opts.configuration);
    if (!rel || seen.has(rel)) continue;
    seen.add(rel);
    jobs.push({ src: t.src, rel });
  }
  const { out, warnings } = (opts.renderer ?? tsRenderer)(jobs, data, env);
  const files = [];
  for (const j of jobs) {
    const content = out.get(j.rel);
    if (content === void 0) continue;
    const kind = /system_config\/[^/]+\/framework\//.test(j.rel) ? "driver" : /system_config\//.test(j.rel) ? "system" : "app";
    files.push({ path: j.rel, content, kind });
  }
  const harmonySources = [];
  const harmonyHeaders = [];
  for (const f of dir.files) {
    if (!/^\$PROJECT_(SOURCE|HEADER)_FILES\//.test(f.dst)) continue;
    if (/\.(c|s|S|cpp)$/.test(f.src)) {
      if (!harmonySources.includes(f.src)) harmonySources.push(f.src);
    } else if (!harmonyHeaders.includes(f.src)) harmonyHeaders.push(f.src);
  }
  return { files, harmonySources, harmonyHeaders, includeDirs: dir.includes, libraries: dir.libraries, warnings: [...model.warnings, ...warnings], directives: dir };
}

// src/device.ts
function parsePinXml(xml, packageName = "TQFP") {
  const pkg = new RegExp(`<package[^>]*id="(\\d+)"[^>]*name="${packageName}"`).exec(xml)?.[1] || "1";
  const pins = [];
  for (const m of xml.matchAll(/<pin name="([^"]+)">([\s\S]*?)<\/pin>/g)) {
    const body = m[2];
    const num2 = new RegExp(`<number package="${pkg}" pin="(\\d+)"`).exec(body)?.[1];
    if (!num2) continue;
    const functions = Array.from(body.matchAll(/<function name="([^"]+)"/g), (f) => f[1]);
    const pm = /^R([A-K])(\d+)$/.exec(m[1]);
    const an = functions.map((f) => /^AN(\d+)$/.exec(f)).find(Boolean);
    const cn = functions.map((f) => /^CN(\d+)$/.exec(f)).find(Boolean);
    pins.push({
      num: Number(num2),
      name: m[1],
      port: pm?.[1],
      bit: pm ? Number(pm[2]) : void 0,
      functions,
      fiveV: /<modifier value="5V"/.test(body),
      an: an ? Number(an[1]) : void 0,
      cn: cn ? Number(cn[1]) : void 0
    });
  }
  return pins.sort((a, b) => a.num - b.num);
}
function readPinState(get, p) {
  const k = (s) => get(`BSP_PIN_${p.num}_${s}`);
  const mode = k("MODE");
  return {
    name: k("FUNCTION_NAME"),
    dir: k("DIR") === "Out" ? "Out" : "In",
    lat: k("LAT") === "High" ? "High" : "Low",
    mode: p.an !== void 0 && mode !== "DIGITAL" ? "ANALOG" : "DIGITAL",
    pu: k("PU") === "True",
    od: k("OD") === "True",
    cn: k("CN") === "True"
  };
}
function pinStateToSymbols(p, s) {
  const r = {
    [`BSP_PIN_${p.num}_FUNCTION_NAME`]: s.name,
    [`BSP_PIN_${p.num}_DIR`]: s.dir === "Out" ? "Out" : "",
    [`BSP_PIN_${p.num}_LAT`]: s.lat === "High" ? "High" : "",
    [`BSP_PIN_${p.num}_PU`]: s.pu ? "True" : "",
    [`BSP_PIN_${p.num}_OD`]: s.od ? "True" : "",
    [`BSP_PIN_${p.num}_CN`]: s.cn ? "True" : ""
  };
  if (p.port) {
    r[`BSP_PIN_${p.num}_PORT_PIN`] = String(p.bit);
    r[`BSP_PIN_${p.num}_PORT_CHANNEL`] = p.port;
    r[`BSP_PIN_${p.num}_MODE`] = p.an !== void 0 ? s.mode : "DIGITAL";
  }
  return r;
}
function derivedPortSymbols(pins, get) {
  let an = 0, cnpu = 0, cnen = 0;
  for (const p of pins) {
    if (!p.port) continue;
    const s = readPinState(get, p);
    if (p.an !== void 0 && s.mode === "ANALOG") an |= 1 << p.an;
    if (p.cn !== void 0 && s.pu) cnpu |= 1 << p.cn;
    if (p.cn !== void 0 && s.cn) cnen |= 1 << p.cn;
  }
  const hx = (n) => "0x" + (n >>> 0).toString(16);
  return { SYS_PORT_ADPCFG: hx(an), SYS_PORT_CNPU: hx(cnpu), SYS_PORT_CNEN: hx(cnen) };
}
var num = (s, re, d) => {
  const m = re.exec(s || "");
  return m ? Number(m[1]) : d;
};
function computeClock(get) {
  const fnosc = get("FNOSC") || "PRIPLL";
  const poscmod = get("POSCMOD") || "XT";
  const xtal = Number(get("SYS_CLK_CONFIG_PRIMARY_XTAL") || "8000000") || 8e6;
  const sosc = Number(get("SYS_CLK_CONFIG_SECONDARY_XTAL") || "32768") || 32768;
  const idiv = num(get("FPLLIDIV"), /DIV_(\d+)/, 2);
  const mul = num(get("FPLLMUL"), /MUL_(\d+)/, 20);
  const odiv = num(get("FPLLODIV"), /DIV_(\d+)/, 1);
  const pbdiv = num(get("FPBDIV"), /DIV_(\d+)/, 1);
  const frcdiv = num(get("SYS_CLK_FRCDIV"), /DIV_(\d+)/, 2);
  const errors = [];
  const warnings = [];
  const FRC = 8e6;
  let input = 0;
  let usesPll = false;
  let source = fnosc;
  switch (fnosc) {
    case "PRIPLL":
      input = xtal;
      usesPll = true;
      break;
    case "FRCPLL":
      input = FRC;
      usesPll = true;
      break;
    case "PRI":
      input = xtal;
      break;
    case "FRC":
      input = FRC;
      break;
    case "FRCDIV":
      input = FRC / frcdiv;
      break;
    case "FRCDIV16":
      input = FRC / 16;
      break;
    case "SOSC":
      input = sosc;
      break;
    case "LPRC":
      input = 31250;
      break;
    default:
      input = xtal;
      source = fnosc;
  }
  if ((fnosc === "PRIPLL" || fnosc === "PRI") && poscmod === "OFF") errors.push("L'oscillateur primaire est d\xE9sactiv\xE9 (POSCMOD = OFF) alors que FNOSC l'utilise.");
  let sysclk = input;
  let pllIn;
  if (usesPll) {
    pllIn = input / idiv;
    if (pllIn < 4e6 || pllIn > 5e6) errors.push(`Entr\xE9e de la PLL = ${(pllIn / 1e6).toFixed(3)} MHz : elle doit \xEAtre entre 4 et 5 MHz (r\xE9glez FPLLIDIV).`);
    sysclk = pllIn * mul / odiv;
  }
  if (sysclk > 8e7) errors.push(`SYSCLK = ${(sysclk / 1e6).toFixed(2)} MHz d\xE9passe le maximum de 80 MHz.`);
  const pbclk = sysclk / pbdiv;
  let usbHz;
  if ((get("UPLLEN") || "ON") === "ON") {
    const uidiv = num(get("UPLLIDIV"), /DIV_(\d+)/, 2);
    const uin = xtal / uidiv;
    usbHz = uin * 12;
    if (Math.abs(uin - 4e6) > 1) warnings.push(`USB : l'entr\xE9e de la PLL USB vaut ${(uin / 1e6).toFixed(3)} MHz (4 MHz requis, r\xE9glez UPLLIDIV).`);
  }
  if (poscmod === "XT" && xtal > 1e7) warnings.push("Quartz > 10 MHz : utilisez POSCMOD = HS.");
  if (poscmod === "HS" && xtal < 1e7) warnings.push("Quartz < 10 MHz : POSCMOD = XT est recommand\xE9.");
  return { source, inputHz: input, pllInHz: pllIn, sysclk, pbclk, usbHz, errors, warnings };
}
function derivedClockSymbols(get) {
  const c = computeClock(get);
  const r = {
    SYS_CLK_FREQ: String(Math.round(c.sysclk)),
    SYS_CLK_PBCLK_FREQ: String(Math.round(c.pbclk))
  };
  if (c.usbHz) r.SYS_CLK_UPLL_BEFORE_DIV2_FREQ = String(Math.round(c.usbHz));
  return r;
}
var PRESCALERS_B = [1, 2, 4, 8, 16, 32, 64, 256];
var PRESCALERS_A = [1, 8, 64, 256];
function timerFor(pbclk, targetHz, is32 = false, typeA = false) {
  if (!(targetHz > 0)) return void 0;
  const max = is32 ? 4294967295 : 65535;
  let best;
  for (const ps of typeA ? PRESCALERS_A : PRESCALERS_B) {
    const ticks = pbclk / ps / targetHz;
    const period = Math.round(ticks) - 1;
    if (period < 1 || period > max) continue;
    const actual = pbclk / ps / (period + 1);
    const err = (actual - targetHz) / targetHz * 100;
    if (!best || Math.abs(err) < Math.abs(best.errorPct) - 1e-9 || Math.abs(err) - Math.abs(best.errorPct) < 1e-9 && ps < best.prescale && Math.abs(err) <= Math.abs(best.errorPct)) {
      if (!best || Math.abs(err) < Math.abs(best.errorPct) - 1e-9) best = { prescale: ps, period, actualHz: actual, errorPct: err };
    }
  }
  return best;
}

// src/merge.ts
function lcsHunks(base, other) {
  let pre = 0;
  while (pre < base.length && pre < other.length && base[pre] === other[pre]) pre++;
  let suf = 0;
  while (suf < base.length - pre && suf < other.length - pre && base[base.length - 1 - suf] === other[other.length - 1 - suf]) suf++;
  const a = base.slice(pre, base.length - suf), b = other.slice(pre, other.length - suf);
  const n = a.length, m = b.length;
  const hunks = [];
  if (n === 0 && m === 0) return hunks;
  if (n * m > 25e6) return [{ bs: pre, be: pre + n, lines: b }];
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i2 = n - 1; i2 >= 0; i2--) for (let j2 = m - 1; j2 >= 0; j2--)
    dp[i2][j2] = a[i2] === b[j2] ? dp[i2 + 1][j2 + 1] + 1 : Math.max(dp[i2 + 1][j2], dp[i2][j2 + 1]);
  let i = 0, j = 0;
  let cur = null;
  const flush = () => {
    if (cur) {
      hunks.push(cur);
      cur = null;
    }
  };
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      flush();
      i++;
      j++;
      continue;
    }
    if (!cur) cur = { bs: pre + i, be: pre + i, lines: [] };
    if (j < m && (i >= n || dp[i][j + 1] >= dp[i + 1][j])) {
      cur.lines.push(b[j]);
      j++;
    } else {
      i++;
      cur.be = pre + i;
    }
  }
  flush();
  return hunks;
}
function merge3(base, ours, theirs, eol = "\r\n") {
  if (ours === base) return { text: theirs, conflicts: 0 };
  if (theirs === base || theirs === ours) return { text: ours, conflicts: 0 };
  const B = base.split(/\r?\n/), O = ours.split(/\r?\n/), T = theirs.split(/\r?\n/);
  const all = [...lcsHunks(B, O).map((h) => ({ ...h, side: "o" })), ...lcsHunks(B, T).map((h) => ({ ...h, side: "t" }))].sort((x, y) => x.bs - y.bs || x.be - y.be);
  const out = [];
  let conflicts = 0;
  let pos = 0;
  let i = 0;
  while (i < all.length) {
    const group = [all[i]];
    let start = all[i].bs, end = all[i].be;
    i++;
    while (i < all.length && (all[i].bs < end || all[i].bs === start)) {
      group.push(all[i]);
      end = Math.max(end, all[i].be);
      i++;
    }
    for (; pos < start; pos++) out.push(B[pos]);
    const apply = (hs) => {
      const r = [];
      let p = start;
      for (const h of hs) {
        for (; p < h.bs; p++) r.push(B[p]);
        r.push(...h.lines);
        p = Math.max(p, h.be);
      }
      for (; p < end; p++) r.push(B[p]);
      return r;
    };
    const go = group.filter((h) => h.side === "o"), gt = group.filter((h) => h.side === "t");
    if (!go.length) out.push(...apply(gt));
    else if (!gt.length) out.push(...apply(go));
    else {
      const ro = apply(go), rt = apply(gt);
      if (ro.join("\n") === rt.join("\n")) out.push(...ro);
      else {
        conflicts++;
        out.push("<<<<<<< votre code", ...ro, "=======", ...rt, ">>>>>>> nouvelle g\xE9n\xE9ration (PIC32 Studio)");
      }
    }
    pos = end;
  }
  for (; pos < B.length; pos++) out.push(B[pos]);
  return { text: out.join(eol), conflicts };
}

// src/codegenCore.ts
function harmonyEnv(project) {
  return { harmonyRoot: project.harmonyRoot, device: project.device, dataSheetId: "DS60001156", read: readText };
}
function loadConfig(project) {
  const H = project.harmonyRoot;
  if (!exists(H + "/utilities/mhc/config/harmony.hconfig")) throw new Error(`MPLAB Harmony introuvable dans "${H}". R\xE9glez "pic32studio.harmonyPath".`);
  let text = readText(project.mhcPath);
  if (text === void 0) {
    text = readText(`${H}/bsp/pic32mx_skes/config/default.mhc`) || "";
  }
  const mhc = parseMhc(text);
  const user = new Map(mhc.values);
  const hc = project.hconfigPath;
  const model = new MhcModel(harmonyEnv(project), user, hc ? { path: hc } : void 0);
  const pinXml = readText(`${H}/utilities/mhc/pin_xml/pins/MX_795_L.xml`) || "";
  return { project, model, mhc, original: new Map(mhc.values), pins: parsePinXml(pinXml) };
}
function applyDerived(cfg2) {
  const get = (n) => cfg2.model.get(n);
  const d = { ...derivedPortSymbols(cfg2.pins, get), ...derivedClockSymbols(get) };
  for (const [k, v] of Object.entries(d)) if (cfg2.model.get(k) !== v) cfg2.model.set(k, v);
}
function changedSymbols(cfg2) {
  const ch = /* @__PURE__ */ new Map();
  for (const [k, v] of cfg2.model.user) if (cfg2.original.get(k) !== v) ch.set(k, v);
  return ch;
}
var APP_FILES = /^src\/(app\d*\.[ch]|main\.c)$/;
function generateAndWrite(cfg2, opts = {}) {
  const { project, model } = cfg2;
  applyDerived(cfg2);
  model.set("__dummy__", "");
  model.user.delete("__dummy__");
  const gen = generate(model, { configuration: project.configuration, renderer: opts.renderer });
  const report = { created: [], written: [], merged: [], unchanged: [], keptApp: [], removed: [], keptModified: [], warnings: [...gen.warnings], mhcSaved: false };
  const ts = timestamp();
  const backupDir = `${project.studioDir}/backups/${ts}`;
  let backedUp = false;
  const backup = (rel, content) => {
    writeText(`${backupDir}/${rel}`, content);
    backedUp = true;
  };
  const baseDir = `${project.studioDir}/base`;
  let originalGen;
  const changed = changedSymbols(cfg2);
  const baseFor = (rel, fresh) => {
    const cached = readText(`${baseDir}/${rel}`);
    if (cached !== void 0) return cached;
    if (!changed.size) return fresh;
    if (!originalGen) {
      const m0 = new MhcModel(model.env, new Map(cfg2.original), project.hconfigPath ? { path: project.hconfigPath } : void 0);
      originalGen = generate(m0, { configuration: project.configuration, renderer: opts.renderer });
    }
    return originalGen.files.find((f) => f.path === rel)?.content ?? fresh;
  };
  for (const f of gen.files) {
    const abs = project.abs(f.path);
    const disk = readText(abs);
    if (APP_FILES.test(f.path)) {
      if (disk === void 0) {
        writeText(abs, f.content);
        report.created.push(f.path);
      } else report.keptApp.push(f.path);
      continue;
    }
    if (disk === void 0) {
      writeText(abs, f.content);
      report.created.push(f.path);
    } else if (disk === f.content) report.unchanged.push(f.path);
    else {
      const base = baseFor(f.path, f.content);
      if (disk === base) {
        backup(f.path, disk);
        writeText(abs, f.content);
        report.written.push(f.path);
      } else {
        const m = merge3(base, disk, f.content, disk.includes("\r\n") ? "\r\n" : "\n");
        if (m.text === disk) report.unchanged.push(f.path);
        else {
          backup(f.path, disk);
          writeText(abs, m.text);
          report.merged.push({ path: f.path, conflicts: m.conflicts });
        }
      }
    }
    writeText(`${baseDir}/${f.path}`, f.content);
  }
  const prev = project.readGenCache();
  const now = new Set(gen.files.map((f) => f.path));
  if (prev) for (const rel of prev.generated) {
    if (now.has(rel) || APP_FILES.test(rel)) continue;
    const abs = project.abs(rel);
    const disk = readText(abs);
    if (disk === void 0) continue;
    const base = readText(`${baseDir}/${rel}`);
    if (base === void 0 || base === disk) {
      backup(rel, disk);
      fs3.rmSync(abs, { force: true });
      fs3.rmSync(`${baseDir}/${rel}`, { force: true });
      report.removed.push(rel);
    } else report.keptModified.push(rel);
  }
  if (opts.saveMhc !== false) {
    const ch = changedSymbols(cfg2);
    if (ch.size || !exists(project.mhcPath)) {
      const old = readText(project.mhcPath);
      if (old !== void 0) backup(project.rel(project.mhcPath), old);
      const isBool = (n) => model.ev.isBool(n);
      const isNum = (n) => (model.db.symbols.get(n) || []).some((d) => d.type === "int" || d.type === "hex");
      writeText(project.mhcPath, writeMhc(cfg2.mhc, ch, isBool, isNum));
      cfg2.mhc = parseMhc(readText(project.mhcPath));
      cfg2.original = new Map(model.user);
      report.mhcSaved = true;
    }
  }
  const cache = {
    generated: gen.files.map((f) => f.path),
    harmonySources: gen.harmonySources,
    includeDirs: gen.includeDirs,
    libraries: gen.libraries
  };
  project.writeGenCache(cache);
  if (backedUp) report.backupDir = backupDir;
  return { report, gen };
}

// src/configModel.ts
var PAGES = [
  { id: "tmr", title: "Timers", icon: "clock", path: ["Harmony Framework Configuration", "Drivers", "Timer"] },
  { id: "oc", title: "Output Compare / PWM", icon: "pulse", path: ["Harmony Framework Configuration", "Drivers", "OC"] },
  { id: "ic", title: "Input Capture", icon: "record", path: ["Harmony Framework Configuration", "Drivers", "IC"] },
  { id: "adc", title: "ADC (driver Harmony)", icon: "graph", path: ["Harmony Framework Configuration", "Drivers", "ADC"] },
  { id: "usart", title: "UART / USART", icon: "arrow-swap", path: ["Harmony Framework Configuration", "Drivers", "USART"] },
  { id: "spi", title: "SPI", icon: "git-compare", path: ["Harmony Framework Configuration", "Drivers", "SPI"] },
  { id: "i2c", title: "I2C", icon: "link", path: ["Harmony Framework Configuration", "Drivers", "I2C"] },
  { id: "sys", title: "Services syst\xE8me", icon: "server", path: ["Harmony Framework Configuration", "System Services"] },
  { id: "devcfg", title: "Bits de configuration", icon: "settings", path: ["Device & Project Configuration", "$DEVICE Device Configuration"] },
  { id: "bsp", title: "BSP", icon: "circuit-board", path: ["BSP Configuration"] },
  { id: "all", title: "Tous les r\xE9glages", icon: "list-tree", path: [] }
];
var instOf = (name) => {
  const m = /_IDX(\d+)(?:_|$)|_INST(?:ANCE)?_?(\d+)$|_IDX_(\d+)$|INSTANCE(\d+)$/.exec(name);
  if (!m) return void 0;
  return Number(m[1] ?? m[2] ?? m[3] ?? m[4]);
};
function findMenu(items, title) {
  const res = [];
  const walk = (its) => {
    for (const it of its) {
      if (it.k === "menu") {
        if (it.title === title) res.push(it.items);
        else walk(it.items);
      } else if (it.k === "ifblock" || it.k === "choice") walk(it.items);
    }
  };
  walk(items);
  return res;
}
function exportPage(cfg2, path5, filter) {
  const { model } = cfg2;
  const ev = model.ev;
  const db = model.db;
  let roots = [db.root];
  for (const t of path5) roots = roots.flatMap((r) => findMenu(r, t)).slice(0, 1);
  const f = filter?.toLowerCase();
  const menuVisible = (m) => m.depends.every((d) => ev.test(d)) && m.ctx.every((d) => ev.test(d));
  const conv = (its, seen2) => {
    const out = [];
    for (const it of its) {
      if (it.k === "ifblock") {
        if (ev.test(it.cond)) out.push(...conv(it.items, seen2));
      } else if (it.k === "choice") {
        if (it.depends.every((d) => ev.test(d)) && it.ctx.every((d) => ev.test(d))) out.push(...conv(it.items, seen2));
      } else if (it.k === "menu") {
        if (!menuVisible(it) || /RTOS Configuration|_OLD_STATIC|BACKWARD_COMPATIBILITY/.test(it.title)) continue;
        const ch = conv(it.items, seen2);
        if (ch.length) out.push({ k: "menu", title: it.title.replace("$DEVICE", model.env.device), children: ch });
      } else if (it.k === "comment") {
        if (!f && it.depends.every((d) => ev.test(d)) && it.ctx.every((d) => ev.test(d))) out.push({ k: "comment", text: it.text });
      } else if (it.k === "config") {
        const c = it;
        if (!c.prompt || seen2.has(c.name) || !ev.depsOk(c)) continue;
        if (f && !(c.name.toLowerCase().includes(f) || c.prompt.toLowerCase().includes(f))) continue;
        seen2.add(c.name);
        out.push(uiConfig(cfg2, c));
      }
    }
    return out;
  };
  const seen = /* @__PURE__ */ new Set();
  return roots.flatMap((r) => conv(r, seen));
}
function uiConfig(cfg2, c) {
  const { model } = cfg2;
  const ev = model.ev;
  const db = model.db;
  const u = {
    k: "config",
    name: c.name,
    prompt: c.prompt || c.name,
    type: c.type || "string",
    value: ev.value(c.name),
    isDefault: !model.user.has(c.name),
    help: c.help,
    inst: instOf(c.name)
  };
  if (c.range) {
    const parts = c.range.trim().split(/\s+/);
    if (parts.length === 1 && db.enums.has(parts[0])) u.options = db.enums.get(parts[0]);
    else if (parts.length >= 2) {
      const val = (s) => /^-?\d+$/.test(s) ? Number(s) : /^0x/i.test(s) ? parseInt(s, 16) : Number(ev.value(s));
      u.min = val(parts[0]);
      u.max = val(parts[1]);
    }
  }
  return u;
}
function lookupConfig(cfg2, name) {
  const defs = cfg2.model.db.symbols.get(name);
  const d = defs?.find((x) => x.prompt) || defs?.[0];
  return d ? uiConfig(cfg2, d) : void 0;
}
var CLOCK_SYMS = ["FNOSC", "POSCMOD", "FPLLIDIV", "FPLLMUL", "FPLLODIV", "FPBDIV", "UPLLIDIV", "UPLLEN", "FSOSCEN", "IESO", "FCKSM", "OSCIOFNC", "FWDTEN", "WDTPS", "DEBUG", "ICESEL"];
function clockData(cfg2) {
  const get = (n) => cfg2.model.get(n);
  const syms = {};
  for (const s of CLOCK_SYMS) syms[s] = { value: get(s), options: cfg2.model.db.enums.get("DEVCFG_" + s) || [] };
  return { syms, xtal: get("SYS_CLK_CONFIG_PRIMARY_XTAL"), clock: computeClock(get) };
}
function activeFunctions(cfg2) {
  const get = (n) => cfg2.model.get(n);
  const on = (n) => get(n) === "y";
  const act = /* @__PURE__ */ new Map();
  const idx = (prefix, max = 12) => Array.from({ length: max }, (_, i) => i);
  if (on("USE_DRV_OC")) {
    for (const i of idx("OC", 5)) if (on(`DRV_OC_INST_IDX${i}`)) {
      const id = /OC_ID_(\d+)/.exec(get(`DRV_OC_PERIPHERAL_ID_IDX${i}`))?.[1];
      if (id) act.set("OC" + id, `Output Compare ${id} (driver OC${i})`);
    }
  }
  if (on("USE_DRV_USART")) {
    for (const i of idx("U", 6)) if (on(`DRV_USART_INST_IDX${i}`)) {
      const id = /USART_ID_(\d+)/.exec(get(`DRV_USART_PERIPHERAL_ID_IDX${i}`))?.[1];
      if (id) {
        act.set(`U${id}TX`, `UART${id} TX`);
        act.set(`U${id}RX`, `UART${id} RX`);
        const hs = get(`DRV_USART_HANDSHAKE_MODE_IDX${i}`);
        if (/FLOW_CONTROL/.test(hs)) {
          act.set(`U${id}RTS`, `UART${id} RTS`);
          act.set(`U${id}CTS`, `UART${id} CTS`);
        }
      }
    }
  }
  if (on("USE_DRV_SPI")) {
    for (const i of idx("S", 6)) if (on(`DRV_SPI_IDX${i}`) || on(`DRV_SPI_INST_IDX${i}`)) {
      const id = /SPI_ID_(\d+)/.exec(get(`DRV_SPI_SPI_ID_IDX${i}`) || get(`DRV_SPI_PERIPHERAL_ID_IDX${i}`))?.[1];
      if (id) for (const f of ["SDO", "SDI", "SCK"]) act.set(`${f}${id}`, `SPI${id} ${f}`);
    }
  }
  if (on("USE_DRV_I2C")) {
    for (const i of idx("I", 5)) if (on(`DRV_I2C_INST_IDX${i}`)) {
      const id = /I2C_ID_(\d+)/.exec(get(`DRV_I2C_PERIPHERAL_ID_IDX${i}`))?.[1];
      if (id) {
        act.set(`SDA${id}`, `I2C${id} SDA`);
        act.set(`SCL${id}`, `I2C${id} SCL`);
      }
    }
  }
  if (on("USE_DRV_IC")) {
    for (const i of idx("IC", 5)) if (on(`DRV_IC_INST_IDX${i}`)) {
      const id = /IC_ID_(\d+)/.exec(get(`DRV_IC_PERIPHERAL_ID_IDX${i}`))?.[1];
      if (id) act.set("IC" + id, `Input Capture ${id}`);
    }
  }
  if (on("USE_DRV_TMR")) {
    for (const i of idx("T", 12)) if (on(`DRV_TMR_INST_${i}`)) {
      const id = /TMR_ID_(\d+)/.exec(get(`DRV_TMR_PERIPHERAL_ID_IDX${i}`))?.[1];
      const cs = Object.keys(Object.fromEntries(cfg2.model.user)).find((k) => new RegExp(`^DRV_TMR_CLOCK_SOURCE_\\d_IDX${i}$`).test(k));
      if (id && cs && /EXTERNAL/.test(get(cs))) act.set(`T${id}CK`, `Horloge externe Timer${id}`);
    }
  }
  if ((get("POSCMOD") || "XT") !== "OFF") {
    act.set("OSC1", "Quartz primaire");
    act.set("OSC2", "Quartz primaire");
  }
  if (get("FSOSCEN") === "ON") {
    act.set("SOSCI", "Quartz secondaire");
    act.set("SOSCO", "Quartz secondaire");
  }
  return act;
}
function pinsData(cfg2) {
  const get = (n) => cfg2.model.get(n);
  const act = activeFunctions(cfg2);
  const warnings = [];
  const pins = cfg2.pins.map((p) => {
    const st = p.port ? readPinState(get, p) : void 0;
    const active = p.functions.filter((f) => act.has(f)).map((f) => ({ f, desc: act.get(f) }));
    if (active.length > 1) warnings.push(`Broche ${p.num} (${p.name}) : conflit entre ${active.map((a) => a.f).join(" et ")}.`);
    if (st && active.some((a) => /RX$|SDI|^IC\d|CK$/.test(a.f)) && st.dir === "Out") warnings.push(`Broche ${p.num} (${p.name}) : ${active.map((a) => a.f).join("/")} est une entr\xE9e mais la broche est configur\xE9e en sortie.`);
    if (st && st.mode === "ANALOG" && st.dir === "Out") warnings.push(`Broche ${p.num} (${p.name}) : sortie configur\xE9e en mode analogique.`);
    return { ...p, state: st, active };
  });
  return { pins, warnings };
}
function summary(cfg2) {
  const get = (n) => cfg2.model.get(n);
  const c = computeClock(get);
  const mods = [];
  const count = (prefix, re) => [...Array(12).keys()].filter((i) => get(prefix.replace("#", String(i))) === "y").length;
  if (get("USE_DRV_TMR") === "y") mods.push({ name: "Timers", detail: `${count("DRV_TMR_INST_#", /./)} instance(s), mode ${get("DRV_TMR_DRIVER_MODE")}` });
  if (get("USE_DRV_OC") === "y") mods.push({ name: "Output Compare", detail: `${get("DRV_OC_INSTANCES_NUMBER")} instance(s)` });
  if (get("USE_DRV_IC") === "y") mods.push({ name: "Input Capture", detail: `${get("DRV_IC_INSTANCES_NUMBER")} instance(s)` });
  if (get("USE_DRV_ADC") === "y") mods.push({ name: "ADC", detail: `mode ${get("DRV_ADC_DRIVER_MODE")}` });
  if (get("USE_DRV_USART") === "y") mods.push({ name: "USART", detail: `${get("DRV_USART_INSTANCES_NUMBER")} instance(s), mode ${get("DRV_USART_DRIVER_MODE")}` });
  if (get("USE_DRV_SPI") === "y") mods.push({ name: "SPI", detail: `${get("DRV_SPI_INSTANCES_NUMBER")} instance(s)` });
  if (get("USE_DRV_I2C") === "y") mods.push({ name: "I2C", detail: `${get("DRV_I2C_INSTANCES_NUMBER")} instance(s)` });
  if (get("USE_BSP") === "y") mods.push({ name: "BSP", detail: get("BSP_PIC32MX_SKES") === "y" ? "PIC32MX Starter Kit ETML-ES" : "autre" });
  const pd = pinsData(cfg2);
  const changed = [...cfg2.model.user].filter(([k, v]) => cfg2.original.get(k) !== v).map(([k, v]) => ({ name: k, from: cfg2.original.get(k) ?? "", to: v }));
  return { project: cfg2.project.name, device: cfg2.project.device, harmony: cfg2.project.harmonyRoot, clock: c, modules: mods, warnings: [...c.errors, ...c.warnings, ...pd.warnings], changed };
}
function interruptsData(cfg2) {
  const rows = [];
  const ev = cfg2.model.ev;
  const all = [...cfg2.model.db.symbols.values()].flat().filter((d) => d.prompt && /PRIORITY|INT_PRIO/.test(d.name) && !/SUB_?PRIORITY|SUBPRIO/.test(d.name) && ev.depsOk(d));
  const seen = /* @__PURE__ */ new Set();
  for (const d of all) {
    if (seen.has(d.name)) continue;
    seen.add(d.name);
    const subName = [d.name.replace("PRIORITY", "SUB_PRIORITY"), d.name.replace("PRIORITY", "SUBPRIORITY"), d.name.replace("PRIO", "SUBPRIO")].find((n) => n !== d.name && cfg2.model.db.symbols.has(n));
    const sub = subName ? cfg2.model.db.symbols.get(subName).find((x) => x.prompt) : void 0;
    const group = /^DRV_([A-Z0-9]+)_/.exec(d.name)?.[1] || /^SYS_([A-Z0-9]+)_/.exec(d.name)?.[1] || d.name.split("_")[0];
    const inst = instOf(d.name);
    let label = group + (inst !== void 0 ? ` ${inst}` : "");
    const pid = inst !== void 0 ? ev.value(`DRV_${group}_PERIPHERAL_ID_IDX${inst}`) : "";
    if (pid) label += ` (${pid})`;
    if (/XMIT|_TX_/.test(d.name)) label += " \u2013 \xE9mission";
    else if (/RCV|_RX_|RECEIVE/.test(d.name)) label += " \u2013 r\xE9ception";
    else if (/_ERR_|ERROR/.test(d.name)) label += " \u2013 erreur";
    rows.push({ group, label, prio: uiConfig(cfg2, d), sub: sub ? uiConfig(cfg2, sub) : void 0 });
  }
  return rows;
}

// src/panelCore.ts
var PanelCore = class {
  constructor(cfg2, host) {
    this.cfg = cfg2;
    this.host = host;
  }
  cfg;
  host;
  page = "home";
  filter = "";
  get dirty() {
    return [...this.cfg.model.user].some(([k, v]) => this.cfg.original.get(k) !== v);
  }
  state() {
    applyDerived(this.cfg);
    const cfg2 = this.cfg;
    const sum = summary(cfg2);
    let data = {};
    switch (this.page) {
      case "home":
        break;
      case "clock":
        data = clockData(cfg2);
        break;
      case "pins":
        data = pinsData(cfg2);
        break;
      case "int":
        data = { rows: interruptsData(cfg2) };
        break;
      default: {
        const pg = PAGES.find((p) => p.id === this.page);
        if (pg) data = { nodes: exportPage(cfg2, pg.path, this.filter || void 0) };
        data.pbclk = sum.clock.pbclk;
        if (this.page === "oc") data.timers = this.timerTable();
      }
    }
    return { type: "state", page: this.page, dirty: this.dirty, summary: sum, pages: PAGES.map((p) => ({ id: p.id, title: p.title, icon: p.icon })), data };
  }
  refresh() {
    this.host.post(this.state());
  }
  timerTable() {
    const g = (n) => this.cfg.model.get(n);
    const t = {};
    for (let i = 0; i < 12; i++) if (g(`DRV_TMR_INST_${i}`) === "y") {
      const id = /TMR_ID_(\d+)/.exec(g(`DRV_TMR_PERIPHERAL_ID_IDX${i}`))?.[1];
      if (id) t["TMR" + id] = { period: Number(g(`DRV_TMR_PERIOD_IDX${i}`)) || 0, prescale: Number(/(\d+)$/.exec(g(`DRV_TMR_PRESCALE_IDX${i}`))?.[1] || 1) };
    }
    return t;
  }
  set(name, value) {
    const v = value === true ? "y" : value === false ? "n" : String(value);
    this.cfg.model.set(name, v);
  }
  async onMessage(m) {
    switch (m.type) {
      case "ready":
        break;
      case "page":
        this.page = m.page;
        this.filter = "";
        break;
      case "filter":
        this.filter = m.text || "";
        break;
      case "set":
        this.set(m.name, m.value);
        break;
      case "setMany":
        for (const [k, v] of Object.entries(m.values)) this.set(k, v);
        break;
      case "setPin": {
        const p = this.cfg.pins.find((x) => x.num === m.num);
        if (p) for (const [k, v] of Object.entries(pinStateToSymbols(p, m.state))) this.set(k, v);
        break;
      }
      case "timerCalc": {
        const r = timerFor(m.pbclk, Number(m.hz), !!m.is32, !!m.typeA);
        if (!r) {
          this.host.warn("Fr\xE9quence impossible \xE0 atteindre avec ce timer (essayez le mode 32 bits ou une autre fr\xE9quence).");
          break;
        }
        this.set(`DRV_TMR_PRESCALE_IDX${m.inst}`, `TMR_PRESCALE_VALUE_${r.prescale}`);
        this.set(`DRV_TMR_PERIOD_IDX${m.inst}`, String(r.period));
        if (Math.abs(r.errorPct) > 0.01) this.host.warn(`Fr\xE9quence obtenue : ${r.actualHz.toFixed(3)} Hz (erreur ${r.errorPct.toFixed(3)} %).`);
        break;
      }
      case "revert":
        if (this.dirty && !await this.host.confirm("Annuler toutes les modifications non g\xE9n\xE9r\xE9es ?", "Annuler les modifications")) break;
        this.cfg = loadConfig(this.cfg.project);
        break;
      case "generate":
        await this.host.generate(this.cfg);
        break;
      case "help": {
        const c = lookupConfig(this.cfg, m.name);
        if (c) this.host.info(`${c.prompt} (${c.name})`, c.help || "Pas d\u2019aide disponible pour ce r\xE9glage.");
        return;
      }
      case "openFile":
        this.host.openFile(this.cfg.project.abs(m.path));
        return;
    }
    this.refresh();
  }
  reloadFromDisk() {
    if (!this.dirty) {
      this.cfg = loadConfig(this.cfg.project);
      this.refresh();
    }
  }
};

// test/uiserver.ts
var fw = process.argv[2];
var port = Number(process.argv[3] || 8765);
var cfg = loadConfig(new Pic32Project(fw));
var outbox = [];
var core = new PanelCore(cfg, {
  post: (m) => outbox.push(m),
  confirm: async () => true,
  info: (t, d) => console.log("INFO", t, d),
  warn: (m) => console.log("WARN", m),
  generate: async (c) => {
    const r = generateAndWrite(c);
    console.log("GEN", JSON.stringify({ w: r.report.written, m: r.report.merged, c: r.report.created }));
  },
  openFile: () => {
  }
});
var theme = fs4.readFileSync(path4.join(__dirname, "..", "test", "theme.css"), "utf8");
http.createServer(async (req, res) => {
  if (req.url === "/msg") {
    let body = "";
    req.on("data", (d) => body += d);
    await new Promise((r) => req.on("end", r));
    outbox = [];
    await core.onMessage(JSON.parse(body));
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(outbox));
    return;
  }
  if (req.url.startsWith("/media/")) {
    res.end(fs4.readFileSync(path4.join(__dirname, "..", req.url)));
    return;
  }
  res.setHeader("content-type", "text/html; charset=utf-8");
  res.end(`<!DOCTYPE html><html><head><meta charset="utf-8"><style>${theme}</style><link rel="stylesheet" href="/media/configurator.css"></head><body><div id="app"></div>
<script>window.__mockPost = async (m) => { const r = await fetch('/msg', { method: 'POST', body: JSON.stringify(m) }); for (const x of await r.json()) window.postMessage(x, '*'); };</script>
<script src="/media/configurator.js"></script></body></html>`);
}).listen(port, () => console.log("listening", port));
