/* Lecture (et mise à jour prudente) d'un projet MPLAB X : nbproject/configurations.xml */
import * as path from 'path';
import { readText, writeText, posix } from './util';

export interface MplabProject {
  xDir: string;                 // .../firmware/Nom.X
  name: string;                 // Nom
  device: string;
  toolchainVersion?: string;
  dfpVersion?: string;
  items: { path: string; folder: string }[];    // itemPath (absolus) + dossier logique racine
  includeDirs: string[];        // C32 extra-include-directories (absolus)
  defines: string[];            // C32 preprocessor-macros
  optimization: string;         // C32 optimization-level
  linkerLibs: string[];         // absolus
  heapSize: string;
  stackSize: string;
  ldExtra: string;
  ccExtra: string;
  programmer?: string;
}

function prop(section: string, key: string): string | undefined {
  const m = new RegExp(`<property\\s+key="${key}"\\s+value="([^"]*)"`, 's').exec(section);
  return m ? decodeXml(m[1]) : undefined;
}
function section(xml: string, tag: string): string {
  const m = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(xml);
  return m ? m[1] : '';
}
const decodeXml = (s: string) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

export function readMplabProject(xDir: string): MplabProject | undefined {
  const xml = readText(path.join(xDir, 'nbproject', 'configurations.xml'));
  if (!xml) return undefined;
  const abs = (p: string) => posix(path.resolve(xDir, p.replace(/\\/g, '/')));
  const items: { path: string; folder: string }[] = [];
  // dossiers logiques de premier niveau
  const rootFolders = ['HeaderFiles', 'LinkerScript', 'SourceFiles', 'ExternalFiles'];
  for (const f of rootFolders) {
    const start = xml.indexOf(`<logicalFolder name="${f}"`);
    if (start < 0) continue;
    const end = folderEnd(xml, start);
    const body = xml.slice(start, end);
    for (const im of body.matchAll(/<itemPath>([^<]+)<\/itemPath>/g)) items.push({ path: abs(decodeXml(im[1])), folder: f });
  }
  const c32 = section(xml, 'C32');
  const ld = section(xml, 'C32-LD');
  const inc = (prop(c32, 'extra-include-directories') || '').split(';').filter(Boolean).map(abs);
  const defs = (prop(c32, 'preprocessor-macros') || '').split(';').map(s => s.trim()).filter(Boolean);
  const libs = Array.from(xml.matchAll(/<linkerLibFileItem>([^<]+)<\/linkerLibFileItem>/g), m => abs(decodeXml(m[1])));
  const dev = /<targetDevice>([^<]+)<\/targetDevice>/.exec(xml)?.[1] || 'PIC32MX795F512L';
  const tv = /<languageToolchainVersion>([^<]+)<\/languageToolchainVersion>/.exec(xml)?.[1];
  const dfp = /<pack name="PIC32MX_DFP"[^>]*version="([^"]+)"/.exec(xml)?.[1];
  const pt = (/<platformTool>([^<]*)<\/platformTool>/.exec(xml)?.[1] || '').toLowerCase();
  const fromPt = /snap/.test(pt) ? 'SNAP' : /pk3|pickit3/.test(pt) ? 'PK3' : /pk4|pickit4/.test(pt) ? 'PK4' : /pk5|pickit5/.test(pt) ? 'PK5' : /pkob/.test(pt) ? 'PKOB' : /icd3/.test(pt) ? 'ICD3' : /icd4/.test(pt) ? 'ICD4' : /icd5/.test(pt) ? 'ICD5' : /realice|rice/.test(pt) ? 'RICE' : undefined;
  const prog = fromPt ? undefined : /<(PICkit3|PICkit4|ICD3|ICD4|PICkit5|ICD5|Snap|RealICE)[A-Za-z]*PlatformTool>/.exec(xml)?.[1];
  return {
    xDir: posix(xDir), name: path.basename(xDir).replace(/\.X$/i, ''), device: dev, toolchainVersion: tv, dfpVersion: dfp,
    items, includeDirs: inc, defines: defs, optimization: prop(c32, 'optimization-level') || '', linkerLibs: libs,
    heapSize: prop(ld, 'heap-size') || '0', stackSize: prop(ld, 'stack-size') || '',
    ldExtra: prop(ld, 'oXC32ld-extra-opts') || '', ccExtra: prop(c32, 'oXC32gcc-extra-opts') || '',
    programmer: fromPt || (prog ? ({ PICkit3: 'PK3', PICkit4: 'PK4', PICkit5: 'PK5', ICD3: 'ICD3', ICD4: 'ICD4', ICD5: 'ICD5', Snap: 'SNAP', RealICE: 'RICE' } as any)[prog] : undefined),
  };
}

