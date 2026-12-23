# Squadron — Extensions et pilotage par IA (étude)

> Guide des auteurs d'extensions (en anglais, public) : https://github.com/akki-team/squadron-extensions/blob/main/docs/guide.md. Ce document-ci est l'étude et le journal des décisions.

Trois sujets :

1. remanier l'interface ;
2. y ajouter ses propres éléments ;
3. laisser une IA administrer Squadron, y compris écrire ces éléments.

## Ce qui existe déjà et servira

- **Un serveur MCP local** (rmcp, HTTP sur `127.0.0.1`, jeton par lancement), déjà branché sur chaque agent pour les permissions. Le serveur de pilotage peut tourner sur ce même serveur.
- **Le pont Rust ↔ fenêtre** en requête/réponse (permissions, fenêtre flottante du Kanban). Il permettra au serveur MCP d'agir sur l'état des agents, qui vit dans la fenêtre.
- **Un registre d'actions nommées** (`shortcuts.ts` : nouvel agent, Kanban, panneaux…). Il deviendra le vocabulaire commun des boutons, des raccourcis, des extensions et du MCP.
- **Un panneau latéral générique** (`SidePanel`), qui sert déjà au Diff, à l'éditeur et au terminal. Un panneau de extension s'y branchera de la même façon.
- **Des fichiers JSON simples** (`settings.json`, `projects.json` avec les cartes) qu'un agent peut lire et écrire.
- **Escouade**, la référence, expose un serveur MCP de pilotage sur un port fixe avec un jeton (`mcpPort`). Sa configuration ne montre rien sur des extensions.

## Ce que font Claude Code et l'app Claude, et ce qu'on en retient

On s'en inspire sans en dépendre : ces mécanismes changent d'une version à l'autre et restent peu fiables, c'est justement pour cela que Squadron existe.

- **Extensions Claude Code** (« function hooks », en accès anticipé). Exemple installé : `marco-extensions-aja-fork` (task-board, github-issues). Une extension est un module TypeScript `register(on)` qui :
  - s'abonne à des événements (`session.start`, `tool.call`, `turn.complete`, résultat de `TaskCreate` ou `ExitPlanMode`…) ;
  - ajoute un panneau, des commandes `/` et des outils que Claude peut appeler ;
  - garde un état ;
  - se valide et se teste (`claude plugin validate`, `claude plugin test`) et se recharge à chaud (`--plugin-dir`).

  Leur code tourne avec tous les droits de Claude Code (« lisez le source avant d'installer »).
- **Plugins Claude Code** : un manifeste, puis des compétences, des commandes, des sous-agents, des hooks shell et des serveurs MCP. Ils sont distribués par des dépôts git (« marketplaces ») et activés par utilisateur ou par projet.
- **App Claude** :
  - connecteurs MCP ;
  - extensions de bureau (un serveur MCP empaqueté avec son manifeste) ;
  - artifacts : des pages HTML isolées qui déclarent leurs capacités (stockage, base, appel à Claude) et parlent à l'hôte par une API dédiée.
- **Extensions Zed**, le modèle retenu pour la logique et la distribution :
  - du Rust compilé en WebAssembly (`wasm32-wasip2`), exécuté par Wasmtime derrière une API typée et versionnée ;
  - un manifeste qui déclare les contributions et des permissions fines (par exemple `process:exec` limité à une commande et à ses arguments) ;
  - un registre central, le dépôt `zed-industries/extensions`, où l'on entre par une PR relue ;
  - « Install Dev Extension » pour charger une extension depuis un dossier local ;
  - installation à chaud ;
  - en revanche, aucune interface : ni panneau, ni bouton, ni barre d'état. Le RFC #53403 le demande et l'équipe l'a repoussé (« not something we're likely to get to in the near future »). C'est ce que Squadron ajoute.

**Ce qu'on reprend** :

- un manifeste qui regroupe toutes les contributions ;
- des réactions aux événements des agents ;
- des outils d'extension proposés aux agents ;
- des panneaux isolés qui déclarent leurs capacités ;
- des commandes de validation et de test ;
- le rechargement à chaud ;
- l'activation et la désactivation de chaque extension.

**Ce qu'on fait autrement** :

- Squadron est l'hôte, donc l'API des extensions est la sienne : stable, versionnée (`"api": 1` dans le manifeste) et documentée par Squadron lui-même, sans dépendre des événements internes de Claude Code.
- Pas de code de extension avec tous les droits : la logique tourne en WASM, et les panneaux dans un iframe isolé. Aucun JavaScript de extension dans la fenêtre principale.
- Une erreur de extension se voit toujours (Settings › Extensions, Activity), jamais un échec silencieux.
- Aucune mise à jour automatique d'une extension : tout changement de ses permissions redemande l'accord.

## Le principe commun : des emplacements et des actions

- **Emplacement** : un endroit nommé de l'interface qui contient une liste ordonnée d'éléments.
  - Premiers emplacements : `agent.tools` (Editor, Terminal, Diff, Kanban), `menu.squadron`, `composer.actions`, `kanban.card`.
  - Plus tard : en-tête, onglets de projet, liste des agents.
- **Élément** : un bouton, une entrée de menu, un texte ou un panneau, avec un identifiant stable. Il est intégré à Squadron (`editor`, `terminal`…) ou apporté par une extension (`lando.logs`).
- **Action** : ce que Squadron sait faire, avec un nom. Par exemple `panel.open`, `agent.new`, `agent.send`, `terminal.run`, `url.open`, `card.new`, `prompt.insert`. Un bouton, un raccourci, une entrée de menu et un appel MCP déclenchent la même action.

Ce modèle unique couvre les trois sujets :

1. réordonner ou masquer les éléments d'un emplacement ;
2. ajouter des éléments ;
3. laisser l'IA appeler les actions et écrire les éléments.

## Sujet 1 — Remanier l'interface

- **`layout.json`** dans le dossier de configuration : pour chaque emplacement, l'ordre des éléments et ceux qui sont masqués. C'est un fichier, pas le stockage local de la fenêtre, pour que l'IA puisse le lire et l'écrire et qu'il se copie d'une machine à l'autre.
- **Deux façons de le modifier**, qui écrivent le même fichier :
  - le **mode « Customize »**, lancé depuis le menu Squadron : les emplacements s'entourent de pointillés, on glisse-dépose les éléments, on les masque (œil) et on revient au défaut ; `Échap` fait sortir du mode ;
  - l'**onglet Settings › Layout** : chaque emplacement avec ses éléments, à monter, descendre ou masquer, et un retour au défaut.
- **Premier périmètre** : boutons d'outils de l'agent, menu Squadron, actions de la zone de saisie, boutons des cartes Kanban.
- **Plus tard** : déplacer un élément d'un emplacement à un autre (Terminal dans le menu, par exemple), quand les deux emplacements acceptent le même type d'élément.

Taille : S à M.

## Sujet 2 — Ajouter ses éléments : les extensions

Une extension est un dossier qui contient un manifeste `extension.json`, ses fichiers et, s'il a de la logique, un module WASM. On peut le développer en local, l'installer depuis la marketplace et le désinstaller, toujours sans redémarrer Squadron.

### Ce qu'une extension peut ajouter

Le but est d'ouvrir le plus de zones possible. Chaque zone de l'interface devient un emplacement, et chaque emplacement accepte des éléments de extension.

- **Éléments dans les zones de Squadron** : boutons (outils de l'agent), entrées de menu (menu ⋯ de l'agent, menu Squadron), lignes du panneau d'info, badges, boutons des cartes Kanban, onglet de Settings, raccourcis clavier.
- **Surfaces propres à l'extension** : panneau latéral (`SidePanel`), panneau d'info sous l'en-tête, carte dans la conversation.
- **Comportements** :
  - réactions aux événements : agent qui a fini, qui attend, qui a appelé un outil, carte déplacée ;
  - actions de Squadron, celles du registre ;
  - modèles de prompt ;
  - outils proposés aux agents, servis par le serveur MCP de Squadron.
- **Thème** : surcharge des variables de couleur de Cuivre.

Les identifiants des éléments sont préfixés par l'extension (`lando.logs`). Ils ne peuvent donc jamais entrer en collision avec un élément intégré, et ils s'ajoutent à `layout.json` comme les autres : `arrange()` ajoute déjà les éléments nouveaux et retire ceux qui ont disparu.

### Design

- **Dans les zones de Squadron, aucune liberté.** L'extension fournit un libellé `en` et `fr`, une icône, un état et l'action du clic, et Squadron dessine l'élément en Cuivre. L'interface reste cohérente, et une refonte de Squadron ne casse aucune extension.
- **Dans ses propres panneaux, liberté totale.** Une page HTML/CSS/JS au choix, dans un iframe isolé, servie par le serveur local de Squadron, comme les artifacts. Squadron fournit une `extension-kit.css` (variables Cuivre, boutons, champs) et pousse les variables du thème quand elles changent. Son usage est facultatif.
- **Jamais hors de son rectangle** : une extension n'ajoute pas de popup par-dessus l'application et n'injecte pas de CSS dans Squadron.

### Logique : Rust compilé en WASM

- Le code tourne côté Rust dans Wasmtime, une instance par extension, avec des plafonds de mémoire et de temps de calcul. Il continue de tourner quand ses panneaux sont fermés : réactions aux événements, état, outils.
- L'API est décrite en WIT et publiée en crate `squadron_extension_api`. Elle est versionnée (`"api": 1` dans le manifeste).
- Le panneau d'une extension (JS dans l'iframe) parle à son WASM par messages relayés par Squadron. Il n'accède jamais à l'IPC Tauri.
- Une extension sans logique (boutons vers des actions, thème, prompts) n'a pas de WASM.
- Une panique, un dépassement de plafond ou une erreur de manifeste désactive l'extension et s'affiche dans Settings › Extensions, sans effet sur Squadron.

### Permissions

Elles sont déclarées dans le manifeste, montrées à l'installation et acceptées une par une. Une mise à jour qui les change redemande l'accord.

- `exec` : les programmes que le WASM peut lancer, avec n'importe quels arguments, sans shell.
- `network` : les noms d'hôte que `host::fetch` peut joindre, en HTTPS.
- `account-hosts` (1.32.0) : les autres hôtes du même service où vont les champs d'un compte lié à un hôte de `network`, chaque paire acceptée à part.
- **Dossier de données** : `host::data-dir` (1.2.0) rend `<config>/extensions-data/<id>`, créé au premier appel, gardé aux mises à jour et à la désinstallation comme l'état. C'est là qu'une extension pose les fichiers sur lesquels travaillent ses commandes (`exec` avec ce dossier).
- `agents` : `read` donne les agents ouverts et ce qu'ils font (`host::agents`), `archive` permet d'en archiver (`host::archive-agent`). *Fait en 1.1.0.*
- `agents` : `activity` voit tous les agents, archivés compris, et ce qu'ils font, `show` en affiche un ; `projects: ["read"]` voit projets et groupes ; `usage: ["read"]` voit les limites de Claude et l'état de son API. *Fait en 1.7.0.*
- `agents:send`, `cards:write` : prévus, pour les autres données et actions de Squadron.
- `tools` : outils proposés aux agents.

Le sandbox ne protège que ce que l'extension ne peut pas faire. Une commande autorisée tourne avec tous les droits de l'utilisateur. Avec une marketplace, la vraie barrière est l'écran de permissions, et il doit le dire clairement.

### Services externes et jetons

- L'extension déclare ses secrets. Ils vont dans le keyring.
- Les requêtes HTTP partent de Rust, seulement vers les domaines autorisés, et Squadron y ajoute lui-même le jeton. Les outils à `command` fixe reçoivent le jeton en variable d'environnement.
- Le WASM et le panneau ne lisent jamais un secret. Détail en étape 6c.

### Exemple de manifeste

Voir `extensions/examples/hello/extension.json`, et la référence complète dans le guide des auteurs.

### Ce que fait l'API 1 aujourd'hui (étape 5)

