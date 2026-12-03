# Changelog

## 1.1.0
- Nouvelle page « Compilateur XC32 » : les options de MPLAB X (optimisation, avertissements, débogage, sections, MIPS16, LTO, macros, tas/pile, éditeur de liens, options supplémentaires). Elles sont synchronisées avec `configurations.xml`, donc partagées avec MPLAB X.
- Import de la configuration du BSP de l'école (broches seules ou configuration complète), comme le bouton « Import » de MHC, avec détection d'un BSP non importé.
- Détection de XC32 et MPLAB X installés sur un autre disque (ex. `E:\Program Files\Microchip`).
- IntelliSense compatible avec la structure de XC32 v5/v6 (`pic32m/include`).
- Compilation : `-Wall` n'est plus forcé ; il suit l'option « Avertissements supplémentaires », comme dans MPLAB X.

## 1.0.0
- Première version : configurateur graphique compatible MHC (Harmony v2.06, BSP ETML-ES), génération de code avec fusion à trois voies, compilation XC32 incrémentale, programmation via ipecmd, IntelliSense, création de projets.