/**
 * Ajoute dans configurations.xml les fichiers sources manquants (ex. nouveaux drivers générés),
 * pour que le projet reste utilisable dans MPLAB X (débogage). Ne supprime jamais rien.
 */
function folderEnd(xml: string, start: number): number {
  const re = /<logicalFolder\b|<\/logicalFolder>/g; re.lastIndex = start; let depth = 0; let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) { if (m[0] === '</logicalFolder>') { if (--depth === 0) return m.index; } else depth++; }
  return xml.length;
}

export function addMissingItems(xDir: string, files: { abs: string; header: boolean }[]): number {
  const p = path.join(xDir, 'nbproject', 'configurations.xml');
  let xml = readText(p);
  if (!xml) return 0;
  const proj = readMplabProject(xDir);
  if (!proj) return 0;
  const have = new Set(proj.items.map(i => i.path.toLowerCase()));
  const missing = files.filter(f => !have.has(posix(f.abs).toLowerCase()));
  if (!missing.length) return 0;
  const eol = xml.includes('\r\n') ? '\r\n' : '\n';
  for (const kind of ['SourceFiles', 'HeaderFiles']) {
    const list = missing.filter(f => (kind === 'HeaderFiles') === f.header);
    if (!list.length) continue;
    const at = xml.indexOf(`<logicalFolder name="${kind}"`);
    if (at < 0) continue;
    const close: number = xml!.indexOf('>', at) + 1;
    const end = folderEnd(xml, at);
    const ind = '      ';
    const items = list.map(f => `${ind}  <itemPath>${posix(path.relative(xDir, f.abs))}</itemPath>`).join(eol);
    const sub = xml.indexOf('<logicalFolder name="pic32studio"', at);
    if (sub > 0 && sub < end) {
      const insertAt: number = xml!.indexOf('>', sub) + 1;
      xml = xml.slice(0, insertAt) + eol + items + xml.slice(insertAt);
    } else {
      xml = xml.slice(0, close) + `${eol}${ind}<logicalFolder name="pic32studio" displayName="pic32studio" projectFiles="true">${eol}${items}${eol}${ind}</logicalFolder>` + xml.slice(close);
    }
  }
  writeText(p, xml);
  return missing.length;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const PT: Record<string, string> = { PK3: 'PICkit3PlatformTool', PK4: 'pk4hybrid', PK5: 'pk5', ICD3: 'ICD3PlatformTool', ICD4: 'icd4', ICD5: 'icd5', SNAP: 'snap', PKOB: 'PKOBSKDEPlatformTool', RICE: 'RealICEPlatformTool' };

/** Crée un projet MPLAB X minimal (Nom.X) pour pouvoir déboguer le projet dans MPLAB X. */
export function createMplabProject(fwDir: string, name: string, o: {
  device: string; sources: string[]; headers: string[]; includeDirs: string[]; libs: string[]; xc32Version?: string; dfpVersion?: string; programmer?: string;
}): string {
  const xDir = path.join(fwDir, `${name}.X`);
  const rel = (p: string) => posix(path.relative(xDir, p));
  const items = (l: string[]) => l.map(f => `      <itemPath>${esc(rel(f))}</itemPath>`).join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<configurationDescriptor version="65">
  <logicalFolder name="root" displayName="root" projectFiles="true">
    <logicalFolder name="HeaderFiles" displayName="Header Files" projectFiles="true">
${items(o.headers)}
    </logicalFolder>
    <logicalFolder name="LinkerScript" displayName="Linker Files" projectFiles="true">
    </logicalFolder>
    <logicalFolder name="SourceFiles" displayName="Source Files" projectFiles="true">
${items(o.sources)}
    </logicalFolder>
    <logicalFolder name="ExternalFiles" displayName="Important Files" projectFiles="false">
      <itemPath>Makefile</itemPath>
    </logicalFolder>
  </logicalFolder>
  <sourceRootList>
    <Elem>../src</Elem>
  </sourceRootList>
  <projectmakefile>Makefile</projectmakefile>
  <confs>
    <conf name="default" type="2">
      <toolsSet>
        <developmentServer>localhost</developmentServer>
        <targetDevice>${esc(o.device)}</targetDevice>
        <targetHeader></targetHeader>
        <targetPluginBoard></targetPluginBoard>
        <platformTool>${esc(PT[o.programmer || ''] || 'noID')}</platformTool>
        <languageToolchain>XC32</languageToolchain>
        <languageToolchainVersion>${esc((o.xc32Version || '2.50').replace(/^v/, ''))}</languageToolchainVersion>
        <platform>3</platform>
      </toolsSet>
${o.dfpVersion ? `      <packs>\n        <pack name="PIC32MX_DFP" vendor="Microchip" version="${esc(o.dfpVersion)}"/>\n      </packs>\n` : ''}      <compileType>
        <linkerTool>
          <linkerLibItems>
${o.libs.map(l => `            <linkerLibFileItem>${esc(rel(l))}</linkerLibFileItem>`).join('\n')}
          </linkerLibItems>
        </linkerTool>
        <archiverTool>
        </archiverTool>
        <loading>
          <useAlternateLoadableFile>false</useAlternateLoadableFile>
          <parseOnProdLoad>false</parseOnProdLoad>
          <alternateLoadableFile></alternateLoadableFile>
        </loading>
      </compileType>
      <C32>
        <property key="enable-symbols" value="true"/>
        <property key="extra-include-directories" value="${esc(o.includeDirs.map(rel).join(';'))}"/>
        <property key="isolate-each-function" value="true"/>
        <property key="optimization-level" value=""/>
        <property key="preprocessor-macros" value=""/>
      </C32>
      <C32-LD>
        <property key="heap-size" value="0"/>
        <property key="remove-unused-sections" value="true"/>
      </C32-LD>
    </conf>
  </confs>
</configurationDescriptor>
`;
  const uuid = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
  const proj = `<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://www.netbeans.org/ns/project/1">
    <type>com.microchip.mplab.nbide.embedded.makeproject</type>
    <configuration>
        <Harmony xmlns="Harmony" MHC="true"/>
        <data xmlns="http://www.netbeans.org/ns/make-project/1">
            <name>${esc(name)}</name>
            <creation-uuid>${uuid}</creation-uuid>
            <make-project-type>0</make-project-type>
            <c-extensions>c</c-extensions>
            <cpp-extensions/>
            <header-extensions>h</header-extensions>
            <asminc-extensions/>
            <sourceEncoding>ISO-8859-1</sourceEncoding>
            <make-dep-projects/>
            <sourceRootList>
                <sourceRootElem>../src</sourceRootElem>
            </sourceRootList>
            <confList>
                <confElem>
                    <name>default</name>
                    <type>2</type>
                </confElem>
            </confList>
            <formatting>
                <project-formatting-style>false</project-formatting-style>
            </formatting>
        </data>
    </configuration>
</project>
`;
  const mk = ['# Makefile généré par PIC32 Studio (même structure que MPLAB X)', 'MKDIR=mkdir', 'CP=cp', 'CCADMIN=CCadmin', 'RANLIB=ranlib',
    'build: .build-post', '.build-pre:', '.build-post: .build-impl', 'clean: .clean-post', '.clean-pre:', '.clean-post: .clean-impl',
    'clobber: .clobber-post', '.clobber-pre:', '.clobber-post: .clobber-impl', 'all: .all-post', '.all-pre:', '.all-post: .all-impl',
    'help: .help-post', '.help-pre:', '.help-post: .help-impl', 'include nbproject/Makefile-impl.mk', 'include nbproject/Makefile-variables.mk', ''].join('\n');
  const crlf = (t: string) => t.replace(/\r?\n/g, '\r\n');
  writeText(path.join(xDir, 'nbproject', 'configurations.xml'), crlf(xml));
  writeText(path.join(xDir, 'nbproject', 'project.xml'), crlf(proj));
  writeText(path.join(xDir, 'Makefile'), mk);
  return posix(xDir);
}