- **Où** : `<config>/extensions/<dossier>/extension.json`, ou un dossier ajouté depuis Settings › Extensions (« Ajouter un dossier… »). Les dossiers ajoutés et les extensions désactivées sont dans `<config>/extensions.json`. Un changement de `extension.json` se recharge en moins d'une seconde.
- **Manifeste** : `id` (minuscules, chiffres, tirets), `version`, `api: 1`, `name` et `description` en `{ "en": "…", "fr": "…" }`, l'anglais étant obligatoire.
- **`logo`** (Squadron 0.47.0) : chemin relatif d'un fichier `.svg` du dossier de l'extension, ni caché ni hors du dossier, 64 Ko au plus. Squadron le lit avec le manifeste et l'affiche en `<img>` depuis une URL `data:`, donc sans script, même quand l'extension est désactivée : fiche, groupe Extensions de Settings, Manage, About, mises à jour, New agent ouvert par l'extension, et les boutons dont l'`icon` vaut `"logo"`. Un logo absent, trop gros ou qui n'est pas du SVG met l'extension en erreur. Sans `logo`, la première lettre du nom sur une couleur tirée de l'id. Discover ne le montre qu'une fois l'extension installée : `index.json` ne le porte pas.
- **`contributes.items`** : `slot` parmi `agent.tools`, `agent.menu`, `menu.squadron`, `artifact.actions` (le menu Share du panneau Artifacts, après « Publish on claude.ai », avec le nom de l'extension sous chaque destination) et `header.pages` (le menu Extensions du header, voir Pages globales), `id`, `label`, `hint` facultatif, `icon` facultative, prise dans les icônes de Squadron ou `"logo"` pour le logo de l'extension en couleurs, et une `action` parmi :
  - `{ "terminal.run": "lando logs -f" }` : tape la commande dans le terminal de l'agent sans la lancer, l'utilisateur appuie sur Entrée. Une seule ligne ;
  - `{ "prompt.insert": "…" }` : ajoute le texte à la zone de saisie de l'agent, `{agent.id}` et `{agent.dir}` remplacés par l'id et le dossier de l'agent (API 1.20) ;
  - `{ "url.open": "https://…" }` : ouvre le lien dans le navigateur ;
  - `{ "squadron": "kanban" }` : une action du registre (`newAgent`, `kanban`, `editor`, `terminal`, `diff`…).
  `terminal.run` et `prompt.insert` demandent un agent, donc pas de `menu.squadron`.
- **Spotlight** : chaque élément, quel que soit son `slot`, sort aussi dans le spotlight sous son libellé, avec le nom de l'extension en étiquette. `words` facultatif ajoute des mots qui le trouvent (`["sentry", "errors"]`), `"spotlight": false` l'en retire. Un élément qui demande un agent (`terminal.run`, `prompt.insert`, `panel.open`) vise l'agent affiché, ou celui de la puce agent ; sans agent, il n'est pas proposé.
- **`contributes.theme`** : des variables de Cuivre et des couleurs, par exemple `{ "accent": "#4fa3e0" }`. Plusieurs extensions de thème peuvent être actives : Settings › Préférences › Thème choisit celle qui s'applique, Cuivre par défaut.
- **`contributes.overlay`** : une page de l'extension posée par-dessus la fenêtre quand son thème est choisi, par exemple `{ "page": "snow.html" }` pour de la neige ou une pluie de code. `"area": "header"` la limite au bandeau (54 px), sinon elle couvre toute la fenêtre. Elle ne reçoit aucun clic, son fond reste transparent tant qu'elle ne déclare pas de `color-scheme`, et elle dessine ce qu'elle veut, en général dans un `<canvas>`. Comme un panneau, elle reçoit les couleurs du thème en variables CSS et les réglages de l'extension par `squadron.options`. Squadron la retire quand le système demande moins d'animations. Une extension peut n'apporter qu'un calque, sans couleurs : elle apparaît quand même dans la liste des thèmes.
- **`contributes.backgrounds`** : le fond du spotlight et de chaque panneau, un par un, quand le thème de l'extension est choisi, par exemple `{ "spotlight": "stars.html", "kanban": "grid.svg", "terminal": "#101418" }`. Emplacements : `spotlight`, `projects`, `diff`, `editor`, `terminal`, `subagents`, `artifacts`, `kanban`, `pulls` et `browser` ; un emplacement absent garde son fond. Chaque valeur est une couleur, ou un fichier `.svg` ou `.html` du dossier de l'extension, dessiné derrière le contenu sans recevoir de clic. Un SVG remplit le panneau avec un `viewBox`, sans `width` ni `height`, et `preserveAspectRatio="xMidYMid slice"`. Une page reçoit les couleurs du thème et les réglages de l'extension comme celle de `contributes.overlay`. Les cartes, les menus et les colonnes du Kanban restent opaques. Squadron retire pages et SVG quand le système demande moins d'animations, pas les couleurs. Les panneaux des extensions gardent le fond de leur page.
- **Clés des éléments** : `<extension>.<élément>`, par exemple `lando.logs`. Les éléments se rangent, se masquent et se pilotent par MCP (`get_layout`, `set_layout`) comme les éléments intégrés. Dans le menu de l'agent, ils s'insèrent avant Archiver.
- **Raccourci** (API 1.20) : `"keys": "Ctrl+Shift+G"` lance l'élément au clavier, voir « Keys, editor, bundled programs and vignettes ».
- **Erreurs** : chaque problème du manifeste s'affiche, traduit, sous l'extension dans Settings › Extensions. Une extension en erreur n'ajoute rien.
- **`contributes.tools`** (étape 6a) : `[{ "name": "logs", "description": "…", "command": "lando logs --tail 200" }]`. Les agents voient l'outil `<extension>_<nom>` sur le serveur MCP `squadron-extensions`, présent chez chaque agent. La commande tourne dans le dossier de l'agent, avec 120 s au plus, et l'agent reçoit les 30 000 derniers caractères de sa sortie. Claude Code demande la permission à chaque appel, comme pour tout outil. Un outil ajouté, retiré ou autorisé apparaît chez les agents déjà lancés, sans redémarrage : notification `tools/list_changed`, envoyée par `subscriptions/listen` depuis le protocole MCP 2026-07-28, et par la session pour les clients plus anciens.
- **`contributes.args`** : `["--chrome"]`, des options ajoutées à la ligne de commande de Claude Code pour chaque agent, après accord (« Lance Claude Code avec --chrome »). Une option avec sa valeur s'écrit en deux éléments, `["--add-dir", "/chemin"]`. Les options que Squadron règle lui-même (`--model`, `--permission-mode`, `--resume`, `--mcp-config`, `--dangerously-skip-permissions`…) sont refusées. Elles valent pour les agents lancés ou relancés après l'accord, pas pour ceux qui tournent déjà.
- **Accord sur les commandes** (étape 6a) : dès qu'une extension arrive avec des commandes pas encore autorisées (`terminal.run` et outils), une popup les liste avec Autoriser ou Plus tard. « Plus tard » vaut pour la session : un clic sur un bouton de l'extension rouvre la popup, la demande reste dans Settings › Extensions, et elle revient au prochain lancement. Avant l'accord, les outils restent cachés aux agents. Après, le bouton lance la commande dans le terminal visible et les outils sont proposés. Une commande nouvelle ou modifiée redemande l'accord (`approved` dans `extensions.json`).

### Logique en WASM (étape 6b)

Une extension écrit sa logique en Rust avec le crate `squadron_extension_api` (`extensions/api`), compilé en composant WebAssembly. L'exemple complet est `extensions/examples/hello`.

```rust
use squadron_extension_api::{Agent, Extension, host, squadron_extension};

struct Hello;

impl Extension for Hello {
    fn run(action: String, agent: Option<Agent>) -> Result<(), String> {
        host::notify("Hello", &format!("{action} clicked"));
        Ok(())
    }
}

squadron_extension!(Hello);
```

1. `cargo build --release --target wasm32-wasip2` (la cible s'ajoute avec `rustup target add wasm32-wasip2`).
2. Dans `extension.json`, `"wasm": "target/wasm32-wasip2/release/<nom>.wasm"`, un chemin qui reste dans le dossier de l'extension.
3. Ajouter le dossier depuis Settings › Extensions. Chaque build recharge l'extension.

Ce que le manifeste ajoute :

- l'action `{ "run": "<action>" }` pour un élément : Squadron appelle `run` ;
- un outil sans `command`, avec un `input` facultatif (schéma JSON de type object) : Squadron appelle `call-tool` avec l'entrée en JSON ;
- `"permissions": { "exec": ["git"] }` : les programmes que `host::exec` peut lancer, avec n'importe quels arguments, sans shell. La popup d'accord les présente ainsi (« git …, avec n'importe quels arguments »). Depuis l'API 1.20, `./bin/review.sh` désigne un programme livré dans le dossier de l'extension.
- `"permissions": { "agents": ["read", "archive"] }` : voir les agents ouverts, en archiver. La popup d'accord les présente ainsi (« Voit vos agents et ce qu'ils font », « Archive vos agents qui ne travaillent pas »).

Comment ça tourne :

- une instance par extension, sur son propre fil ;
- 5 milliards d'unités de carburant par appel et 64 Mo de mémoire au plus ;
- WASI sans fichiers, sans réseau et sans variables d'environnement ;
- l'état de `state-set` va dans `<config>/extensions-state/<id>.json`, 1 Mo au plus ;
- une extension qui plante est signalée dans Settings › Extensions et repart sur une instance neuve, en gardant son état ;
- les événements `agent.done` et `agent.waiting` partent quand l'état d'un agent change ;
- `host::agents` et `host::archive-agent` interrogent la fenêtre principale, qui répond par `extensions_wasm_answer` en 10 s au plus. L'archivage suit la règle de l'archivage automatique (`archivable` dans `agents.svelte.ts`) : agent qui ne travaille pas, sans question en attente, ni épinglé, ni distant, ni affiché ;
- `host::set-timer` envoie l'événement `timer` après 10 s au moins, depuis le fil de l'extension, sans fil en plus. Un nouvel appel remplace le minuteur en cours. Il survit à un plantage, pas au rechargement ni au redémarrage : l'extension le réarme sur `started`.

Le contrat (`extensions/api/wit/squadron.wit`), en 1.4.0. On peut lui ajouter des imports sans casser les extensions déjà compilées : une extension compilée contre 1.0.0 se charge dans un Squadron 1.1.0, et une compilée contre 1.2.0 dans un Squadron 1.3.0, vérifié avec l'exemple `hello`. Une extension qui appelle une fonction 1.1.0 ne se charge pas dans un Squadron plus ancien. Ajouter des exports, en revanche, les casserait : les événements passent donc par un nom et du JSON.

```wit
package squadron:api@1.4.0;

interface types {
  /// The agent a call is about.
  record agent {
    id: string,
    name: string,
    project: string,
    /// The folder the agent works in: its worktree, or its project.
    dir: string,
  }

  /// An agent open in Squadron, with what it is doing. Since 1.1.0.
  record agent-state {
    agent: agent,
    /// `working`, `waiting`, `done`, `interrupted` or `error`.
    status: string,
    /// When the status last changed, in milliseconds since 1970.
    since: u64,
    pinned: bool,
    remote: bool,
    /// Open on screen.
    shown: bool,
    /// The branch of its worktree, when it has one.
    branch: option<string>,
    /// `archive-agent` would archive it now.
    archivable: bool,
  }

  record output {
    /// -1 when the program was stopped or could not report one.
    code: s32,
    stdout: string,
    stderr: string,
  }

  record request {
    method: string,
    url: string,
    /// `{{name}}` in a value is replaced by the extension's secret `name`, which the extension never reads, `{{<account>.<field>}}` by a field of one of its accounts, and `{{base64:<a>:<b>}}` by the base64 of the values of `a` and `b` joined by `:`, as HTTP Basic auth wants.
    headers: list<tuple<string, string>>,
    body: option<string>,
  }

  record response {
    status: u16,
    headers: list<tuple<string, string>>,
    body: string,
  }

  /// A response whose body is kept as bytes, for images and files. Since 1.3.0.
  record bytes-response {
    status: u16,
    headers: list<tuple<string, string>>,
    body: list<u8>,
  }

  /// A response whose body went to a file of the extension's data folder. Since 1.3.0.
  record saved-file {
    status: u16,
    headers: list<tuple<string, string>>,
    /// The absolute path of the file.
    path: string,
    size: u64,
  }

  /// An account the user added in Settings › Extensions, without its secret fields. Since 1.3.0.
  record account {
    id: string,
    /// The fields of kind `text` and `host`, by their id in the manifest.
    fields: list<tuple<string, string>>,
  }
}

interface host {
  use types.{account, agent-state, bytes-response, output, request, response, saved-file};

  /// Writes a line to Squadron's log.
  log: func(message: string);
  /// Shows a notification.
  notify: func(title: string, body: string);
  /// Adds text to the message the user is writing to an agent.
  insert-prompt: func(agent: string, text: string);
  /// Shows a short badge on one of the extension's items, or removes it.
  set-badge: func(item: string, badge: option<string>);
  /// Replaces the label of one of the extension's items, or restores the manifest's.
  set-label: func(item: string, label: option<string>);
  /// The extension's own storage, kept across restarts.
  state-get: func(key: string) -> option<string>;
  state-set: func(key: string, value: option<string>);
  /// Runs a program the user allowed in `permissions.exec`, without a shell, for at most 120 s.
  exec: func(program: string, args: list<string>, dir: option<string>) -> result<output, string>;
  /// Sends an HTTPS request to a host the user allowed in `permissions.network`, or to the `host` field of one of its accounts, for at most 30 s and 8 MB.
  fetch: func(request: request) -> result<response, string>;
  /// Sends a JSON message to one of the extension's open panels, which receives it in `squadron.on`.
  panel-post: func(panel: string, message: string);
  /// The agents open in Squadron, archived ones aside. Needs `agents: ["read"]` in `permissions`. Since 1.1.0.
  agents: func() -> result<list<agent-state>, string>;
  /// Archives an agent, as the user would. Refused while it works, waits for the user, is pinned, remote or shown. Needs `agents: ["archive"]` in `permissions`. Since 1.1.0.
  archive-agent: func(agent: string) -> result<_, string>;
  /// Sends the event `timer` in `seconds`, 10 at least, and replaces the one pending. Since 1.1.0.
  set-timer: func(seconds: u32);
  /// A folder of the extension's own, made on the first call and kept across restarts and updates, for the files `exec` works on. Since 1.2.0.
  data-dir: func() -> string;
  /// The accounts the user added for the extension. Since 1.3.0.
  accounts: func() -> list<account>;
  /// Like `fetch`, with the body as bytes. Since 1.3.0.
  fetch-bytes: func(request: request) -> result<bytes-response, string>;
  /// Like `fetch`, writing the body to `name` in the extension's data folder, for at most 120 s and 200 MB. `name` is a relative path made of plain names. Since 1.3.0.
  download: func(request: request, name: string) -> result<saved-file, string>;
  /// Opens a document or an image of the extension's data folder in the user's app for it. Programs are refused. Since 1.3.0.
  open-file: func(path: string) -> result<_, string>;
  /// Like `exec`, writing `input` to the program's standard input. Since 1.3.0.
  exec-input: func(program: string, args: list<string>, dir: option<string>, input: string) -> result<output, string>;
  /// The values of the options of `contributes.settings`, as a JSON object by option id, the manifest's default for those the user left alone. Since 1.4.0.
  options: func() -> string;
  /// Sends a JSON message to the extension's settings page while it is open, which receives it in `squadron.on`. Since 1.4.0.
  settings-post: func(message: string);
}

world squadron-extension {
  use types.{agent};
  import host;

  /// Something happened: `started` once the extension is loaded, `agent.done` when an agent finished its turn, `agent.waiting` when it waits for the user, `panel.message` when one of its panels called `squadron.send`, with `{ "panel": "…", "message": … }`, `timer` when the delay of `set-timer` is over, `accounts.changed` when the user added, changed or removed one of its accounts, `options.changed` with the values of `options` when the user changed one, `settings.message` when its settings page called `squadron.send`, with `{ "message": … }`. `data` is JSON.
  export on-event: func(name: string, agent: option<agent>, data: string);
  /// One of the extension's items with the action `{ "run": "<action>" }` was clicked.
  export run: func(action: string, agent: option<agent>) -> result<_, string>;
  /// An agent called one of the extension's tools that has no `command`. `input` is JSON.
  export call-tool: func(name: string, input: string, agent: option<agent>) -> result<string, string>;
}
```

### Jetons et requêtes HTTP (étape 6c)

```json
"contributes": { "secrets": [{ "id": "token", "label": { "en": "GitHub token", "fr": "Jeton GitHub" }, "hint": { "en": "…" } }] },
"permissions": { "network": ["api.github.com"] }
```

- **Secrets** : chaque secret a son champ dans Settings › Extensions, sous l'extension. La valeur va dans le keyring du système (`extension.<id>.<secret>`) ; sous macOS, tous les secrets de Squadron partagent un seul élément du trousseau, `vault`, pour qu'une mise à jour de l'app ne redemande le mot de passe qu'une fois. Squadron ne la renvoie jamais, ni à la fenêtre, ni à l'extension : il dit seulement si elle est renseignée.
- **Domaines** : `permissions.network` liste des noms d'hôte exacts. Ils passent par la même popup d'accord que les commandes (« Requêtes HTTPS vers api.github.com »). Un domaine nouveau redemande l'accord.
- **`host::fetch`** : HTTPS seulement, vers un hôte autorisé, 30 s et 8 Mo au plus. Une redirection vers un hôte non autorisé n'est pas suivie : l'extension reçoit la réponse 3xx.
- **Jeton dans une requête** : `{{token}}` dans la valeur d'un en-tête, par exemple `("Authorization", "Bearer {{token}}")`. Squadron le remplace par le secret, et le remplace par `[secret]` s'il revient dans la réponse. Seulement dans les en-têtes, pas dans l'URL ni le corps.
- **Pas de jeton pour un outil avec `command`** : depuis l'API 1.17, il ne reçoit plus les secrets en variables `SQUADRON_<SECRET>`, et sa sortie va à l'agent. Un outil qui a besoin d'un jeton est écrit dans le WASM, avec `host::fetch` ou `host::exec-input`.
- **Pas de jeton pour `host::exec`** : il autorise un programme avec n'importe quels arguments (`git -c alias.x='!env' x` lance un shell), donc le WASM pourrait relire la variable. Une extension en WASM passe par `host::fetch`.
- **Pas de jeton pour `terminal.run`** : la commande est tapée dans le terminal de l'agent, déjà lancé.

L'exemple `hello` le montre avec l'outil `github_user`, qui appelle `https://api.github.com/user` avec le jeton.

### Comptes, octets, fichiers et entrée standard (API 1.3)

Pour qu'une extension parle à un service dont l'adresse dépend de l'utilisateur (Jira Cloud ou Server, GitLab auto-hébergé…), avec plusieurs comptes.

```json
"contributes": { "accounts": {
  "label": { "en": "Jira sites", "fr": "Sites Jira" },
  "fields": [
    { "id": "site", "label": { "en": "Site" }, "kind": "host", "hint": { "en": "company.atlassian.net" } },
    { "id": "email", "label": { "en": "Email" } },
    { "id": "token", "label": { "en": "API token" }, "kind": "secret",
      "hint": { "en": "Create API token (not “with scopes”)" }, "url": "https://id.atlassian.com/manage-profile/security/api-tokens" }
  ]
} },
"permissions": { "exec": ["claude"], "network": ["api.media.atlassian.com"] }
```

- **Comptes** : Settings › Extensions liste les comptes de l'extension, avec Ajouter, Modifier et Retirer (confirmé). Chaque champ a un `kind` : `text` (par défaut), `host` (un seul par compte) ou `secret`. Les valeurs `text` et `host` vont dans `accounts` de `extensions.json`, les `secret` dans le trousseau (`extension.<id>.<compte>.<champ>`). Squadron range dans le trousseau tout champ dont le `kind` n'est ni `text` ni `host`. Un secret laissé vide en modification garde l'ancien. Désinstaller retire les comptes et leurs secrets ; retirer un dossier local les garde.
- **Lien sous un champ** : `url` facultatif, en `https://`, ouvert dans le navigateur comme `url.open`. Le texte de `hint` devient le lien, ou « Create one » / « En créer un » sans `hint`. Même chose pour un `contributes.secrets`.
- **`host::accounts`** : les comptes, avec leur `id` et leurs champs `text` et `host`, jamais les secrets. L'événement `accounts.changed` part à chaque ajout, modification ou retrait.
- **Hôte saisi** : un champ `host` accepte `https://acme.atlassian.net/…` et garde `acme.atlassian.net`. Les requêtes et les redirections peuvent viser cet hôte sans entrée dans `permissions.network` : l'utilisateur l'a tapé lui-même.
- **Champs dans les en-têtes** : `{{<compte>.<champ>}}` donne la valeur d'un champ, secret ou non. Les champs d'un compte qui a un `host` ne partent que vers cet hôte, ou vers ceux que `permissions.account-hosts` lui associe (API 1.32) : sinon la requête est refusée. `{{base64:<a>:<b>}}` donne le base64 des valeurs de `a` et `b` jointes par `:`, ce qu'attend l'authentification Basic : `("Authorization", "Basic {{base64:3f9a1c2e.email:3f9a1c2e.token}}")`. Les secrets et leur encodage sont remplacés par `[secret]` dans la réponse ; un champ non secret, comme l'e-mail, ne l'est pas. reqwest retire `Authorization` d'une redirection vers un autre hôte (vérifié par un test réseau) : un jeton passé dans un autre en-tête suit la redirection.
- **`host::fetch-bytes`** : comme `fetch`, corps en octets, pour une image ou un avatar à passer au panneau en `data:` (la CSP du panneau les accepte).
- **`host::download`** : écrit le corps dans le dossier de données (`name` relatif, sans `..` ni nom caché), 120 s et 200 Mo au plus, et rend son chemin et sa taille.
- **`host::open-file`** : ouvre un fichier du dossier de données dans l'application de l'utilisateur, avec la règle des pièces jointes : documents et images seulement, jamais un programme.
- **`host::exec-input`** : comme `exec`, avec une entrée standard écrite depuis un fil à part, de taille libre. `"claude"` dans `permissions.exec` lance le Claude Code réglé dans Squadron, pas celui du `PATH`.

### Panneaux (étape 7)

```json
"contributes": {
  "panels": [{ "id": "main", "title": { "en": "Hello", "fr": "Hello" }, "page": "panel/index.html" }],
  "items": [{ "slot": "agent.tools", "id": "panel", "label": { "en": "Hello panel" }, "action": { "panel.open": "main" } }]
}
```

- **Ouverture** : l'action `panel.open` ouvre ou ferme le panneau à côté de la conversation, comme le terminal ou le diff. Elle demande un agent, donc pas de `menu.squadron`. Le panneau garde les modes et tailles des autres panneaux.
- **Pages globales** : un élément de `header.pages` ouvre son panneau en page, à la place de la liste d'agents et de la conversation, comme Overview, sans agent. Son action est forcément `panel.open`. Le header le range dans le menu Extensions (bouton, dernière page ou logos épinglés, au choix de l'utilisateur dans Settings › Layout), qui le montre avec `label`, `hint` et son icône, le logo de l'extension par défaut. `host::set-badge(item, …)` y affiche un compteur ; `host::set-waiting(item, …)` un compteur cuivré, avec `detail` à la place du `hint`, qui compte aussi dans l'onglet Overview. L'utilisateur peut réordonner, masquer ou épingler chaque page : un élément de `header.pages` n'y est pas forcément. Il peut aussi sortir une page dans sa propre fenêtre (bouton Window) et l'y ouvrir ensuite (« Open here ») : la page reçoit les mêmes messages, comme un panneau avec `window`.
- **Fenêtre** : `"window"` sur le panneau l'ouvre dans sa propre fenêtre au lieu du côté de la conversation. `"floating"` : fenêtre flottante, redimensionnable, de 1100 × 760 au départ, qui retrouve sa taille et sa position à l'ouverture suivante, et revient au centre si cette position n'est plus sur un écran. `"maximized"` : agrandie. `"fullscreen"` : en plein écran. Les deux dernières redeviennent une fenêtre normale et redimensionnable une fois sorties de cet état, et retiennent elles aussi la taille de la fenêtre normale. `panel.open` ouvre alors cette fenêtre, ou la ramène devant si elle est déjà ouverte, depuis n'importe quel agent. Même page, même iframe, même pont, même thème et même CSP que dans le panneau latéral. F11 bascule le plein écran quand le focus n'est pas dans la page. La fenêtre réduite ou cachée passe `document.hidden` à `true` dans la page. Squadron la ferme quand l'extension est désactivée ou que le panneau perd `window`.
- **Page** : servie par le serveur local de Squadron, `http://127.0.0.1:<port>/<jeton>/<id>/<page>` (port et jeton tirés à chaque lancement), seulement pour une extension activée et seulement depuis son dossier. HTML, CSS, JS, images et polices au choix.
- **Isolement** : iframe `sandbox="allow-scripts"`, d'origine opaque. Pas d'IPC Tauri, pas d'accès à la fenêtre de Squadron, pas de popup (`alert`, `confirm`), pas de `localStorage`. La CSP interdit tout accès réseau (`connect-src 'none'`) : les requêtes passent par le WASM et `host::fetch`.
- **Pont** : Squadron ajoute `/_squadron/kit.js` en tête de chaque page HTML.
  - `squadron.send(valeur)` : le WASM de l'extension reçoit l'événement `panel.message` avec `{ "panel": "<id>", "message": <valeur> }`.
  - `squadron.on(fonction)` : reçoit ce que le WASM envoie par `host::panel_post("<id>", "<json>")`.
  - Un message envoyé avant le chargement de la page se perd : la page envoie d'abord (`ready`), le WASM répond.
  - `squadron.options(fonction)` : reçoit les valeurs des options de l'extension au chargement puis à chaque changement ; `squadron.setOption(id, valeur)` en change une.
  - `squadron.language(fonction)` : reçoit la langue de l'interface de Squadron, `en` ou `fr`, au chargement puis à chaque changement ; `squadron.lang` la donne, `null` avant le premier message. Depuis Squadron 0.86 : avant, la fonction n'est jamais appelée et la page garde `navigator.languages`.
  - Un clic sur un lien `https://` (`<a href="https://…">`, avec ou sans `target`) l'ouvre dans le navigateur du système, depuis Squadron 0.73. Les autres liens ne font rien.
- **Thème** : Squadron pousse dans la page les variables `--bg-main`, `--surface-1` à `--surface-3`, `--border`, `--border-focus`, `--text`, `--text-strong`, `--text-muted`, `--text-dim`, `--ink`, `--accent`, `--accent-link`, `--ok-text`, `--err-text`, `--sans` et `--mono`, au chargement et à chaque changement de thème. C'est la liste garantie par l'API. `/_squadron/kit.css`, facultative, s'en sert pour le fond, le texte, les boutons (`button`, `button.primary`) et les champs.
- **Limite** : modifier la page ne recharge pas le panneau. Il faut le fermer et le rouvrir.

L'exemple `hello` a un panneau qui affiche le compteur et l'augmente par un bouton, à travers son WASM.

### Réglages (API 1.4)

```json
"contributes": { "settings": {
  "options": [
    { "id": "sprint", "label": { "en": "Tickets in the panel" }, "hint": { "en": "…" }, "kind": "select", "default": "open",
      "choices": [{ "value": "open", "label": { "en": "Open sprint" } }, { "value": "next", "label": { "en": "Open and next sprints" } }] },
    { "id": "chips", "label": { "en": "Ticket keys in messages" }, "kind": "toggle", "default": true },
    { "id": "limit", "label": { "en": "Tickets per search" }, "kind": "number", "min": 1, "max": 100, "default": 50 },
    { "id": "folder", "label": { "en": "Download folder" }, "kind": "text" }
  ],
  "page": "settings/index.html",
  "title": { "en": "Sharing" }
} }
```

- **Options déclarées** : Squadron les dessine dans la page de l'extension (Settings › Extensions), une ligne par option : interrupteur (`toggle`), liste (`select`, avec `choices`), champ (`text`, une ligne) ou nombre (`number`, `min` et `max` facultatifs). `default` doit être du type de l'option. Sans `default` : faux, `min` ou 0, le premier choix, texte vide.
- **Stockage** : les valeurs changées vont dans `options` de `extensions.json`, validées contre le manifeste. Une valeur qui ne convient plus après une mise à jour du manifeste retombe sur le défaut. Désinstaller les efface ; retirer un dossier local les garde.
- **`host::options`** : un objet JSON de toutes les options, par id, défauts compris. L'événement `options.changed` part à chaque changement, avec les mêmes valeurs.
- **Page de réglages** : `page`, un fichier `.html` du dossier de l'extension, s'affiche dans la page de l'extension sous les options, avec `title` en titre (« Ses réglages » sinon), seulement quand l'extension est activée. Même service, même isolement, même thème et même pont que les panneaux. `squadron.send` envoie l'événement `settings.message` avec `{ "message": … }` au WASM, qui répond par `host::settings-post("<json>")`. `squadron.options` et `squadron.setOption` y marchent sans WASM. La page grandit avec son contenu (2000 px au plus).
- Les panneaux reçoivent aussi `squadron.options` et `squadron.setOption`.

L'exemple `hello` a deux options (`greeting`, `tone`), son outil `options` et une page de réglages qui remet le compteur à zéro.

### Nouvel agent pré-rempli (API 1.5)

```rust
let draft = host::open_new_agent(&agent.id, r#"{
  "name": "RING-128 Card payment: 3-D Secure on iOS",
  "link": { "key": "RING-128", "title": "Card payment: 3-D Secure on iOS", "url": "https://acme.atlassian.net/browse/RING-128" },
  "context": "<ticket source=\"jira\" key=\"RING-128\">…</ticket>",
  "choices": { "label": { "en": "Context given to Haiku and to the agent" }, "items": [{ "id": "comments", "label": "Comments", "on": true }] },
  "status": { "state": "running", "text": { "en": "Haiku is preparing the instructions…" } }
}"#);
let (text, goal) = brief(&context)?;
host::update_new_agent(&draft, &json!({ "text": text, "goal": goal, "status": { "state": "done" } }).to_string());
```

- **`host::open-new-agent(agent, draft)`** : ouvre tout de suite la fenêtre New agent dans le projet de `agent`, qui passe à l'écran, et rend l'id du brouillon. Une seule à la fois : un nouveau brouillon ferme le précédent. Le reste de la fenêtre ne change pas (modèle, effort, conseiller, mode, type d'agent), Settings ouvert pour montrer Name et Done when.
- **Clés du brouillon**, toutes facultatives : `name`, `text` (premier message), `goal` (Done when), `context` (ajouté après le premier message au démarrage, jamais montré dans la fenêtre : c'est là que va le bloc `<ticket>` que la conversation affiche en puce), `link` (en tête avec le logo de l'extension, la clé ouvre `url` en `https://` dans le navigateur, ou la page de l’extension qui a `"tickets": true` (API 1.33), ✕ délie), `choices` (cases à cocher repliées sous le lien), `status` (bandeau `running`, `done` ou `error`, avec `text`). Libellés et textes : une chaîne ou `{ "en": "…", "fr": "…" }`. Une clé à `null` retire le lien, les cases ou le bandeau.
- **`host::update-new-agent(id, draft)`** : remplit le brouillon ouvert. `name`, `text` et `goal` ne sont remplacés que si l'utilisateur ne les a pas modifiés ; `context`, `link`, `choices` et `status` le sont toujours. Sans effet une fois la fenêtre fermée ou le lien retiré.
- **Événements** : `new-agent.regenerate` avec `{ "draft": "…", "choices": ["…"] }` (ids cochés) quand l'utilisateur clique Regenerate, ou change les cases sans avoir touché au premier message ; Squadron vide alors le premier message et remet le bandeau en `running`. `new-agent.started` avec `{ "draft": "…" }` et l'agent lancé. `new-agent.closed` quand la fenêtre se ferme sans lancer d'agent, ou que l'utilisateur délie.

- **Version** : une extension qui appelle ces fonctions ne se charge pas dans un Squadron plus ancien ; elle déclare `"squadron"` à partir de la première version qui a l'API 1.5.

L'exemple `hello` le montre avec l'entrée « New agent from Hello » du menu de l'agent.

### Tester un compte (API 1.6)

```json
"accounts": { "label": { "en": "Jira sites" }, "check": true, "fields": [ … ] }
```

```rust
fn check_account(account: Account) -> Result<String, String> {
    let me = host::fetch(&Request { url: format!("https://{site}/rest/api/3/myself"), headers: vec![("Authorization".into(), format!("Basic {{{{base64:{0}.email:{0}.token}}}}", account.id))], .. })?;
    match me.status {
        200 => Ok(r#"{ "text": { "en": "Connected as Ada" }, "detail": { "en": "12 projects" } }"#.into()),
        _ => Err(r#"{ "title": { "en": "Jira refused this email and token" }, "detail": { "en": "…" }, "field": "token" }"#.into()),
    }
}
```

- **Export `check-account(account) -> result<string, string>`** : ajouté au monde `squadron-extension`, que l'extension compile. Squadron se lie au monde `squadron-core` (les trois exports d'avant) et cherche `check-account` à part dans l'instance : une extension construite avant 1.6.0 se charge toujours, et un test lui répond « This extension does not export check-account ».
- **`contributes.accounts.check: true`** : active le test, demande `wasm`. Sans lui, la fiche garde « Add the account » / Save directs.
- **Compte provisoire** : le test d'un formulaire passe par le même contrôle que l'enregistrement (champs requis, `host` normalisé) ; un champ refusé revient en échec sur ce champ sans appeler le WASM. Squadron crée un compte `trial-xxxxxxxx` (ou garde l'id du compte modifié) avec les valeurs tapées et les secrets en mémoire, jamais écrits ; un secret laissé vide en modification est lu dans le trousseau du compte enregistré. Pendant l'appel, ce compte remplace l'enregistré dans `fetch` : `{{<id>.<champ>}}` donne ses champs, son `host` tapé est joignable, l'ancien hôte ne l'est plus pour ses champs. `host::accounts` ne le liste pas. Le WASM reçoit l'id et les champs `text` et `host`, jamais les secrets.
- **Réponse** : `Ok` = réussi, `Err` = raté, en JSON ou en texte brut. Réussi : `text` (« Connected as … »), `detail` facultatif. Raté : `title`, `detail`, `field` (l'id du champ à corriger, ignoré s'il n'existe pas). Textes en chaîne ou `{ "en", "fr" }`. Une clé `"ok"`, si présente, tranche. Un plantage, un délai dépassé ou une extension arrêtée donnent un échec « The connection failed » avec le message en détail.
- **Quand** : à l'ouverture de Settings (comptes jamais vérifiés dans la session), à l'ouverture de la fiche (tous), sur ↻, et au clic Test the connection. Les résultats restent en mémoire, par extension et par compte, pour le point `--err` de la navigation ; un compte enregistré après un test réussi garde ce résultat.

L'exemple `hello` le montre avec ses comptes GitHub.

### Squadron's activity (API 1.7)

For an extension that draws what Squadron is doing, like the Agent Office (one building per group, one room per project, agents moving between desks, a status wall with Claude's limits). Read only: nothing in 1.7 changes an agent or a project.

```json
"permissions": { "agents": ["activity", "show"], "projects": ["read"], "usage": ["read"] }
```

- **Permissions.** Each one is a line of the approval popup, like `exec` and `network`, and Squadron checks it in Rust on every call and before every event:
  - `agents: ["activity"]`: "Sees all your agents, archived ones included: their names, states, the tools they run and who started them, never their conversations". It is not `agents: ["read"]`: an extension approved for `read` does not see archived agents.
  - `agents: ["show"]`: "Shows one of your agents in Squadron while its panel is on screen".
  - `projects: ["read"]`: "Sees your projects and groups: names, colors and how many agents work in them, never their folders".
  - `usage: ["read"]`: "Sees how much of Claude's session and weekly limits you used, and whether Claude's API answers".
  - `usage: ["stats"]` (API 1.21): "Sees your Claude Code statistics: tokens per hour, project folders, session titles, the large outputs and the plugins you installed".
  - Any other value puts the extension in error. A Squadron older than 0.52 does not load an extension that calls these functions, so it declares `"squadron": ">=0.52.0"`.
- **`host::projects()`**: every project. `id` is opaque and stable: the first 16 hex digits of a SHA-256 of the folder salted with 32 random bytes kept in `<config>/extensions-salt` (mode 0600). WASM never reads it. The hash also takes the extension's id, so two extensions get different project and group ids. Agent ids stay the same for all, so two extensions that work together can still match projects through their agents. An extension that may `exec` a program can read any file of the user, this one and `projects.json` included: the opaque id protects folders from extensions without `exec`. You also get `name`, `color` (`#rrggbb` or none), `group` (opaque id), `archived` (always `false`: projects are no longer archived, they are removed), `active` (the last change of one of its agents, in ms), `week-agents` (distinct agents that changed over the last 7 days, archived ones included) and `agents` (all of them). There is never a folder: `project-dirs` (API 1.29) gives them to an extension that already sees folders.
- **`host::groups()`**: `id`, `name` and `parent`, all ids opaque.
- **`host::all-agents()`**: live and archived agents. `agents()` (1.1) keeps its name and shape, and still lists open agents with their folder for `agents: ["read"]`. Each agent has:
  - `id`, `project` (the opaque id of `projects`), `name`, `since`. `name` is empty while Squadron has not titled the agent yet, since its first name is the first words of the prompt. It loses control and invisible characters (bidi, zero width, line separators, Unicode tags) and keeps 300 characters at most, but an agent can rename itself: a panel shows it as text;
  - `status`: `working`, `waiting`, `done`, `interrupted` or `error`;
  - `waiting`: `question` (`AskUserQuestion`, `ExitPlanMode`) or `permission` (any other request), without its content;
  - `tool`: the name of the running tool (`Bash`, `mcp__jira__search`), never its input;
  - `error`: `crash` (its process stopped or did not start), `api` (Claude's API refused the turn), or `mcp` (an MCP server reported `failed` at start, whatever the status);
  - `by`: the id of the agent that started it with `start_agent`, none when the user did;
  - `archived`.
  Squadron never hands out conversations, prompts, tool inputs or outputs, costs, folders, branches or secrets.
- **`host::usage()`**: `five-hour` and `seven-day` (`utilization` from 0 to 1, `resets-at` in ms), read from Claude Code's `rate_limit_event` as the status bar does. Also `api`, `retries` and `since`. `api` can be:
  - `ok`;
  - `overloaded`, with `retries` = the `attempt` of `system/api_retry` with `error: "overloaded"` or 529;
  - `outage`: an `api_retry` or a failed result with a 5xx status;
  - `offline`: the system says so (`navigator.onLine`), or an `api_retry` got no answer;
  - `signed_out`: an `api_retry` or an assistant line with `authentication_failed`, or a failed result that asks for `/login`.
  A successful result, a `rate_limit_event` or the start of a message brings it back to `ok`.
- **What Squadron cannot know**:
  - Nothing changes while no agent calls the API: an outage that happens while all agents rest shows once one of them sends a request.
  - The 5-hour and weekly windows only refresh when an agent gets an answer.
  - A tool denied by a hook does not show apart from one denied by the user (`permission_denials` does not say who), so there is no `hook` error.
  - An MCP server that fails after start is not seen.
- **`host::show-agent(id)`**: brings the agent to the front, as a click in the list would. An archived agent opens in the archive of its project, read only, with no way to restore it from the API. Squadron refuses it unless all of these hold, so that an extension cannot move the view under the user's cursor:
  - one of the extension's panels is on screen in the agent view, its page of `header.pages` is on screen (since 1.22), or one of its panel windows is open and not minimized;
  - that panel or window holds the focus, because the user clicked in it, and the pointer is still over it;
  - the panel sent a message less than 2 s ago;
  - the last call was more than a second ago, a limit that survives a crash of the extension.

  Clicks and keys are then ignored for 400 ms, so that a second click or a key meant for the panel never lands on the view that replaced it, and the message box of the shown agent does not take the focus.

  The panel's page loads again beside the shown agent, and moving to another project hides it when that project does not have it open. A panel window stays open, and Squadron's main window comes to the front over it.
- **Folders kept from the other events**: since 1.7, every event (`agent.done`, `agent.waiting`, `panel.message`, `settings.message`, `new-agent.started`) gives an extension that has neither `agents: ["read"]` nor `exec` the agent with an empty `dir` and the opaque id as `project`, and `agent.waiting` gives `{ "kind": "permission" }` or `{ "kind": "question" }` instead of the text of the request. An extension with `exec` keeps the folders and the text of `agent.waiting`: it can read every file of the user anyway, conversations included, and Jira needs the agent's folder to run `claude` there. The name of an agent Squadron has not titled yet is empty in these events for every extension. `run` and `call-tool` follow the same rule since 1.7.
- **Paths of the data folder**: `data-dir` and the `path` of `download` give `~/…` instead of the home folder to an extension that has neither `exec` nor `agents: ["read"]`, so the account name stays out. `open-file` takes such a path, and refuses any path outside the data folder with one message, whether it exists or not.
- **Acting on an agent**: `insert-prompt` and `open-new-agent` only work on the agent on screen since 1.7, now that `all-agents` lists every id. From a page, with no agent on screen, `show-agent` first brings the agent there (since 1.22), and `open-new-agent-in` opens the window in a project without an agent. Both still need the user: the text waits in the message box, the window waits for Start. `start-agent-in` (since 1.38) starts the agent without the window, after a click in the extension's panel. A call for another agent is dropped, with a warning in the window's console.
- **`<ticket>` blocks in the message box** (Squadron 0.73): a `<ticket source="…" key="…" url="…">…</ticket>` block that `insert-prompt` adds, or that the user pastes, leaves the editable text and shows as a chip above the box, as in the conversation (`TicketChip.svelte`): the logo of `source`'s extension, the key, the title from the block's first line `# KEY Title`, `url` opened on click (the extension's page with `"tickets": true`, API 1.33), ✕ to remove it. On send, the whole blocks go after the text, in the order they came in (`withTickets` in `ticketBlocks.ts`); the saved draft keeps them. Before 0.73 the raw block stays in the box, and the agent gets the same message. The `context` key of a draft takes the same block, sent without being shown in the New agent window.
- **Events**, with `agent` empty and `data` in JSON, snake_case keys:
  - with `activity`: `agent.status` (the agent of `all-agents`, when any field changed), `agent.started` (a new agent, with `by`), `agent.archived` and `agent.message` (`{ "from", "to", "count" }`, when an agent sent `count` messages to another through `message_agent`, never their text);
  - with `projects`: `project.added`, `project.changed` (name, color or group) and `project.removed` (the project); `project.archived` is no longer sent, and `groups.changed` (`{ "groups": [ … ] }`);
  - with `usage`: `usage` (what `usage()` returns).
- **No flood**:
  - The window compares a snapshot of agents, projects and usage once a second and sends only the differences, and only when an extension holds the permission.
  - Rust gives each extension at most one batch a second, with the latest state of each agent or project only. Messages are counted by pair, and a batch holds 4096 keys at most.
  - An extension slower than the flow does not pile up events: they merge in its inbox until it is free.
  - `panel-post` and `settings-post` deliver at most 200 messages and 4 MB a second to each page and drop the rest of that second, with a line in the log. `panel-post` only reaches a panel of `contributes.panels`. These limits, like the one of `show-agent` and the 500 ms during which `projects`, `groups`, `all-agents` and `usage` answer from memory, survive a crash of the extension.
  - `panel.message` and `settings.message` come at most 100 times a second per extension, 1 MB each, and at most 50 of them or 8 MB wait for a busy extension: the rest is dropped.
- **Panels**:
  - A panel reaches only its own extension.
  - `squadron.send(value)` gives the WASM `panel.message` with `{ "panel", "message" }`. The WASM answers with `host::panel-post`, calls `show-agent` for an Open agent button, and keeps what the panel wants to save with `host::state-set`. A layout seed, the seed to start with, or "a new one each time" fit there, 1 MB at most. `data-dir` serves `exec` and is not needed for this.
  - New in 1.7: `panel.closed` with `{ "panel" }` when a panel closes, so that the WASM stops relaying. The panel belongs to the view of the shown agent: showing another agent or project closes it and loads its page again beside the new one, which sends a first message (`ready`) again. A page keeps what must survive that (camera, selection) through the WASM.
  - The extension's name and the titles of its panels refuse control, bidirectional and invisible characters, so that a full screen window cannot pass for Squadron under a hidden name.
  - A panel with `"window": "floating"`, `"maximized"` or `"fullscreen"` opens in its own window and does not reload when the shown agent changes. Its `panel.message` carries the agent shown in the main window, or none on the overview or while the window is minimized or hidden. `panel.closed` comes when the user closes the window. A minimized or hidden window sets `document.hidden` in the page, so the page can stop drawing; a window merely covered by another one stays visible to the page.

The WIT of 1.7.0 adds the records `project`, `group`, `agent-activity`, `usage-window` and `claude-usage`, and the imports `projects`, `groups`, `all-agents`, `usage` and `show-agent` (`extensions/api/wit/squadron.wit`). No export changes, so an extension built against 1.0 to 1.6 still loads: this was checked by loading Hello built against 1.6.0 into the 1.7 host.

### Unread agents (API 1.8)

- **`host::unread-agents()`**: the ids of the live agents the user has not read since their last turn, the dot of the agent list. Same permission as `all-agents` (`agents: ["activity"]`), same data, read once for both within 500 ms. An archived agent is never unread.
- **Events**: `agent.status`, `agent.started` and `agent.archived` carry `unread` (`true` or `false`), so marking an agent read or unread, or opening it, sends `agent.status`.
- `agent-activity` keeps its fields: a field more in a record would stop an extension built against 1.7.0 from loading. For it, the WIT of 1.8.0 adds the import `unread-agents` and no field.

### Forge providers (API 1.8)

For an extension that gives Squadron the pull requests and pipelines of a code host, GitHub first. The full contract, with the manifest's `contributes.forge` (`remotes`, `links`, `calls`, `verdicts`) and the JSON of each call, is `docs/contract.md` of squadron-github.

```rust
fn forge(call: String, input: String) -> Result<String, String> {
    match call.as_str() {
        "me" => forge::answer(&Person { name: "Ada".into(), ..Default::default() }),
        _ => Err(forge::unsupported(&call)),
    }
}
```

- **Export `forge(call, input) -> result<string, string>`**: added to the world `squadron-extension` and looked up apart, like `check-account`: an extension built before 1.8.0 still loads, and a forge call gets "This extension does not export forge". The crate's default answers `{ "code": "unsupported" }`.
- **Calls**: `pull`, `numbered`, `lists`, `remarks`, `me`, `reply`, `resolve`, `post`, `merge`, `update`, `runs`, `people`, `reviewers`. `input` is `{ "host", "repo", "groups", "args" }`, never the raw remote, which can hold a token. The types are in `squadron_extension_api::forge`, every field with a default, so a field added later needs no WIT change.
- **Errors**: plain text, or `{ "code", "title", "detail" }` with texts as strings or `{ "en", "fr" }`. `account` leads the user to Settings › Pull requests, `unsupported` hides the feature.
- **Pool**: forge calls run on up to 4 instances of the extension, made on demand and dropped when it reloads. A fifth call waits for a free one. Events, `run`, `call-tool` and `check-account` stay on the main instance, which never takes a forge call. Pool instances get no `started` and no events, and their `set-timer` is ignored. A call identical to one in flight (same call and input) gets its answer instead of running again.
- **State**: one map per extension, shared by every instance and written through to its file. Memory is never shared. `state-get` then `state-set` of one key is not atomic across instances: keep a key per thing rather than a counter that several calls bump.
- **Limits per call**: 150 s to answer, 5·10⁹ fuel, 64 MB per instance, 30 s and 8 MB per `fetch`. A trap replaces that instance only and shows on the extension's card. A change of permissions reaches the pool on its next call.

### Opening a panel (API 1.9)

- **`host::panel-open(panel)`**: opens one of the extension's panels, as the item `{ "panel.open": "<id>" }` does, without a click and never closing it: an open one comes to the front. A panel with `window` opens in its own window, another beside the agent on screen. No permission.
- **Errors**: a panel missing from `contributes.panels`, answered by the host without reaching the window, and a panel without `window` while no agent is on screen (overview, board or pull requests shown, or no agent).
- **Launch**: called from `started`, it waits until the splash is gone and the agents are restored, up to 150 s, then opens. It works the same from `options.changed`, `settings.message`, `timer` and `panel.message`.

### Values to copy (API 1.10)

- **`fields[].copy`** in `contributes.accounts`: optional list of one-line strings, each once, such as the scopes a token needs. In the account form, Squadron shows each value as a button under the field's hint; a click copies it and the button reads "Copied" for 1.5 s.
- Manifest only, no WIT change: the WIT of 1.10.0 only bumps its version. An older Squadron ignores `copy` and shows no buttons.

### Pull request of a run (API 1.11)

- **`forge::Run.pull`**: optional number of the pull request a run checks. Squadron shows it as `#N` with the pull request's title on the run's card and counts the run under "PR checks" rather than "Pipelines". Left empty, a run whose `event` is a pull request event (`pull_request`, `pull_request_target`, `merge_request_event`, `pullRequest`, `pullrequest`) or whose `branch` is the head of an open pull request still counts as a check.
- No WIT change: the WIT of 1.11.0 only bumps its version. An older Squadron ignores `pull`.

### Several requests at once (API 1.12)

- **`host::fetch-many(requests) -> list<result<response, string>>`**: sends the requests up to 8 at a time and answers in their order. In Rust, `host::fetch_many(&[Request])`. A WASM instance has no threads, so `fetch` runs one request after the other; this one lets a forge call such as `lists` read the statuses and threads of 150 pull requests within its 150 s.
- **Rules**: each request follows those of `fetch`: `permissions.network` or an account's `host`, `{{…}}` and `{{base64:…}}` in headers, secrets scrubbed from what comes back, redirects, 30 s and 8 MB. A refused or failed request fails alone, the others still answer.
- **Time**: a request waiting for its turn when the call's 150 s run out fails with "The call ran out of time before this request was sent.", and one already sent stops by then. The answers together go into the instance's 64 MB: split a batch whose bodies could pass that.
- An extension that imports `fetch-many` does not load in a Squadron older than API 1.12.

### Chips on an agent's row (API 1.15)

- **`host::set-agent-chips(agent, chips)`**: puts the extension's chips on the row of an agent, in place of those it put before, `[]` removing them. In Rust, `host::set_agent_chips(&agent.id, json)`. `chips` is a JSON list of 8 at most, each `{ "key": "…", "title": "…" }` with optional `url` (`https://…` only, opened on click, or the extension's page with `"tickets": true`, API 1.33), `tone` (`ok`, `err` or `info`: a dot in `--ok`, `--err` or `--remote-dot` before the key) and `logo` (`false` leaves the extension's logo out, the extension deciding for each chip). The key is trimmed and cut at 40 characters.
- **On the row**: one chip at a time on the state line, then `+N`, which lists them all with their titles. The chips of every extension take turns on a shared clock, the draft `link` first; a chip with `tone` `err` stops the turn on itself. Settings › Preferences › Agent list sets the transition (Off, Fade, Roll down, Roll up), the interval and whether every row turns or only the selected one; reduced motion shows the first chip.
- **Rules**: no permission needed, an extension only touching its own chips. The chips stay with the agent across restarts. A call with bad JSON, more than 8 chips, a chip without `key` or `title`, or an unknown agent is dropped, with a warning in the main window's console. The draft `link` of `open-new-agent` takes `tone` and `logo` too and becomes the agent's first chip.
- An extension that imports `set-agent-chips` does not load in a Squadron older than API 1.15.

### Secrets for programs, captured tokens and the account form (API 1.16)

- **Secrets on standard input**: `permissions.exec` also takes `{ "program": "java", "secrets": true }` next to plain names. Such a program asks for two grants, `exec:java` and `exec-secrets:java`, and the approval says "java receives secrets on its standard input". `host::exec-input` then resolves `{{account.field}}` and `{{secret-id}}` in `input` with the rules of `fetch`, never in `args` or `env` (readable in `/proc`). A placeholder that resolves for an undeclared program fails the call; one that resolves to nothing passes as is. A field of an account with a `host` field never goes to a program. The values used are replaced with `[secret]` in stdout and stderr.
- **Form bodies**: with `content-type: application/x-www-form-urlencoded` (any case, `; charset` allowed), `{{…}}` in the body is resolved and percent-encoded with the rules of headers, and the values are scrubbed from the answer, raw and encoded. Other bodies go as they are.
- **`host::fetch-capture(request, account, fields)`**: sends like `fetch`; on a 2xx JSON object answer, each listed top-level key that holds a non-empty string is saved into the keyring as the given field of `account` and replaced with `[secret]` in what the WASM gets. `fields` pairs a JSON key with a field id, like `[("refresh_token", "refresh-token")]`. Each field must be of kind `captured`, the account must exist, and an account with a `host` field only captures from that host, even when `permissions.account-hosts` sends its fields to other hosts (API 1.32). The next `fetch` uses the captured value through `{{account.field}}`.
- **`captured` fields**: a field kind of `contributes.accounts.fields` that the user never types. It is never required, and saving the form keeps it. Removing the account drops it. Since Squadron 0.74, the form shows one line for all of them: "Sign-in · after you save, the service opens in your browser", then "Signed in" once one of them is set; their `label` and `hint` are not shown.
- **`host::open-account(account, values) -> result<string, string>`**: opens Settings on the extension's page with its account form unfolded, `account` to edit one (none to add), `values` a JSON object of text or host fields to prefill. Answers at once with a form id; the extension's `on-event` later gets `account.form` with `{ "form": id, "account": saved id }` or `{ "form": id, "error": "…" }` when the user cancels, closes Settings or another `open-account` of the same extension replaces it. Async, so the extension's single worker keeps serving its events, tools and panels while the user types.
- An extension that imports `fetch-capture` or `open-account` does not load in a Squadron older than API 1.16; the object form of `permissions.exec` and the `captured` kind are refused by an older Squadron's manifest check.

### Account form in one column, field groups (Squadron 0.74)

No API change: the extension declares `"squadron": ">=0.74.0"` to rely on it.

- Each field of `contributes.accounts.fields` takes the full width, in the order of the manifest.
- **`group`**: an optional `Text` on a field. Consecutive fields with the same `group` show together in a block titled with it: `{ "id": "client-id", "label": { "en": "Client ID" }, "group": { "en": "Google OAuth client", "fr": "Client OAuth Google" } }`. An older Squadron ignores the key.
- `captured` fields show as a single sign-in line, see above.

### JSON escaping, forgetting captured fields, tools without secrets (API 1.17)

- **`{{json:<name>}}`**: wherever `{{…}}` is resolved (headers, form bodies, `exec-input`), gives the value escaped for a JSON string, without the quotes: `"password":"{{json:acct.password}}"`. The raw and escaped values are both scrubbed from the answer.
- **`host::forget(account, field)`**: removes a `captured` field from the account and from the keyring, so that the extension can ask for a new sign-in after the service revoked a refresh token. Refuses a field of another kind.
- **`host::account-secrets(account) -> list<string>`**: the ids of the `secret` and `captured` fields that are set, never their values. Inside `check-account` it answers for the account under test, saved or not. The `account` record is unchanged, so extensions built against older versions still load.
- **Tools with `command`** no longer receive `SQUADRON_<SECRET>` environment variables.

### OAuth in the browser (API 1.18)

`host::authorize(account, url, field) -> result<string, string>` runs an OAuth authorization with a loopback redirect. Squadron binds a free port of `127.0.0.1`, replaces `{{redirect}}` in `url` by `http://127.0.0.1:<port>/`, URL-encoded, and `{{state}}` by a value it generates, checks that `url` is https to the account's host or a host of `permissions.network`, opens it in the browser and returns the redirect address at once. `field` is of kind `captured`.

When the browser comes back on `/` with the right `state`, Squadron keeps `code` in `field` through the keyring, answers a page that says the tab can be closed, and sends `account.authorized` with `{ "account", "field" }`. A refusal from the service (`error`), 5 minutes without answer, or a new `authorize` of the same extension end it with `{ "account", "field", "error" }`. A wrong `state` or another path gets an error page and the wait goes on.

The extension then exchanges the code with `fetch-capture`, `code={{<account>.<field>}}` and `redirect_uri` set to the returned address in a form body, captures the tokens into other `captured` fields, and drops the code with `forget`. PKCE stays in the extension: it puts `code_challenge` in `url` and keeps the verifier in its state. A service that needs an exact registered redirect, port included, cannot use it.

### Files in a tool's result (API 1.19)

`host::tool-file(path) -> result<_, string>`, called while `call-tool` runs, adds a file of the extension's data folder to the tool's result, after its text, so the agent sees it without a `Read` outside its project (which asks for permission). `path` is what `download` or `data-dir` gives, `~/…` included; `inside_data` checks it as for `open-file`, symlinks resolved. The type comes from the first bytes: PNG, JPEG, GIF and WebP become MCP `image` blocks, 5 MB at most each; a PDF becomes an embedded `resource` with a `blob`, `application/pdf`, and the URI `extension-data:///<path in the data folder>`. 8 files and 20 MB at most per call. Squadron keeps them in Rust (`Tools::attach`, under the MCP call id) and never sends them through the webview. They are dropped when `call-tool` fails, and refused outside it; `shareTool` and `releaseTool` ignore them.

Claude Code resizes the images. It inlines a PDF as a `document` only when its host sets an inline PDF size, which a local session does not: there the PDF is saved to a file of Claude Code's own and the agent gets its path.

### Keys, editor, bundled programs and vignettes (API 1.20)

- **`keys`** on an item of `agent.tools`, `agent.menu` or `menu.squadron`: `"Ctrl+Shift+G"`, `"F9"`, written as Squadron shows its shortcuts (`Ctrl`, `Alt`, `Shift`, `Meta` in that order, then the key, a letter in upper case). It needs `Ctrl`, `Alt` or `Meta`, unless the key is `F1` to `F24`. The item runs as if clicked, on the agent on screen, from anywhere but the terminal and the code editor; the message field counts. Squadron's shortcuts, including the ones the user rebound, come first; a held key does not run it again; nothing runs while a dialog is open. When two items share keys, the first one in the spotlight order wins. `keyedItem` (`extensions.ts`) finds the item, `extensionKeys` (`App.svelte`) runs it.
- **`{agent.id}` and `{agent.dir}`** in `prompt.insert` are replaced when the text is inserted (`promptOf`).
- **`host::open-in-editor(agent, path, line)`**: opens `path`, relative to the agent's folder (its worktree when it has one) and made of plain names (checked in Rust), in Squadron's editor of the project of `agent`, at `line` from 1. Only for the agent on screen, like `insert-prompt`; otherwise a warning in the console. A worktree inside the project opens as `<worktree>/<path>` in the project's editor; a worktree outside the project gives a warning in the console. `revealFile(project, path, line)` keeps the line in the workspace (`goto`) until the editor jumps there.
- **Bundled programs**: in `permissions.exec`, a path starting with `./`, made of plain names (`./bin/review.sh`, `{ "program": "./tool", "secrets": true }`), names a program of the extension folder. Rust resolves it against the folder, symlinks included, and refuses it outside; the popup shows the path as written. Without a shell: the file must be executable, with its shebang for a script.
- **`host::set-vignette(item, html, width)`**: draws `html` in place of the badge of an `agent.tools` button, 18 px high and `width` px wide (1 to 120), an empty `html` removing it; a vignette wins over a badge. HTML and CSS only, 16 KB at most. `ExtensionVignette` puts it in an `<iframe sandbox="" srcdoc>` with `pointer-events: none`, after a CSP meta `default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:` and the variables of extension pages (`PAGE_THEME`), so no script runs (a loop could freeze the whole window when the frame shares its thread, as under WebKitGTK), nothing is fetched and every click goes to the button. Squadron's DM fonts do not reach it: `font-family: var(--sans)` falls back to the system's.
- **`host::set-waiting(item, count, detail, project)`**: says that `count` things wait for the user behind an item, 0 clearing it. The count adds to the outline badge of the Overview tab and the item gets a row at the top of the Overview (copper count, label, `detail` of one line and 60 characters at most, checked in Rust, the project when given, "Open" running the item, in that project with its agent on screen when given). With `project`, the project's folder, as an agent's `project` gives it (not the id from `projects()`), the count also adds to that project's tab badge, which rings like a project with a waiting agent; an unknown path only reaches the Overview. When a count grows and the tab signal is the sound, Squadron chimes. One `set-waiting` per item, the last one wins.

### Usage statistics (API 1.21)

- **`host::usage-stats()`**, with `usage: ["stats"]`: the JSON of the Usage page, so that it can live in an extension. The main window answers `usage-stats` (`extensionFeed.svelte.ts`) with `usage_stats` (`hours`, `sessions`, `bigs`, project folders and session titles in clear), `plugins` (`id`, `name`, `enabled`, `hooks` for enabled ones, from `plugin_details`) and `compact_window`. Read only: disabling a plugin or setting the auto-compact stays in Squadron. The Rust host waits 120 s instead of 10, the first call reading every transcript.

### Per-project badges, notifications to a page, acting from a page (API 1.22)

An extension that calls these needs Squadron 0.72 and declares `"squadron": ">=0.72.0"`.

- **`host::set-project-badge(item, project, badge)`**: the badge of `item` on the agents of `project`, the project's folder as an agent's `project` gives it (not the id from `projects()`), as `set-waiting` takes it. It shows on the `agent.tools` button and in the `agent.menu` of those agents, and on the `agent.tools` button of the project view; elsewhere, and for the other projects, the badge of `set-badge` stays. `badge` none removes it and brings back the badge of `set-badge`. It goes through the same `set-badge` call, with a `project` field, and lives in `extensions.shown[key].badges`.
- **Notifications** (every version): the title starts with the extension's name, `Jira · …`, unless it already does, and on Linux the notification shows the extension's logo (the SVG file of `logo`, as the notification's icon). The app name stays Squadron's: the Tauri plugin builds the notification without exposing it, Windows takes an `AppUserModelID` registered by the installer, and macOS shows the app that sends it. The logo does not show on Windows nor macOS, where the plugin only passes an icon to Linux. The switch "Extensions can notify you" still decides.
- **`host::notify-page(title, body, page, data)`**: like `notify`, and a click opens `page`, an item id of the extension's `header.pages`, as the menu would (in its window when the user moved it there), then sends the event `notification.clicked` with `{ "page", "data" }`. `data` is JSON, 4 KB at most, checked in Rust. The page may still be loading when the event comes: the WASM keeps what to show and posts it once the page says it is ready. An unknown `page` gives a notification whose click opens the extension's settings, with a warning in the console.
- **`host::open-new-agent-in(project, draft)`**: `open-new-agent` in the project `project`, a folder as for `set-project-badge`, with or without an open agent. Since it moves the view, it is refused unless the gesture of `show-agent` holds (its panel, page or panel window focused and under the pointer, a message less than 2 s ago), and it shares its limit of one call a second. The draft's events (`new-agent.started`, `new-agent.closed`, `new-agent.regenerate`) come as for `open-new-agent`, and the window still waits for Start. An unknown folder is refused.

### Links in pages (Squadron 0.73)

No API change: the extension declares `"squadron": ">=0.73.0"`.

- A left click on an `<a href="https://…">` in a panel, a page of `header.pages`, a panel window or the settings page opens the link in the system browser. `kit.js` catches the click and posts `{ squadron: 'open', url }`; the host frame opens it (`open_link`) only when it is `https://`, the frame holds the focus, and once a second at most. Other links do nothing, as before.

### Writing a file (API 1.23)

An extension that calls it needs Squadron 0.74 and declares `"squadron": ">=0.74.0"`; an older Squadron does not load it.

- **`host::save-file(name, bytes) -> result<string, string>`**: writes `bytes` to `name` in the extension's data folder and gives its path, as `saved-file.path` of `download`, to pass to `open-file`. `name` follows the rules of `download` (a relative path of plain names, none starting with `.`); 200 MB at most; an existing file is replaced, through a temporary file renamed once written. For bytes the WASM decoded itself, such as a Gmail attachment that the API returns in base64url inside JSON.

### Project tabs (API 1.24)

An extension that calls it needs Squadron 0.74 and declares `"squadron": ">=0.74.0"`; an older Squadron does not load it.

- **`host::project-tabs() -> result<list<project-tab>, string>`**, with `agents: ["read"]`: the projects whose folder exists, in the order of their tabs, pinned ones first, those without an open agent included. Each `project-tab` gives `dir` (the folder, as `agent.project` gives it and `open-new-agent-in` takes it), `name`, `color` (`#rrggbb` when the user chose one), `pinned` (the project's tab, not an agent) and `agents` (its open agents, archived ones aside). Unlike `projects` (`projects: ["read"]`), it gives the folder, which `agents: ["read"]` already reveals.

### Save as, reveal a file (API 1.25)

An extension that calls them needs Squadron 0.75 and declares `"squadron": ">=0.75.0"`; an older Squadron does not load it.

- **`host::save-as(name, bytes) -> result<string, string>`**: opens the system Save dialog in the user's Downloads folder, the last name of `name` suggested, and returns an id at once while the dialog stays open. `name` follows the rules of `save-file`; 200 MB at most. Once the user chose, Squadron writes `bytes` there, replacing the file the dialog confirmed, and sends the event `file.saved` with `{ "id": "…", "path": "…" }`, `{ "id": "…", "cancelled": true }` or `{ "id": "…", "error": "…" }`. The WASM never picks the path. Refused unless the gesture of `show-agent` holds (a message from one of the extension's panels or pages less than 2 s ago, while it is on screen and has the pointer over it), and while another Save dialog is open. The bytes wait in `.saving/` of the data folder until the dialog closes.
- **`host::reveal-file(path)`**: shows a file of the extension's data folder, as `save-file` or `download` gives its path, in the system file manager. Same rules as `open-file`.

### Hide an item for one project (API 1.26)

An extension that calls them needs Squadron 0.75 and declares `"squadron": ">=0.75.0"`; an older Squadron does not load it.

- **`host::set-project-item-hidden(item, project, hidden) -> result<_, string>`**, with `agents: ["read"]`: hides `item`, one of the extension's `agent.tools` items, for the project `project` only, its folder as `project-tabs` gives it, or shows it there again. In that project, the item leaves the bar of `agent.tools` and the `agent.menu` of its agents, and the bar of its project view; the extension's panel of that item closes if it is open there. Settings › Layout still hides an item everywhere, and Customize still shows every item. It is the user's choice, kept in `projects.json` under `items_hidden` (`<extension>.<item>`), so an extension only calls it from a gesture of the user: a Hide or Show button of its panel, page or settings. An item that is not one of its `agent.tools` items, or a folder that is no project, is refused. To show an item only where the extension's own data says it applies, without a gesture, see `set-item-projects` (API 1.30).
- **`host::item-hidden-projects(item) -> result<list<string>, string>`**, with `agents: ["read"]`: the folders of the projects where `item` is hidden, to list them with a Show button.

### Banners (API 1.27)

An extension that calls it needs Squadron 0.77 and declares `"squadron": ">=0.77.0"`; an older Squadron does not load it.

- **`host::set-banner(banner) -> result<_, string>`**: shows the extension's banner at the top of the main window, under the header, whatever the view (an agent, the Overview, a page of `header.pages`), replacing the one it showed before; none removes it. One banner per extension. `banner` is JSON, checked in Rust (`check_banner`) before the window sees it: `text` (required, 80 characters at most) and `detail` (120), each a string or `{ "en", "fr" }`; `tone`, `info` (default) or `urgent`, drawn in the colors of what waits for the user and put first; `at` and `expires`, seconds since 1970: Squadron shows the time to `at` ("in 5 min", "now", "3 min ago") and updates it without waking the extension, and drops the banner once `expires` passes, even if the extension stopped; `icon`, one of the icons of items, the extension's logo by default; `actions`, 0 to 3 `{ "id", "label", "url", "keep" }`, `label` 24 characters at most, `url` `https://` only, opened in the browser, the first being the main button, a click removing the banner unless `keep`; `close`, a label in place of ×; `data`, JSON of 4 KB at most. The main window answers (`answerBanner`, `banners.svelte.ts`): it refuses an unknown `icon`, and every banner with `banners are off` when the user turned the extension's banners off, so that the extension falls back to `notify`.
- **Events**: `banner.action` with `{ "action", "data" }` after its `url` opened, `banner.closed` with `{ "data" }` when the user closed the banner or turned the extension's banners off. Neither comes when the extension removes it, nor when `expires` passes.
- **Display** (`ExtensionBanners.svelte`): one banner at a time in a 44px strip under the header (default), urgent ones first, then the most recent, with a `‹ 1/2 ›` pager; with several, the strip rolls down to the next every 6 s, paused on hover or while its menu is open, and never away from an urgent one. Or up to three cards on the right, under the header. The user picks Strip or Card in the banner's ⋯ menu, for every extension, kept in localStorage. Detached extension windows show no banner.
- **Turning them off**: Settings › Extensions › the extension › Options gets a "Banners at the top of Squadron" switch once the extension has called `set-banner` (remembered in localStorage), or from the banner's ⋯ menu. The list lives in `settings.json` under `banners_off`. No permission to declare.
- The example `hello` shows one from its agent menu, "Show a banner": a meeting in 5 minutes, then started, then removed.

### Platform (API 1.28)

An extension that calls it needs Squadron 0.80 and declares `"squadron": ">=0.80.0"`; an older Squadron does not load it.

- **`host::platform() -> string`**: `<os>-<arch>` of the machine Squadron runs on, from Rust's `std::env::consts` (`linux`, `macos`, `windows`; `x86_64` read `x64`, `aarch64` read `arm64`): `linux-x64`, `macos-arm64`, `windows-x64`… An extension that bundles a native program per system lists each one in `permissions.exec` (`./bin/engine-linux-x64`, `./bin/engine-windows-x64.exe`…) and runs the one of `platform()`. No permission to declare.

### Interface language (API 1.31)

An extension that calls it needs Squadron 0.86 and declares `"squadron": ">=0.86.0"`; an older Squadron does not load it.

- **`host::lang() -> string`**: the language of Squadron's interface, `en` or `fr`, the one its pages get from `squadron.language`: the user's choice in Settings › Preferences, or the system's when they left it to the system. It changes as soon as the user changes it, so read it at each use rather than once on `started`. No permission to declare.

### Starting an agent from a panel (API 1.38)

An extension that calls it needs Squadron 0.96 and declares `"squadron": ">=0.96.0"`; an older Squadron does not load it.

- **`host::start-agent-in(project, draft) -> result<string, string>`**: starts an agent at once in the project `project`, a folder as for `open-new-agent-in`, and returns its id, for example a "Give to an agent" button that links the ticket to the agent and sets its chips right away. `draft` is the JSON of `open-new-agent`, of which only `name`, `text` (required), `goal`, `context` (added after `text`) and `link` (the agent's first chip) are read. No window opens and the view does not move, so the panel that called it stays open and keeps its state; no `new-agent.*` event comes. From a panel beside an agent, `project` must be that agent's project; from a page or a panel window, any project. Same guard as `open-new-agent-in` (the gesture of `show-agent`), with which it shares its limit of one call a second. No permission to declare. An error for an unknown folder, a draft without `text`, or a call without the gesture.

### Reviewers of a pull request (API 1.37)

An extension that answers these calls needs Squadron 0.95 and declares `"squadron": ">=0.95.0"`. An older Squadron never sends them and ignores the new fields.

- **`forge::Reviewer.id`** and **`forge::Person.id`**: the identifier the forge takes to ask or drop a reviewer (GitHub login, GitLab user id, Bitbucket uuid, Azure DevOps id). **`forge::Person.login`**: the handle shown under the name, left empty when it is the name.
- **`people`** (`forge::PeopleArgs { number, query }`) answers a `Vec<Person>`: who can be asked to review pull request `number`, filtered by `query` (empty: the forge's suggestions or the first members), 50 at most, without its author.
- **`reviewers`** (`forge::ReviewersArgs { number, add, remove }`) asks the people of `add` and drops the pending requests of `remove`, by their `id`, then answers `{}`. Squadron fetches the pull request again afterwards: `Reviewer.verdict` is `waiting` for a pending request.
- Squadron shows the reviewers of the user's own pull requests as a button that manages them only when the manifest's `calls` has both `people` and `reviewers`, and only drops a reviewer whose verdict is `waiting`.

### Binary request bodies (API 1.36)

An extension that calls it needs Squadron 0.94 and declares `"squadron": ">=0.94.0"`; an older Squadron does not load it.

- **`host::upload(request, body) -> result<response, string>`**: sends `body`, a `list<u8>`, as the request body, for an image, a PDF or a `multipart/form-data` the extension builds itself, boundary in its `Content-Type`. Same rules as `fetch` (hosts of `permissions.network` and of the accounts, `{{…}}` in the headers, `[secret]` in the answer, pauses on 429), for at most 120 s and 200 MB sent, 8 MB answered. `{{…}}` stays as it is in `body`. A `request.body` is refused.

### Pull requests that merge themselves (API 1.35)

An extension that uses it needs Squadron 0.91 and declares `"squadron": ">=0.91.0"`. An older Squadron ignores the field.

- **`forge::Pull.auto_merge`**: `true` when the forge will merge the pull request by itself once its checks pass (GitHub auto-merge, GitLab "merge when pipeline succeeds", Azure DevOps auto-complete). Squadron then shows an agent waiting for that pull request to be merged as a background task, "PR #n · merges itself once checks pass", rather than as waiting for the user. A failing check, or the field back to `false`, puts the merge back on the user. Defaults to `false`: send it in `pull`, `numbered` and `lists`.

### Ticket chips previewed in a dialog (API 1.34)

An extension that uses it needs Squadron 0.91 and declares `"squadron": ">=0.91.0"`. An older Squadron ignores the key: its chips open its `tickets` page, or their `url` in the browser.

- **`"tickets": true`** on one of the extension's `contributes.panels`, with `wasm`: a click on one of its chips (the same chips as for a `tickets` page, below) opens a 640px dialog in the middle of the window instead. Squadron draws the header (the extension's logo, the chip's key and title, ×) and the footer ("Shown by the … extension" and, when the extension also has a `tickets` page, an "Open in …" button that opens it as below); between them, the panel's page, 560px high at most. Escape, × or a click outside closes it, and the panel gets `panel.closed`.
- Once the page is loaded, the WASM gets the event `ticket.preview` with `{ "panel", "key", "url" }`, `agent` empty. It reads what to show from `url` and sends it to the page with `panel-post`; the page draws it, a skeleton until then. One dialog at a time: a click on another chip replaces it.
- The page is a panel like the others (`squadron.send`, `panel-post`, theme, language), so give it its own panel rather than the one of the side panel: both would get the same `panel-post`.
- `key` and `url` come from text the extension may not have written, as for `ticket.clicked`: check them before use.
- More than one panel with `tickets`, a value other than `true` or no `wasm` make the manifest invalid.

```json
"panels": [{ "id": "thread", "title": { "en": "Thread" }, "page": "panel/thread.html", "tickets": true }]
```

### Ticket chips opening a header page (API 1.33)

An extension that uses it needs Squadron 0.91 and declares `"squadron": ">=0.91.0"`. An older Squadron ignores the key: its chips keep opening their `url` in the browser.

- **`"tickets": true`** on one of the extension's `header.pages` items, with `wasm`: a click on one of its chips opens that page as the Extensions menu does (in its own window when the user moved it there), then sends the event `ticket.clicked` with `{ "page", "key", "url" }`. Its chips are the `<ticket>` blocks whose `source` is the extension's id, the chips it puts on agent rows with `set-agent-chips`, and the `link` of its `open-new-agent` drafts. Only chips with a `url` are clickable.
- An extension only handles its own chips: no extension can take the `source` of another. Without such a page, the click opens `url` in the browser.
- The click is the user's, in Squadron: no gesture limit as for `page-open`. The page may still be loading when the event comes: the WASM keeps what to show and posts it once the page says it is ready.
- `key` and `url` come from text the extension may not have written: a `<ticket>` block can be pasted by the user or written by an agent with any `source`. Check them before use, and read the extension's own ids from `url`: the `key` of an agent chip is trimmed and cut at 40 characters.
- More than one item with `tickets`, a value other than `true`, another slot or no `wasm` make the manifest invalid.

```json
{ "slot": "header.pages", "id": "mail", "label": { "en": "Gmail" }, "action": { "panel.open": "mail" }, "tickets": true }
```

### Fields of an account on other hosts of its service (API 1.32)

An extension that uses it needs Squadron 0.86 and declares `"squadron": ">=0.86.0"`. An older Squadron ignores the key: the fields of a bound account then only go to its own host.

- **`permissions.account-hosts`**: a host of `permissions.network` mapped to other hosts of `permissions.network`. The fields of an account whose `host` field holds that host also go to those hosts through `{{account.field}}`. A service that logs in on one host and serves its APIs on others, like Google, keeps its captured token in the keyring:

```json
"permissions": {
  "network": ["oauth2.googleapis.com", "sheets.googleapis.com", "www.googleapis.com"],
  "account-hosts": { "oauth2.googleapis.com": ["sheets.googleapis.com", "www.googleapis.com"] }
}
```

- Only an account whose typed host equals the key is concerned: an account on a site the user typed, like `acme.atlassian.net`, stays bound to its own site. A key or a target missing from `permissions.network` makes the manifest invalid.
- Each pair is a permission of its own on the install screen ("Fields of an account on oauth2.googleapis.com also go to sheets.googleapis.com"), and an update that adds a pair asks again.
- `fetch-capture` still captures only from the account's host, and `exec-input` still never hands the fields of a bound account to a program.

### Header pages and project folders (API 1.29)

An extension that calls these functions needs Squadron 0.81 and declares `"squadron": ">=0.81.0"`; an older Squadron does not load it.

- **`host::page-open(page) -> result<_, string>`**: opens `page`, the id of one of the extension's `header.pages` items, as the Extensions menu does: in its own window when the user moved it there, otherwise in the main window. For example the "New connection" button of a project's panel opening the page where the connections of every project are kept. Same guard as `show-agent`: only right after the user clicked in one of the extension's panels, pages or panel windows, while the pointer is still over it (a panel window brings the main window up first), and once a second at most, shared with `show-agent`, `open-new-agent-in` and `start-agent-in`. No permission to declare. An error when `page` is not one of its `header.pages` items.
- **Where to land**: the call carries no data. The WASM keeps what the page should show (in memory or with `set`), the page sends `squadron.send({ ready: true })` once loaded, and the WASM answers with `panel-post`. A page already on screen stays as it was, so the WASM also posts to it right after the call.
- **`host::project-dirs() -> result<list<tuple<string, string>>, string>`**: the folder of each project of `projects`, as `(id, folder)`, the folder as `agent.project` and `project-tabs` give it. For example a page shared by all projects that keeps data by folder and shows which project each item belongs to. Needs `projects: ["read"]`, and `agents: ["read"]` or a program in `permissions.exec`: those already show folders, so it reveals nothing new, and `projects: ["read"]` alone still never gives a folder. `project.added` brings a project whose folder `project-dirs` gives once called again. The `project` record keeps its shape, so that an extension built against an older API still loads.

### Show an item only in some projects (API 1.30)

An extension that uses them needs Squadron 0.84 and declares `"squadron": ">=0.84.0"`; an older Squadron does not load it.

- **`"projects": "opt-in"`** on an `agent.tools` item of an extension with `wasm`: the item shows only in the projects the extension names, none until it names them, and not in a project added later unless its folder is named. Another slot, another value or no `wasm` puts the extension in error.
- **`host::set-item-projects(item, projects) -> result<_, string>`**, with `agents: ["read"]`: the folders of the projects, as `project-tabs` gives them, where `item` shows, replacing the previous list. It is the extension's choice, kept in `settings.json` under `item_projects` (`<extension>.<item>`), apart from the user's `items_hidden`: callable at any time, without a gesture, for example on `started` and whenever the extension's own data changes. A folder that is no project is kept and applies once a project has that folder. In a project left out, the item leaves the bar of `agent.tools`, the `agent.menu` of its agents and the bar of its project view, and the extension's panel of that item closes if it is open there. An item that is not one of its `agent.tools` items with `"projects": "opt-in"` is refused.
- **`host::item-projects(item) -> result<list<string>, string>`**, with `agents: ["read"]`: the folders `set-item-projects` gave.
- **With the user's choices**: the item shows in a project of the list unless the user hid it there (`set-project-item-hidden`, kept in `items_hidden`) or everywhere (Settings › Layout). Customize still shows every item.

### Skills (`contributes.skills`)

`"skills": ["skills/share"]` : des dossiers de l'extension, chacun avec un `SKILL.md`, qui deviennent des skills de tous les agents, nommés `<extension>:<dossier>`. Ils passent par la même popup d'accord (« Donne à vos agents les skills share »). Squadron les recopie dans `<config>/extensions-plugins/<id>/`, avec un `.claude-plugin/plugin.json`, et lance Claude Code avec `--plugin-dir` sur ce dossier. Comme les options, ils valent pour les agents lancés ou relancés après l'accord.

### Partager un artifact (`artifact.share`)

Un élément de l'emplacement `artifact.actions` devient une destination de partage avec l'action `artifact.share` :

```json
{ "slot": "artifact.actions", "id": "team", "label": { "en": "Share with the team" },
  "action": { "artifact.share": {
    "confirm": { "en": "“{artifact.title}” becomes a Google web app for your team." },
    "lines": ["Google Apps Script · access: example.com"],
    "shared": { "en": "Shared with the team" },
    "share": "Call the Skill tool with skill team-share:share-artifact and args: artifact {artifact.id} at {artifact.dir}, destination {destination}. Do nothing else.",
    "update": { "tool": "deploy" },
    "unshare": { "tool": "undeploy" },
    "delete": { "en": "Also delete the Apps Script project" },
    "deleteHint": { "en": "What the team entered is deleted with it." },
    "cleanup": { "days": 90 }
} } }
```

- **Étapes** : `share` est obligatoire, `update` et `unshare` facultatifs. Chacune est un prompt, ou `{ "tool": "<nom>" }` qui appelle `call-tool` du module WASM sans passer par un agent. L'outil reçoit `{ verb, destination, artifact: { id, title, dir, entry }, link, delete, data }` et rend le lien pour `share` et `update`. Il n'a pas besoin de figurer dans `contributes.tools` : les agents ne le voient pas.
- **Prompt** : il part dans la conversation de l'artifact, sous le libellé de la destination (« Share with the team ») ; l'agent reçoit le prompt complet. Pour que le travail ne coûte pas le modèle de la conversation, le prompt fait appeler à l'agent un skill de l'extension marqué `context: fork` et `model: sonnet` : Claude Code le lance en sous-agent sur ce modèle. Appelé par l'outil Skill, ce sous-agent fait passer ses demandes de permission par Squadron ; tapé en commande `/`, il ne le peut pas et Claude Code les refuse.
- **Suivi** : le sous-agent appelle `set_progress` avec `artifact`, `done` (étapes finies), `total` et `message` (l'étape en cours) ; le bandeau du panneau et sa carte dans la conversation les affichent. Ses demandes de permission s'affichent dans sa carte. S'il finit sans `publish_artifact`, le bandeau passe en erreur avec sa dernière phrase.
- **Variables** des prompts et de `confirm` : `{artifact.id}`, `{artifact.title}`, `{artifact.dir}` (dossier absolu de l'artifact), `{artifact.entry}`, `{agent}` (le nom de l'agent), `{agent.id}`, `{destination}` (la clé `<extension>.<élément>`), `{extension.data}` (le dossier de données de l'extension), `{link}` et `{delete}` (`true` si la case de suppression est cochée).
- **Lien** : un prompt finit par `publish_artifact` avec `id`, `destination` et `link` (toute adresse `https://`), ou un `link` vide pour retirer le partage. Squadron garde un lien par destination dans le `.squadron.json` de l'artifact, avec l'heure du partage.
- **Nettoyage** (`cleanup`, facultatif) : Squadron supprime un artifact resté sans changement pendant le délai de Settings (30 jours par défaut, « Never » possible). `cleanup.days` fixe celui des artifacts que l'extension partage (0 : jamais) ; il demande un `unshare` qui est un `tool`. Avant de supprimer l'artifact, Squadron appelle cet outil avec `delete: true`, sans agent ni question ; s'il échoue, ou si l'extension est désactivée ou attend un accord, l'artifact reste et l'erreur s'affiche dans son menu ⋯. L'utilisateur peut changer le délai de l'extension (Settings › Extensions) et celui de chaque artifact (menu ⋯), « Never » compris. Le plus précis l'emporte : artifact, puis extension (le plus long si plusieurs), puis Squadron. Le délai part du dernier changement de l'artifact ou de son dernier partage, et jamais avant la mise à jour qui a introduit la règle. Supprimer un artifact ou son agent arrête aussi ses partages de la même façon.
- **Menu** : partagée, la destination montre Open, Copy link, Update quand l'artifact a changé depuis le partage et que `update` existe, Stop sharing si `unshare` existe. Stop sharing demande confirmation, avec la case `delete` quand elle est déclarée. Pendant une étape, un bandeau s'affiche sous l'en-tête du panneau.

### Distribution (étape 8)

Sur le modèle de Zed : chaque extension vit dans son dépôt, un dépôt central la recense, et c'est la CI de ce dépôt qui la compile.

- **Dépôt `akki-team/squadron-extensions`** :
  - `registry.json` : une entrée par extension, `{ "repository", "commit", "path", "version" }`. On publie ou on met à jour par une PR relue, une extension par PR. Changer le commit sans changer la version fait échouer la PR ;
  - `api/` : le crate `squadron_extension_api` et son WIT, recopiés depuis `extensions/api` de Squadron, qui reste la référence ;
  - `examples/hello` : l'extension d'exemple, publiée depuis ce dépôt ;
  - `index.json` : écrit par la CI, lu par Squadron.
- **CI** (`.github/workflows/registry.yml`) :
  - `plan` vérifie les entrées et liste celles qui n'ont pas encore de release `<id>-<version>` ;
  - `build` récupère chaque extension à son commit, vérifie que `extension.json` a le même id et la même version, compile le WASM (`cargo build --locked`) et empaquette `extension.json`, le WASM et les fichiers hors Rust. Ce job lance le code de l'extension (`build.rs`, macros), il n'a donc qu'un droit de lecture ;
  - `publish`, seulement après fusion sur `main`, ne lance aucun code d'extension : sha256 de l'archive, release `<id>-<version>`, puis `index.json` mis à jour et commité.
- **Catalogue dans Settings › Extensions** : Squadron lit `registry.json` puis, pour chaque dépôt listé (sauf ceux à `path`), le `catalog.json` de sa dernière release : `<dépôt>/releases/latest/download/catalog.json` sur GitHub, `<dépôt>/-/releases/permalink/latest/downloads/catalog.json` sur GitLab (gitlab.com ou auto-hébergé), `<dépôt>/downloads/catalog.json` sur Bitbucket. Il est publié par le workflow de release de l'extension : un objet de la forme d'une entrée d'`index.json`, dont l'`id` doit être celui de sa clé dans `registry.json`. Un dépôt sans `catalog.json` retombe sur son entrée d'`index.json`. Tout se lit depuis Rust (la CSP de la fenêtre bloque les forges). Squadron affiche nom, version, description et permissions demandées, avec Installer, Mettre à jour vers x ou Installée.
- **Installer** :
  1. l'URL de l'archive, une fois normalisée (`..` et `%2e%2e` résolus), doit être en https sous le dépôt de la source, ou sous celui que son `registry.json` liste pour cet id (même origine quand la source est une URL `.json`), 50 Mo au plus ;
  2. son sha256 doit être celui de l'index ;
  3. extraction dans `extensions/.staging-<uuid>` : seulement des fichiers et des dossiers, aucun lien, aucun chemin qui sort, 2000 fichiers et 200 Mo au plus ;
  4. l'`extension.json` extrait doit porter l'id attendu ;
  5. l'ancienne version est mise de côté, la nouvelle prend sa place, l'ancienne est supprimée ;
  6. le chargement à chaud fait le reste, et la popup d'accord demande les commandes et les domaines.
- **Désinstaller** : retire ses secrets du trousseau, supprime son dossier et oublie ses accords. Un dossier local se retire, il ne se désinstalle pas.
- **Notes de version** : chaque extension a un `CHANGELOG.md` à côté de son `extension.json`, une section `## <version> · <AAAA-MM-JJ>` par version publiée, la plus récente en haut, puis une ligne `- ` par changement visible par l'utilisateur (20 lignes au plus, 300 caractères par ligne, ni image ni HTML). Traductions dans `CHANGELOG.<langue>.md`, l'anglais servant de repli. Une PR qui monte la version sans section pour elle est refusée. La CI (`scripts/changelog.mjs` de `squadron-extensions`) recopie les 20 sections les plus récentes dans `index.json` (`changelog: [{ version, date, notes: { en: [...], fr: [...] } }]`). Règles détaillées dans le guide des auteurs.
- **Mises à jour** : vérifiées au lancement puis toutes les 6 heures. Une notification par version, et le bouton « N extension updates » dans la barre d'état, qui ouvre la liste : mise à jour ligne par ligne ou toutes, « What's new » avec les notes des versions entre celle installée et la nouvelle, accès nouveaux annoncés. Jamais d'installation automatique. Une mise à jour qui ajoute une commande ou un domaine redemande l'accord.
- **Sources** : `akki-team/squadron-extensions` est la source officielle, toujours présente. L'utilisateur peut ajouter d'autres sources : l'URL https d'un dépôt GitHub, GitLab (gitlab.com ou auto-hébergé, sous-groupes compris) ou Bitbucket, `propriétaire/dépôt` pour GitHub, ou l'URL d'un fichier `.json`. Les fichiers d'un dépôt se lisent sur sa branche par défaut (`HEAD`). Une source est une marketplace (un `registry.json` ou un `index.json` comme l'officiel), ou, par « Depuis un dépôt », un dépôt d'extension dont la dernière release porte un `catalog.json`. Squadron vérifie à l'ajout qu'il trouve l'un des trois. Leurs extensions sont marquées « Non officielle ».
  - Une archive ne vient que du dépôt de la source qui l'a listée ou du dépôt d'extension que cette source liste pour cet id.
  - Si deux sources publient le même id, l'officielle est proposée d'abord.
  - Squadron retient la source de chaque extension installée (`origins` dans `extensions.json`) et ne propose ses mises à jour que depuis cette source : une autre source ne peut pas la remplacer.
- **Développer** : « Ajouter un dossier… » charge une extension locale, rechargée à chaque build. Un dossier local passe avant la version installée qui a le même id.
- **Limite** : une extension compilée avec un SDK plus récent que le Squadron installé ne se charge pas.

### Outils des extensions chez les agents

Le serveur MCP de Squadron sert les outils des extensions. Pour qu'un agent déjà lancé les voie sans redémarrer, il notifie `tools/list_changed`.

### Vérifications faites (2026-11-06)

1. **IPC Tauri depuis un iframe isolé : bloqué.** Testé dans l'iframe des Artifacts de la release (Tauri 2.12.4).
   - `__TAURI_INTERNALS__`, `__TAURI__` et `isTauri` sont absents de l'iframe.
   - Accéder au parent (`parent.__TAURI_INTERNALS__`, `top.document`) lève une `SecurityError`.
   - `fetch` vers `ipc://` et `http://ipc.localhost` est bloqué.
   - Point d'attention : `window.webkit.messageHandlers.ipc` reste joignable depuis l'iframe (WebKitGTK l'expose à toutes les frames). Seule la clé d'invocation protège ce canal : un aléa de 128 bits injecté dans la seule fenêtre principale, vérifié par `on_message` pour toute requête IPC. Il ne faut donc jamais la transmettre à une frame, et la CSP des pages n'autorise que leur propre préfixe sur `127.0.0.1`, ni `ipc:` ni `http://ipc.localhost`.
2. **`tools/list_changed` : pris en compte.** Testé avec Claude Code 2.1.310 en `stream-json` et un serveur MCP HTTP. Un outil ajouté pendant la session est vu et appelé au tour suivant, que la notification passe par le flux GET ou dans la réponse POST. Sans notification, il reste invisible. Le serveur rmcp de Squadron est déjà en session stateful : il reste à déclarer `listChanged` et à garder les sessions pour les notifier.
3. **Wasmtime 50 avec WASI** : +21,5 Mo sur le binaire strippé avec les features par défaut, +16,8 Mo en version allégée (`runtime`, `component-model`, `cranelift`), pour un Squadron de 36,5 Mo. Compter 1 à 1,5 min de compilation à froid, une seule fois, puisque la dépendance reste ensuite en cache.

Taille : L au total, découpée dans l'ordre ci-dessous.

## Sujet 3 — Piloter Squadron par une IA

### Le serveur MCP « squadron »

Il expose trois familles d'outils.

- **Lire** :
  - projets, agents (état, coût, ce qu'ils attendent) ;
  - conversation d'un agent (derniers messages), son diff ;
  - cartes Kanban, réglages, layout et extensions.
- **Préparer et lancer**, comme l'utilisateur l'aurait fait lui-même :
  - créer un agent et lui envoyer son premier message ;
  - créer, déplacer ou lancer une carte ;
  - ouvrir un panneau, afficher une notification.

  L'IA n'agit jamais à la place de l'utilisateur sur les agents existants :
  - elle ne répond pas aux permissions, aux questions ni aux plans ;
  - elle n'écrit pas à un autre agent ;
  - elle n'en interrompt ni n'en archive aucun.

  Les demandes d'un agent qu'elle a lancé arrivent à l'utilisateur, comme pour tout agent. Sa conversation indique « Launched by X ».
- **Construire** :
  - documentation des emplacements, des actions et du manifeste ;
  - écrire une extension, le vérifier, le recharger ;
  - modifier le layout.

### Qui s'y connecte

Uniquement les agents lancés par Squadron, sur option (par exemple un agent « Admin »). Le serveur est ajouté à leur `--mcp-config`, et l'en-tête `x-squadron-agent` identifie l'agent qui agit. Il n'y a pas d'accès pour les clients externes.

### Garde-fous

- **Périmètre** : par défaut, un agent ne lit et ne lance que dans son propre projet. Le pilotage de tous les projets est une option.
- **Confirmation dans l'interface**, avec la même carte que les permissions, pour :
  - lancer un agent dans un mode qui saute des permissions (`auto`, `acceptEdits`) ;
  - activer une extension qui lance des commandes.
- **Pas d'autopilote** : aucun outil ne valide quoi que ce soit à la place de l'utilisateur.
- **Journal « Activity »** : tout ce que l'IA a fait, et par qui.
- **Plafonds** : nombre d'agents créés, coût du jour.

### Coder une extension à la place de l'utilisateur

Le dossier des extensions peut s'ajouter comme un projet Squadron. Un agent l'édite avec ses outils habituels :

1. il lit la documentation fournie par l'outil MCP `extensions_docs` ;
2. il compile le WASM (`cargo build --target wasm32-wasip2`) ;
3. il vérifie son travail avec `extension_check`, qui contrôle le manifeste, les emplacements, les actions, les permissions et l'API du module ;
4. Squadron recharge l'extension à chaud, et le résultat est visible tout de suite.

### Technique et risques

- **Technique** : l'état des agents vit dans la fenêtre (Svelte). Le serveur MCP (Rust) relaie chaque appel à la fenêtre et attend sa réponse, comme pour les permissions. Rust gère directement les cartes, les réglages, le layout et les extensions, qui sont des fichiers.
- **Risque principal : l'injection de prompt.** Un agent qui lit une page piégée pourrait utiliser le pilotage. Le risque reste borné : il ne peut que lancer des agents dont les demandes passent par l'utilisateur, et tout ce qui élargit les droits demande une confirmation.

Taille : M pour la lecture et l'action, S pour les outils de extensions.

## Ordre proposé

1. **Socle** : registre des emplacements et des actions. Les boutons, menus et raccourcis existants y passent. Taille S. *Fait.*
2. **Sujet 1** : `layout.json`, mode Customize et Settings › Layout. Taille S à M. *Fait : outils de l'agent, menu ⋯ de l'agent, menu Squadron.*
3. **Sujet 3** : serveur MCP de pilotage (lecture, préparation et lancement, outils de extensions), garde-fous, Activity. Taille M. *Fait en partie, après qu'un agent a modifié le code de Squadron pour déplacer un bouton : outils `overview`, `read_agent`, `start_agent`, `create_card`, `move_card`, `get_layout`, `set_layout`. Restent les outils de extensions et le journal Activity.*
4. **Vérifications** : IPC depuis l'iframe, `tools/list_changed`, poids de Wasmtime. Taille S. *Fait.*
5. **Extensions sans logique** : `extension.json`, éléments dans les emplacements, thème, prompts, Settings › Extensions, installation d'un dossier local, chargement à chaud. Taille M. *Fait. Les prompts sont des éléments avec l'action `prompt.insert`. Les raccourcis clavier des extensions sont arrivés avec l'API 1.20.*
6. **Logique WASM**, découpée en 6a (accord sur les commandes, commandes lancées, outils pour les agents : *fait*), 6b (Wasmtime, API, événements) et 6c (jetons et requêtes HTTP). *6b fait : Wasmtime 50, contrat WIT `squadron:api@1.0.0`, crate `squadron_extension_api`, extension d'exemple `hello`. 6c fait : secrets dans le keyring, `host::fetch` vers les domaines autorisés, jeton en en-tête et en variable d'environnement des outils.* Wasmtime, API WIT et crate `squadron_extension_api`, événements, permissions, secrets, outils pour les agents. Taille L.
7. **Panneaux** : schéma `extension://`, iframe isolé, `extension-kit.css`, messages entre le panneau et le WASM. Taille M. *Fait : `contributes.panels`, action `panel.open`, `kit.js` et `kit.css`, événement `panel.message` et `host::panel_post`.*
8. **Marketplace** : dépôt `squadron-extensions`, CI de build et de publication, catalogue et installation en un clic, notification des mises à jour. Taille M. *Fait dans Squadron ; le dépôt est prêt à publier.*

L'API passe avant la marketplace : la marketplace n'est qu'une couche de distribution, et elle figerait une API qui n'a jamais servi. Il faut d'abord éprouver l'API v1 sur 2 ou 3 vrais extensions.

## Décisions

1. **Code dans les extensions** : la logique en Rust compilé en WASM, exécutée par Wasmtime, sur le modèle de Zed. Les panneaux en HTML/CSS/JS dans un iframe isolé. Pas de JavaScript de extension dans la fenêtre principale.
2. **Distribution** : un index curé (dépôt `squadron-extensions`, entrée par PR relue, sha256 fixé par version), installation et désinstallation à chaud, et installation d'un dossier local pour développer.
3. **Pilotage** : uniquement par les agents de Squadron.
4. **Autonomie de l'IA** : elle prépare et lance des agents et des cartes, comme l'utilisateur l'aurait fait. Elle ne valide jamais rien et n'agit jamais à la place de l'utilisateur sur les agents. Pas d'autopilote.
5. **Personnalisation** : les deux, le mode Customize dans l'interface et l'onglet Settings › Layout.
6. **Design** : aucune liberté dans les zones de Squadron, que Squadron dessine lui-même ; liberté totale dans les panneaux de l'extension, dans son rectangle ; thème possible par les variables de Cuivre.
7. **Mises à jour des extensions** : notifiées, installées sur un clic, avec un nouvel accord si les permissions changent.
8. **Jetons** : gardés dans le keyring et ajoutés par Squadron aux en-têtes des requêtes et aux outils à commande fixe. L'extension ne les lit jamais.
