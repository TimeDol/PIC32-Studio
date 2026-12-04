
# PIC32 Studio

Extension VS Code qui remplace MPLAB X + Harmony (MHC) pour les TP de **PIC32MX795F512L** de l'ETML-ES : configurateur graphique, génération de code, compilation XC32 et programmation de la carte.

## Ce que fait l'extension

- **Configurateur graphique** (équivalent de MHC) : horloge, broches (schéma du boîtier TQFP-100), timers, Output Compare/PWM, Input Capture, ADC, UART, SPI, I2C, interruptions, bits de configuration, BSP, et tous les réglages Harmony (avec recherche).
périphérique configurée en sortie…
- **Votre code est protégé** :
  - `app.c`, `app.h` et `main.c` ne sont jamais écrasés.
  - Le code ajouté dans les fonctions d'interruption (`system_interrupt.c`) est conservé : une fusion à trois voies, comme avec git, est faite à chaque génération.
  - Avant d'être remplacé, chaque fichier est copié dans `firmware/.pic32studio/backups/<date>/`. Aucun fichier n'est supprimé sans sauvegarde.
- **Le BSP ** (`bsp/pic32mx_skes` : `bsp.c`, `Mc32DriverLcd.c`, `Mc32Delays.c`…) est utilisé directement depuis le dossier Harmony. Il n'y a plus de BSP qui « disparaît » OUIIIIII !!!!!.
- **Compilation XC32 incrémentale et parallèle**, avec les mêmes options que le Makefile de MPLAB X. Les erreurs apparaissent dans l'onglet « Problèmes » et sont soulignées dans le code. L'occupation de la Flash et de la RAM s'affiche dans la barre d'état.
- **Programmation de la carte** avec MPLAB IPE en ligne de commande (`ipecmd`). Programmateurs gérés : PICkit 3/4/5, ICD 3/4/5, Snap, Real ICE, PKOB.

## Installation

1. Il vous faut sur le PC, comme pour le cours :
   - MPLAB Harmony v2.06 dans `C:\microchip\harmony\v2_06`, avec le BSP de l'école ;
   - XC32 (v2.50) ;
   - MPLAB X (pour `ipecmd`, les packs DFP et Java). MPLAB X n'a pas besoin d'être lancé.
2. Dans VS Code : **Extensions → … → Installer depuis un VSIX…** et choisissez `pic32-studio-1.X.X.vsix`.
3. Installez aussi l'extension **C/C++** de Microsoft (pour l'autocomplétion).

## Utilisation

1. **Fichier → Ouvrir un dossier…** et ouvrez le dossier d'un projet, par exemple `C:\microchip\harmony\v2_06\apps\MINF\TP\TP1_TimerPwm`.
2. L'icône « PIC32 Studio » apparaît dans la barre latérale. La barre d'état affiche le projet, **Compiler** et **Programmer**.
3. Acceptez le réglage d'encodage **Windows-1252** quand il est proposé. Les fichiers du cours contiennent des accents en Windows-1252 et seraient abîmés en UTF-8.

### IMPORTANT !!
Fermer MPLAB X si vous programmez la carte avec VSCode. Sinon les deux IDE vont se battre pour utiliser la sonde SNAP !!

### Simulateur (sans carte) "new !!!"

  

**Ctrl+F5** ou « PIC32 : Simuler le programme (sans carte) » compile le projet puis l'exécute dans un PIC32MX795F512L simulé, avec la carte ETML-ES autour :

  

-  **Processeur** : cœur MIPS M4K complet (MIPS32r2 et MIPS16e), interruptions multi-vecteurs avec priorités et registres fantômes, exceptions. C'est le vrai fichier `.elf` produit par XC32 qui s'exécute (démarrage XC32, Harmony, votre code), à 80 MHz simulés.

-  **Carte** : afficheur LCD 4×20, 8 LED, boutons OK / ESC / + / −, encodeur PEC12 (rotation et poussoir), clavier 4×4, potentiomètres AN0/AN1 (et AN2…AN15), DAC LTC2604 et capteur LM70 (SPI), capteur LM92 et horloge MCP79411 (I2C), pont en H (sens et rapport cyclique des moteurs). Les broches sont reconnues par leur nom dans la configuration du BSP.

-  **Périphériques simulés** : horloges (bits de configuration et OSCCON), ports et Change Notice, INT0…INT4, core timer, Timers 1 à 5 (16 et 32 bits), Output Compare / PWM, ADC 10 bits (balayage, tampons, déclenchement automatique ou Timer3), UART 1 à 6, SPI 1 à 4, I2C 1 à 5 (maître), chien de garde, reset logiciel.

-  **Onglets** : *Variables* (variables globales et statiques, structures et tableaux dépliables, valeurs modifiables par double-clic, changements surlignés) ; *Périphériques* (état lisible de chaque périphérique, et ses registres bit par bit) ; *Interruptions* (priorités, drapeaux, nombre d'appels, routine) ; *UART / SPI / I2C* (terminal de l'UART avec envoi de texte ou d'octets, journal des échanges SPI et I2C, réponses SPI programmables) ; *Messages* (exceptions, points d'arrêt sur une fonction).

- Quand la simulation s'arrête (pause, point d'arrêt, exception), la ligne courante est affichée dans l'éditeur.

- « PIC32 : Simuler un fichier .elf » simule un programme compilé par MPLAB X (`dist/default/debug/*.elf`).

  

Le simulateur lit la description du microcontrôleur dans le pack `PIC32MX_DFP` installé avec MPLAB X (aucune donnée Microchip n'est copiée dans l'extension).

  

Limites : une instruction = un cycle (pas d'attente de la flash) ; USB, Ethernet, CAN, DMA, PMP, RTCC et Input Capture ne sont pas simulés (leurs registres existent mais ne font rien) ; les variables locales non `static` ne sont pas affichées (elles n'ont pas d'adresse fixe) ; selon la puissance du PC, la simulation peut être un peu plus lente que le temps réel (le temps simulé reste exact).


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
