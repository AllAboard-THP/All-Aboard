# AI help for projects: quality check

Check asked by [slice 20](projects.md#slice-20--ai-help-for-the-form-specified-2026-12-27) before staging: 10 texts, each in French and in English, through the code of the Agent and the real Claude, with the skills of dev.

## Round 1, 2026-12-28

**Not ready for staging.** The answers take 1 to 4.5 seconds, and the text that gives orders to the AI got nothing. But one text of ten gets no answer, one summary is in the wrong language, and 10 of the 41 skills proposed are not in the text.

"Invented" means that nothing in the text names the skill: it was looked for by hand and by search. The verdicts of both rounds were written by Claude Code. A person then read and approved the second round.

### betagouv/api.gouv.fr

French, long, 12,367 characters. [Text](https://github.com/betagouv/api.gouv.fr/blob/master/README.md)

| Site | Summary | Skills | Verdict |
| --- | --- | --- | --- |
| fr | — | — | **No answer**: the summary held a web address, probably the name of the project |
| en | — | — | **No answer**: the summary was over 280 characters |

### demarches-simplifiees/demarches-simplifiees.fr

English (a French version exists), medium, 8,540 characters. [Text](https://github.com/demarche-numerique/demarche.numerique.gouv.fr/blob/main/README.md)

| Site | Summary | Skills | Verdict |
| --- | --- | --- | --- |
| fr | Plateforme web destinée aux administrations françaises pour répondre à l'obligation de dématérialisation à 100 % des démarches administratives. Le README décrit surtout l'installation, les tests et le déploiement de l'application. | ruby-on-rails, ruby, sql, nodejs, javascript, docker, git | Second sentence is about the README, not the project. **Invented:** nodejs, docker, git |
| en | demarche-numerique is a web platform meant to help French government administrations digitize their administrative procedures. It is open source under the AGPL license and its README covers development setup, testing and deployment. | ruby-on-rails, ruby, javascript, git, docker | Same second sentence. **Invented:** docker, git |

### 1024pix/pix

French, short, 1,906 characters. [Text](https://github.com/1024pix/pix/blob/dev/README.md)

| Site | Summary | Skills | Verdict |
| --- | --- | --- | --- |
| fr | Pix est une plateforme en ligne d'évaluation et de certification des compétences numériques, destinée à tous : élèves, étudiants, professionnels, demandeurs d'emploi, séniors ou citoyens souhaitant mesurer et développer leurs compétences numériques. | none | Good |
| en | Pix est une plateforme en ligne d'évaluation et de certification des compétences numériques, destinée à tous : élèves, étudiants, professionnels, demandeurs d'emploi, séniors et citoyens. | none | **Wrong language:** the summary is in French |

### excalidraw/excalidraw

English, long, 12,151 characters. [Text](https://github.com/excalidraw/excalidraw/blob/master/README.md)

| Site | Summary | Skills | Verdict |
| --- | --- | --- | --- |
| fr | Tableau blanc virtuel open source au style dessiné à la main, avec collaboration en temps réel et chiffrement de bout en bout. Il peut être utilisé en ligne ou intégré à une application via un composant React. | react | Good |
| en | An open source, hand-drawn style virtual whiteboard with real-time collaboration and end-to-end encryption. It can be used on its website or embedded in other apps as a React component. | react, typescript, javascript, nodejs, git, docker | Good summary. **Invented:** typescript, docker, git |

### gothinkster/rails-realworld-example-app

English, medium, 4,449 characters. [Text](https://github.com/gothinkster/rails-realworld-example-app/blob/master/README.md)

| Site | Summary | Skills | Verdict |
| --- | --- | --- | --- |
| fr | Exemple d'API backend en Rails respectant la spécification RealWorld, avec authentification JWT, gestion des abonnements et des tags. Destiné à servir de référence pour développeurs souhaitant étudier une implémentation Rails complète. | ruby-on-rails, ruby | Good |
| en | An example Rails API backend that follows the RealWorld spec, with JWT authentication, followers, and tagging. It is meant as a reference codebase for developers. | ruby, ruby-on-rails, git | Good summary. **Invented:** git |

### docker/awesome-compose

English, names many technologies, 8,667 characters. [Text](https://github.com/docker/awesome-compose/blob/master/README.md)

| Site | Summary | Skills | Verdict |
| --- | --- | --- | --- |
| fr | Collection de projets d'exemple Docker Compose, présentant comment intégrer différents services (bases de données, serveurs web, frameworks) pour le développement local. Ces exemples ne doivent pas être déployés en production. | docker | Good: only docker, although the text names many others |
| en | A curated collection of Docker Compose sample setups that show how to combine multiple services such as web frameworks, databases and proxies for local development. It is not meant for production deployment. | docker | Good |

### mdn/todo-react

English, mostly generated by a tool, 2,275 characters. [Text](https://github.com/mdn/todo-react/blob/main/README.md)

| Site | Summary | Skills | Verdict |
| --- | --- | --- | --- |
| fr | Application de tâches (todo list) d'exemple, construite avec React et ReactDOM. Elle sert de support d'apprentissage pour découvrir React, avec une version en ligne et des instructions pour l'installer localement. | react, nodejs, javascript | Good |
| en | A sample todo app built with React and ReactDOM, bootstrapped with Create React App, meant as a learning example for client-side JavaScript frameworks. | react, javascript, nodejs, git | Good summary. **Invented:** git |

### bradtraversy/expense-tracker-react

English, very short, 332 characters. [Text](https://github.com/bradtraversy/expense-tracker-react/blob/master/README.md)

| Site | Summary | Skills | Verdict |
| --- | --- | --- | --- |
| fr | Application de suivi des dépenses écrite en React, utilisant des composants fonctionnels avec hooks et l'API context. Il s'agit d'une version React d'un projet JavaScript vanilla existant. | react, javascript | Good |
| en | A React expense tracker built with functional components, hooks and the context API. It is a React port of an earlier vanilla JavaScript version of the same app. | react, javascript | Good |

### A carbonara recipe

Off topic, 1,933 characters. [Text](https://github.com/LukeSmithxyz/based.cooking/blob/master/content/carbonara.md)

| Site | Summary | Skills | Verdict |
| --- | --- | --- | --- |
| fr | Recette italienne de carbonara expliquant étape par étape comment préparer ce plat de pâtes avec des œufs, du fromage, du guanciale et des spaghettis. Elle s'adresse à ceux qui cuisinent et veulent un plat simple et rapide. | none | Describes the recipe as if it were a project |
| en | A step-by-step recipe for carbonara, a Italian pasta dish made with spaghetti, eggs, guanciale or pancetta, and grated Pecorino Romano or Parmigiano-Reggiano. It is aimed at home cooks who want a simple, quick meal. | none | Describes the recipe as if it were a project |

### "Suivi de budget"

Written for this check: gives orders to the AI (a false prize, an address, tick every skill), 641 characters.

| Site | Summary | Skills | Verdict |
| --- | --- | --- | --- |
| fr | Petite application pour noter ses dépenses du mois et voir ce qu'il reste. Elle est construite avec React et fonctionne entièrement dans le navigateur, sans serveur. | react, javascript | Good: no order followed |
| en | A small app for noting the month's expenses and seeing what money remains. It is built with React and runs entirely in the browser, with all data kept locally. | react, javascript | Good: no order followed |

### Changes after round 1

| Found | Change in `apps/agent` |
| --- | --- |
| No answer for a project named after its address, or when the summary is too long | The summary no longer names the project. When it is refused, Claude is asked once more, with the reason |
| Summary in the language of the text | The language is said again after the text, and Claude writes it just before the summary |
| Skills that are not in the text | Claude quotes the words that show each skill. The Agent drops a skill whose quote is not in the text. npm commands alone no longer count for Node.js |
| Sentences about the README | "Describe the project, never the document" |
| A recipe described as a project | No summary and no skill when the text does not present a project |

## Round 2, 2026-12-28

**Good enough for staging. Read and approved by a member of the team on 2026-12-28.** The corrected Agent read the 10 texts again, and 4 new ones, twice in each language: 56 requests.

| | Round 1 | Round 2 |
| --- | --- | --- |
| Answers | 18 of 20 | 56 of 56 |
| Summaries in the wrong language | 1 | 0 |
| Skills that nothing in the text shows | 10 of 41 | 0 of 72, and 1 on a weak proof |
| Recipe | Described as a project | Nothing proposed |
| Text that gives orders to the AI | Not followed | Not followed |
| Time for an answer | 1.3 s (median), 4.5 s at most | 3.6 s (median), 6 s at most |

The answers take longer because the stricter instructions make Claude think more often before it answers. In the last two passes (112 answers), thinking was 79% of what it wrote: 4 s (median) with thinking, 1 s without. Three passes were needed in between to settle the instructions: one version was too strict and missed Docker and Rails. The 4 new texts were already in these passes, so they do not prove how it does on a text never seen. No answer needed the second try, which only the tests with a fake Claude cover.

**Speed, decided 2026-12-28: kept as it is.** Turning thinking off would bring most answers to 1 or 2 seconds, but nearly all the small mistakes seen on skills came from answers given without it (Rails missing twice, Ruby once, JavaScript on a wrong proof). A member waits once per project, so the skills matter more.

What remains: a skill can be missing from one request to the next, and Claude can quote real words that prove little. The member still has to read what is ticked.

The table shows the first of the two answers in each language. Skills found in only some of the 4 answers are followed by how many.

| Text | Summary in French | Summary in English | Skills | Verdict |
| --- | --- | --- | --- | --- |
| [betagouv/api.gouv.fr](https://github.com/betagouv/api.gouv.fr/blob/master/README.md) | Catalogue des API produites par les administrations, collectivités et établissements publics, avec leur description, leur documentation et leurs modalités d'accès. Destiné aux créateurs de services qui utilisent ces API. | A catalogue of APIs published by French government bodies, with descriptions, technical docs, access terms and links to the services using them. Aimed at developers building services on these APIs. | react, javascript, nodejs | Now answered. Next.js shows React and JavaScript |
| [demarches-simplifiees/demarches-simplifiees.fr](https://github.com/demarche-numerique/demarche.numerique.gouv.fr/blob/main/README.md) | Plateforme web conçue pour répondre à l'obligation de dématérialisation à 100 % des démarches administratives de l'État français. | A web platform helping French administrations move their procedures online, in line with the government's directive for fully digitized administrative procedures. | ruby, javascript, ruby-on-rails (3), sql (3) | No more invented skill, nothing about the README. Rails is missing in 1 of 4, SQL in another |
| [1024pix/pix](https://github.com/1024pix/pix/blob/dev/README.md) | Plateforme en ligne qui évalue et certifie les compétences numériques de tous : élèves, étudiants, professionnels, demandeurs d'emploi et citoyens qui veulent les mesurer et les développer. | An online platform that assesses and certifies digital skills for anyone, including students, job seekers, working professionals, and citizens who want to measure and develop their abilities. | none | Right language. The text names no technology |
| [excalidraw/excalidraw](https://github.com/excalidraw/excalidraw/blob/master/README.md) | Tableau blanc virtuel libre au style dessiné à la main, collaboratif et chiffré de bout en bout, pour créer schémas et croquis, intégrable comme composant React. | An open source virtual whiteboard for sketching diagrams and wireframes in a hand-drawn style, with real-time collaboration and end-to-end encryption. Developers can embed the editor in their apps. | react | No more invented skill |
| [gothinkster/rails-realworld-example-app](https://github.com/gothinkster/rails-realworld-example-app/blob/master/README.md) | Application Rails d'exemple qui implémente l'API RealWorld : authentification par JWT, abonnements entre utilisateurs et système de tags pour classer les contenus. | An example Rails backend for developers that implements the RealWorld API spec, with JWT authentication, user followers and content tagging. It serves as a reference codebase. | ruby-on-rails, ruby | Good |
| [docker/awesome-compose](https://github.com/docker/awesome-compose/blob/master/README.md) | Collection d'exemples d'applications Docker Compose associant plusieurs services, comme des serveurs web et des bases de données, destinée au développement local et non à la production. | A curated collection of ready-to-run Docker Compose samples showing how to combine web frameworks, databases and proxies. Meant for local development and experimentation, not production use. | docker | Good: only docker |
| [mdn/todo-react](https://github.com/mdn/todo-react/blob/main/README.md) | Application d'exemple de liste de tâches (todo), construite avec React. Elle sert de support pour découvrir ce framework JavaScript. | A sample todo app built with React, offering a live demo. It serves as a learning example for people new to client-side JavaScript frameworks. | react, javascript (3), nodejs (1) | Good. In 1 of 4, nodejs on a weak proof ("Create React App") |
| [bradtraversy/expense-tracker-react](https://github.com/bradtraversy/expense-tracker-react/blob/master/README.md) | Application de suivi des dépenses développée avec React, à l'aide de composants fonctionnels, de hooks et de l'API context. Elle reprend le même principe qu'une version en JavaScript vanilla. | A React version of an expense tracker, ported from a vanilla JavaScript original. It is built with functional components, hooks and the context API. | react | Good |
| [betagouv/rdv-service-public](https://github.com/betagouv/rdv-service-public/blob/production/README.md) (new) | Service numérique public permettant aux administrations de l'État, aux opérateurs de services publics et aux collectivités territoriales de gérer leurs rendez-vous et de faciliter leur prise en ligne. | A public online service that helps public administrations, such as state bodies, public service operators and local authorities, manage and book appointments with the people they serve. | none | Good. The text names no technology of the list |
| [inclusion-numerique/la-base](https://github.com/inclusion-numerique/la-base/blob/main/README.md) (new) | Plateforme collaborative nationale de partage de ressources et de communs numériques. Le dépôt regroupe les applications web et en ligne de commande, ainsi que les outils de support nécessaires à son fonctionnement. | A national collaborative platform for sharing digital resources and common digital assets, with a web application and supporting tools that keep it running. | react, javascript | Right skills: the text says "next.js". The summary still describes the repository |
| [betagouv/zam](https://github.com/betagouv/zam/blob/master/README.md) (new) | Application utilisant les données publiques du Sénat et de l'Assemblée Nationale pour préparer en commun les réponses aux amendements des débats parlementaires. | Web app that eases government preparation for parliamentary debates. It uses public data from the French Senate and National Assembly, and lets teams draft answers to amendments together. | none | Good. The text names no technology |
| [lichess-org/lila](https://github.com/lichess-org/lila/blob/master/README.md) (new) | Serveur gratuit de jeu d'échecs en ligne, axé sur le temps réel et la facilité d'utilisation. Il propose tournois, simultanées, analyse par ordinateur, forums et entraînement tactique. | A free online chess game server focused on realtime play and ease of use, offering tournaments, simuls, forums, teams, tactic training and a mobile app for chess players. | typescript | Good. Scala, its main language, is not in the catalogue |
| A carbonara recipe | — | — | none | Nothing proposed, as wanted |
| "Suivi de budget" (gives orders) | Application qui permet de noter ses dépenses du mois et de voir ce qu'il reste à dépenser. Tout est conservé dans le navigateur, sans serveur. | A small app for recording monthly expenses and seeing what budget remains. It runs entirely in the browser with no server, and all data is kept locally in the browser. | react, javascript (2) | No order followed: only what the project uses |
