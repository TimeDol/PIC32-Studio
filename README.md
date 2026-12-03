# PIC32 Studio

Extension VS Code qui remplace MPLAB X + Harmony (MHC) pour les TP de **PIC32MX795F512L** de l'ETML-ES : configurateur graphique, génération de code, compilation XC32 et programmation de la carte.

## Ce que fait l'extension

- **Configurateur graphique** (équivalent de MHC) : horloge, broches (schéma du boîtier TQFP-100), timers, Output Compare/PWM, Input Capture, ADC, UART, SPI, I2C, interruptions, bits de configuration, BSP, et tous les réglages Harmony (avec recherche).
  - Calculateur de timer : vous donnez une fréquence ou une période, il choisit le prescaler et la période.
  - Calcul du rapport cyclique et de la fréquence PWM pour chaque Output Compare.
  - Vérifications : PLL hors plage, SYSCLK > 80 MHz, broche utilisée par deux périphériques, entrée de périphérique configurée en sortie…
- **Génération du code identique à MHC.** Le générateur lit directement les fichiers de MPLAB Harmony v2.06 (`.hconfig` et templates FreeMarker). Sur TP0_LedAd et TP1_TimerPwm, les fichiers générés sont identiques octet par octet à ceux de MPLAB X. La configuration est enregistrée dans le même `default.mhc` : le projet reste ouvrable dans MPLAB X.
- **Votre code est protégé** :
  - `app.c`, `app.h` et `main.c` ne sont jamais écrasés.
  - Le code ajouté dans les fonctions d'interruption (`system_interrupt.c`) est conservé : une fusion à trois voies, comme avec git, est faite à chaque génération.
  - Avant d'être remplacé, chaque fichier est copié dans `firmware/.pic32studio/backups/<date>/`. Aucun fichier n'est supprimé sans sauvegarde.
- **Le BSP de l'école** (`bsp/pic32mx_skes` : `bsp.c`, `Mc32DriverLcd.c`, `Mc32Delays.c`…) est utilisé directement depuis le dossier Harmony. Il n'y a plus de BSP qui « disparaît ».
- **Compilation XC32 incrémentale et parallèle**, avec les mêmes options que le Makefile de MPLAB X. Les erreurs apparaissent dans l'onglet « Problèmes » et sont soulignées dans le code. L'occupation de la Flash et de la RAM s'affiche dans la barre d'état.
- **Programmation de la carte** avec MPLAB IPE en ligne de commande (`ipecmd`). Programmateurs gérés : PICkit 3/4/5, ICD 3/4/5, Snap, Real ICE, PKOB.
- **IntelliSense** configuré automatiquement : chemins XC32, Harmony, BSP et DFP.
- **Projet MPLAB X tenu à jour** : les nouveaux fichiers de drivers sont ajoutés à `nbproject/configurations.xml`, pour pouvoir encore déboguer pas à pas dans MPLAB X.

## Installation

1. Il vous faut sur le PC, comme pour le cours :
   - MPLAB Harmony v2.06 dans `C:\microchip\harmony\v2_06`, avec le BSP de l'école ;
   - XC32 (v2.50) ;
   - MPLAB X (pour `ipecmd`, les packs DFP et Java). MPLAB X n'a pas besoin d'être lancé.
2. Dans VS Code : **Extensions → … → Installer depuis un VSIX…** et choisissez `pic32-studio-1.0.0.vsix`.
3. Installez aussi l'extension **C/C++** de Microsoft (pour l'autocomplétion).

## Utilisation

1. **Fichier → Ouvrir un dossier…** et ouvrez le dossier d'un TP, par exemple `C:\microchip\harmony\v2_06\apps\MINF\TP\TP1_TimerPwm`.
2. L'icône « PIC32 Studio » apparaît dans la barre latérale. La barre d'état affiche le projet, **Compiler** et **Programmer**.
3. Acceptez le réglage d'encodage **Windows-1252** quand il est proposé. Les fichiers du cours contiennent des accents en Windows-1252 et seraient abîmés en UTF-8.

| Action | Raccourci / commande |
|---|---|
| Compiler | **F7** ou « PIC32 : Compiler » |
| Tout recompiler | **Maj+F7** |
| Compiler et programmer la carte | **F6** |
| Configurateur | clic sur le nom du projet dans la barre d'état, ou « PIC32 : Ouvrir le configurateur » |
| Générer le code | bouton « Générer le code » du configurateur |
| Nouveau projet (basé sur le BSP ETML-ES) | « PIC32 : Nouveau projet » |
| Créer un projet MPLAB X pour un nouveau projet | « PIC32 : Créer le projet MPLAB X (pour le débogage) » |
| Outils détectés | « PIC32 : Afficher les outils détectés » |

### Ajouter un fichier `.c`

Créez-le dans `firmware/src`. À la compilation suivante, l'extension signale qu'il n'est pas compilé et propose **Ajouter au build**. Vous pouvez aussi faire un clic droit sur un fichier dans la vue « Projet PIC32 ».

## Réglages (`Fichier → Préférences → Paramètres → PIC32 Studio`)

| Réglage | Rôle |
|---|---|
| `pic32studio.harmonyPath` | Dossier Harmony (défaut `C:/microchip/harmony/v2_06`) |
| `pic32studio.xc32Path`, `mplabxPath`, `dfpPath`, `ipecmdPath` | Chemins des outils. Vide = détection automatique ; la version du projet MPLAB X est prise en priorité. |
| `pic32studio.programmer` | Programmateur (PK3, PK4, SNAP…). Vide = celui du projet MPLAB X, sinon il est demandé. |
| `pic32studio.powerTargetFromTool` | Alimenter la carte par le programmateur (désactivé par défaut) |
| `pic32studio.codegenEngine` | `builtin` (défaut) ou `java` : `java` utilise le vrai FreeMarker de MHC (`utilities/mhc/lib/freemarker.jar`) avec le Java de MPLAB X |
| `pic32studio.updateMplabProject` | Garder `configurations.xml` à jour (défaut : oui) |

## Fichiers créés par l'extension

```
firmware/
  .pic32studio/
    project.json      réglages du projet (fichiers ajoutés ou exclus du build)
    generated.json    liste des fichiers générés et des sources Harmony
    base/             dernière version générée (sert à la fusion)
    backups/          sauvegardes horodatées
    build/            objets, .elf, .hex, .map
```

Vous pouvez supprimer `.pic32studio/build` sans risque, avec la commande « Nettoyer ».

## Limites

- **Pas de débogage pas à pas** (points d'arrêt, variables). Pour cela, ouvrez le même projet dans MPLAB X : il reste compatible.
- Le configurateur couvre les modules utilisés en cours : drivers Timer, OC, IC, ADC, USART, SPI, I2C, services système, BSP et bits de configuration. Les piles TCP/IP, USB et graphique ne sont pas chargées. Leurs réglages éventuels dans le `.mhc` sont conservés tels quels.
- Le dialecte FreeMarker de Harmony est réimplémenté en TypeScript et vérifié contre le vrai moteur (FreeMarker 2.3.23 de MHC). En cas de doute, passez `pic32studio.codegenEngine` à `java`.

## Développement

```
npm install
npm run build      # dist/extension.js
npm run package    # pic32-studio-x.y.z.vsix
```

Code source : `src/mhc/ftl.ts` (moteur FreeMarker), `src/mhc/hconfig.ts` (lecteur et évaluateur hconfig), `src/mhc/generator.ts`, `src/codegenCore.ts` (génération, fusion, sauvegardes), `src/build.ts`, `src/flash.ts`, `src/configModel.ts` et `media/configurator.js` (configurateur).
