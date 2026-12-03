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
| Options du compilateur XC32 | page « Compilateur XC32 » du configurateur, ou « PIC32 : Options du compilateur XC32 » |
| Importer les broches du BSP | page « Broches » ou « BSP » du configurateur, ou « PIC32 : Importer la configuration des broches du BSP » |
| Outils détectés | « PIC32 : Afficher les outils détectés » |

### Options du compilateur XC32

La page **Compilateur XC32** reprend les options de MPLAB X (*Project Properties → xc32-gcc / xc32-ld*) : niveau d'optimisation (0, -O1, -O2, -O3, -Os), avertissements (-Wall, -Werror, -pedantic, et des options GCC supplémentaires comme -Wextra), informations de débogage, sections par fonction, MIPS16, LTO, macros, tas et pile, options de l'éditeur de liens.

- Si le projet a un projet MPLAB X (`Nom.X`), les options sont lues et écrites **directement dans `nbproject/configurations.xml`**, avec les mêmes clés que MPLAB X. Un réglage changé dans VS Code est donc visible dans MPLAB X, et inversement. Fermez le projet dans MPLAB X avant de changer les options dans VS Code, sinon MPLAB X peut réécrire l'ancien fichier.
- Sans projet MPLAB X, elles sont enregistrées dans `.pic32studio/project.json`. « Créer le projet MPLAB X » les recopie ensuite dans le nouveau projet.
- Un changement d'option recompile automatiquement les fichiers concernés.
- Selon la version et la licence de XC32, -O2/-O3/-Os peuvent être réservés à la version PRO : le compilateur l'indique par un avertissement.

### Importer les broches du BSP

Comme le bouton **Import** de MHC (*BSP Configuration → Custom Board Configurations*), les pages **Broches** et **BSP** proposent « Default Configuration for PIC32MX Starter Kit ETML-ES » :

- **Importer les broches** : noms, direction, état initial, pull-up, mode analogique/numérique de toutes les broches, tels que définis par le BSP de l'école.
- **Importer toute la configuration** : toute la configuration par défaut de la carte (horloge, bits de configuration, drivers, broches). Le nom de l'application est conservé.

Un bandeau orange s'affiche si les noms de broches du BSP (LED, boutons, LCD…) manquent dans le projet. L'import ne modifie que la configuration en mémoire : vérifiez, puis cliquez sur **Générer le code** (ou **Annuler**).

### Ajouter un fichier `.c`

Créez-le dans `firmware/src`. À la compilation suivante, l'extension signale qu'il n'est pas compilé et propose **Ajouter au build**. Vous pouvez aussi faire un clic droit sur un fichier dans la vue « Projet PIC32 ».

## Réglages (`Fichier → Préférences → Paramètres → PIC32 Studio`)

| Réglage | Rôle |
|---|---|
| `pic32studio.harmonyPath` | Dossier Harmony (défaut `C:/microchip/harmony/v2_06`) |
| `pic32studio.xc32Path`, `mplabxPath`, `dfpPath`, `ipecmdPath` | Chemins des outils. Vide = détection automatique dans `Program Files\Microchip` de tous les disques (C:, E:…) ; la version du projet MPLAB X est prise en priorité. |
| `pic32studio.programmer` | Programmateur (PK3, PK4, SNAP…). Vide = celui du projet MPLAB X, sinon il est demandé. |
| `pic32studio.powerTargetFromTool` | Alimenter la carte par le programmateur (désactivé par défaut) |
| `pic32studio.codegenEngine` | `builtin` (défaut) ou `java` : `java` utilise le vrai FreeMarker de MHC (`utilities/mhc/lib/freemarker.jar`) avec le Java de MPLAB X |
| `pic32studio.updateMplabProject` | Garder `configurations.xml` à jour (fichiers ajoutés, options XC32) (défaut : oui) |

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
