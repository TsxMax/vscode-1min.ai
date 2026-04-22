# 1min.ai Chat — Extension VS Code

Chat **agentique** dans VS Code propulsé par l'API [1min.ai](https://app.1min.ai).
Parité fonctionnelle avec GitHub Copilot Chat / Cline : panneau latéral, sélecteur
de modèle, modes Ask/Plan/Agent, outils fichiers et terminal, approbations,
historique persistant, suivi des crédits.

## Fonctionnalités

- 🗨️ **Panneau de chat** dans la barre latérale (icône dédiée).
- 🎛️ **3 modes** :
  - **Ask** — discussion simple, aucun accès au workspace.
  - **Plan** — peut lire le code (read_file, list_dir, search_files…) et propose
    un plan, **sans modifier** de fichiers.
  - **Agent** — accès complet : lecture/écriture de fichiers, recherche,
    exécution de commandes shell.
- 🛡️ **Approbations** configurables :
  - `Approbation manuelle` (défaut) — confirmation pour chaque action.
  - `Auto-approuver lectures` — lectures auto, écritures et commandes demandent.
  - `Tout auto-approuver` — mode YOLO, aucune confirmation.
  - Case "auto pour cette tâche" pour mémoriser une approbation jusqu'à la fin
    de la conversation en cours.
- 🧠 **Sélecteur de modèle** (~25 modèles) : GPT-4o/o1, Claude 3.5 Sonnet/Opus,
  Gemini 1.5 Pro/Flash, Mistral Large/Nemo, Llama 3.1 405B/70B, Cohere…
- 🔐 **Clé API stockée** via `vscode.SecretStorage` (chiffrée par VS Code,
  comme l'auth Copilot).
- 🗂 **Historique persistant** des conversations (50 dernières) — restauration
  d'une ancienne session en un clic.
- ➕ **Nouvelle conversation** à tout moment ; la session précédente est
  sauvegardée automatiquement.
- 📊 **Barre d'état** en bas à droite : modèle courant + crédits restants ;
  survolez l'icône pour voir le tarif, les tokens et le coût de la dernière
  requête.
- 💸 **Coût par message** affiché sous chaque réponse (tokens × tarif).
- ⚡ **Streaming** des réponses, bouton Stop.
- 🌐 **Web search** activable si le modèle le supporte.

## Outils disponibles en mode Plan/Agent

| Outil              | Lecture | Disponible Plan | Disponible Agent |
| ------------------ | :-----: | :-------------: | :--------------: |
| `read_file`        | ✅      | ✅              | ✅               |
| `list_dir`         | ✅      | ✅              | ✅               |
| `search_files`     | ✅      | ✅              | ✅               |
| `get_open_files`   | ✅      | ✅              | ✅               |
| `write_file`       | ❌      | ❌              | ✅               |
| `replace_in_file`  | ❌      | ❌              | ✅               |
| `create_file`      | ❌      | ❌              | ✅               |
| `delete_file`      | ❌      | ❌              | ✅               |
| `run_command`      | ❌      | ❌              | ✅               |

Toutes les opérations de fichiers sont **restreintes au workspace ouvert**
(pas d'accès au reste du disque).

## Installation rapide (Windows PowerShell)

Depuis `d:\Desktop\Documents\1min.ai` :

```powershell
./install.ps1
```

Le script installe les dépendances, compile, package en `oneminai-chat.vsix`
et l'installe dans VS Code.

Prérequis : [Node.js 18+](https://nodejs.org) et le CLI `code` dans le PATH
(ouvrez VS Code → `F1` → "Shell Command: Install 'code' command in PATH").

## Première utilisation

1. `Ctrl+Shift+P` → **Reload Window** après installation.
2. Cliquez sur l'icône **1min.ai** dans la barre d'activité.
3. `F1` → **1min.ai: Définir la clé API** → collez votre clé
   (https://app.1min.ai → Settings → API Keys).
4. Choisissez un mode (Ask/Plan/Agent) en haut du panneau.
5. Choisissez un modèle (bouton ⚙).
6. Pour Plan/Agent : choisissez la politique d'approbation dans le menu
   déroulant (par défaut : approbation manuelle).
7. Tapez votre message, `Ctrl+Entrée` pour envoyer.

## Mises à jour

Bumpez `version` dans `package.json` puis :

```powershell
./install.ps1
```

VS Code remplace automatiquement la version installée.

## Désinstallation

```powershell
& "$env:LOCALAPPDATA\Programs\Microsoft VS Code\bin\code.cmd" --uninstall-extension local.oneminai-chat
```

## Paramètres (settings.json)

| Paramètre                  | Défaut                  | Description                                  |
| -------------------------- | ----------------------- | -------------------------------------------- |
| `oneminai.model`           | `gpt-4o-mini`           | Modèle par défaut                            |
| `oneminai.mode`            | `ask`                   | `ask` / `plan` / `agent`                     |
| `oneminai.approvalMode`    | `manual`                | `manual` / `auto-read` / `auto-all`          |
| `oneminai.webSearch`       | `false`                 | Active la recherche web côté 1min.ai         |
| `oneminai.systemPrompt`    | `""`                    | Instructions système supplémentaires         |
| `oneminai.apiBaseUrl`      | `https://api.1min.ai`   | URL de base API                              |

## Notes sur la sécurité

- La clé API est stockée via `vscode.SecretStorage` (chiffrée par le
  trousseau du système d'exploitation).
- Les outils d'écriture/exécution sont **bridés au workspace ouvert** (pas
  d'écriture hors du dossier racine).
- En mode `manual` (défaut), aucune action destructive n'est exécutée sans
  votre approbation explicite.
- Le mode `auto-all` donne carte blanche à l'agent — à n'utiliser que dans
  des projets jetables ou versionnés.
