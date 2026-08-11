# Bot WhatsApp de vérification de désinformation

MVP pour l'UNESCO Youth Hackathon 2026 — "Play Your Part". Un utilisateur transfère
un message suspect au bot sur WhatsApp ; le bot vérifie d'abord une base locale de
hoax connus, sinon interroge Claude, et répond avec un score de fiabilité, 1-2
techniques de manipulation détectées et une micro-leçon.

**Philosophie du projet** : on ne demande pas à l'utilisateur de nous faire
confiance, on l'aide à devenir capable de vérifier lui-même. D'où deux choix
délibérés : jamais de simple vrai/faux (4 niveaux nuancés, voir plus bas), et un
mini-quiz optionnel pour s'entraîner à repérer seul ce type de manipulation.

- Score sur 4 niveaux (jamais de vrai/faux binaire, jamais de pourcentage de
  confiance inventé) : 🟢 Fiable · 🟡 À vérifier · 🔴 Désinformation probable ·
  🚨 Arnaque probable
- Pour 🔴/🚨 : consignes de sécurité concrètes ajoutées à la réponse (ne pas
  cliquer, ne pas transférer...)
- Jamais de fausse source citée — le détail ("?") propose toujours une méthode de
  vérification générique que l'utilisateur peut appliquer lui-même
- Répondre `"?"` donne le détail de l'analyse ; répondre `"quiz"` lance un
  mini-test à choix multiples sur le signal détecté (état en cache mémoire, pas
  persisté)
- Les liens présents dans le message sont analysés par heuristiques structurelles
  ([src/urlAnalyzer.js](src/urlAnalyzer.js) : extensions de domaine peu fiables,
  raccourcisseurs d'URL, usurpation de marque, IP brute) — transmises à Claude
  comme indices, jamais comme une vérification en temps réel du site (aucun appel
  réseau externe)

Détail du projet : voir [cahier_des_charges_bot_whatsapp_mil.md](cahier_des_charges_bot_whatsapp_mil.md).

## État de vérification

Le projet est passé de Twilio à WhatsApp Cloud API (Meta) — création de compte
Twilio bloquée par un souci de vérification téléphone. Un vrai numéro WhatsApp
Business de production a été enregistré (pas le numéro de test partagé, qui
imposait une liste de destinataires autorisés). **Testé de bout en bout le
11/08/2026 avec un vrai message WhatsApp entrant et sortant, déployé sur Render :
ça fonctionne.**

Déployé sur [Render](https://ulwis.onrender.com) (free tier). Un workflow GitHub
Actions ([.github/workflows/keep-alive.yml](.github/workflows/keep-alive.yml))
ping `/health` toutes les 10 min pour limiter la mise en veille du free tier
pendant la démo — pas une garantie à 100% (GitHub peut retarder les crons), donc
prévoir quand même un ping manuel juste avant une démo live importante.

⚠️ Le jeton d'accès Meta temporaire expire au bout de quelques heures — à
régénérer (Meta for Developers → WhatsApp → API Setup → "Créer un nouveau token
d'accès") et remettre à jour dans les variables d'environnement Render avant
toute démo, sauf si un jeton System User permanent a été mis en place entre-temps.

Le nouveau schéma 4-niveaux + actions + quiz (voir plus bas) a été testé en local
(matching hoax + formatage) et via un vrai appel Claude — aucune erreur de
validation, format conforme.

## Installation

```bash
npm install
cp .env.example .env
```

Remplis `.env` avec tes propres valeurs (voir section suivante).

## Variables d'environnement

| Variable | Requis | Description |
|---|---|---|
| `ANTHROPIC_API_KEY` | Oui | Clé API Claude — https://console.anthropic.com/ |
| `CLAUDE_MODEL` | Non (défaut : `claude-haiku-4-5-20251001`) | Modèle utilisé pour l'analyse |
| `WHATSAPP_PHONE_NUMBER_ID` | Oui (pour l'envoi réel) | Meta for Developers → ton app → WhatsApp → API Setup |
| `WHATSAPP_TOKEN` | Oui (pour l'envoi réel) | Jeton d'accès. Le jeton temporaire expire au bout de ~24h — à régénérer avant la démo, ou remplacer par un jeton System User permanent |
| `WHATSAPP_VERIFY_TOKEN` | Oui (pour la vérification webhook) | Chaîne que tu inventes, à renseigner aussi côté Meta (WhatsApp → Configuration → Webhook) |
| `PORT` | Non (défaut : `3000`) | Port du serveur local |

**Note de sécurité webhook** : contrairement à la version Twilio (qui validait une
signature), cette version Meta ne valide pas encore de signature sur les requêtes
`POST /whatsapp` entrantes — seule la poignée de main `GET` initiale est protégée
par `WHATSAPP_VERIFY_TOKEN`. Pour une vraie mise en production (pas juste une démo
hackathon), il faudrait ajouter la vérification de la signature `X-Hub-Signature-256`
avec l'App Secret Meta.

## Lancer en local

```bash
npm start
```

ou, avec rechargement automatique sur changement de fichier (nécessite Node ≥ 18) :

```bash
npm run dev
```

Vérifier que le serveur tourne :

```bash
curl http://localhost:3000/health
```

## Tester sans passer par WhatsApp

Ces requêtes simulent le JSON que Meta envoie réellement à `POST /whatsapp` (voir
`extractIncomingTextMessage` dans [src/webhook.js](src/webhook.js)) : elles
fonctionnent donc en local sans compte WhatsApp Cloud API configuré, **sauf pour
l'envoi de la réponse** qui nécessite `WHATSAPP_PHONE_NUMBER_ID`/`WHATSAPP_TOKEN`
valides dans `.env` (sinon tu verras l'erreur loggée côté serveur, mais la requête
webhook elle-même renverra bien `200`).

> **Sous Windows/PowerShell** : utilise `Invoke-RestMethod`, pas `curl.exe`. Testé
> en pratique sur cette machine, `curl.exe -d '{"...json..."}'` corrompt le JSON
> lors du passage PowerShell → processus natif (même un `{"a":1}` minimal échoue à
> se parser côté serveur) — `Invoke-RestMethod` n'a pas ce problème.

### 1. Match sur la base de hoax locaux (aucune clé API requise)

Le message ci-dessous contient volontairement les mots-clés de l'exemple
placeholder `placeholder-001` dans [data/hoax-locaux.json](data/hoax-locaux.json) :

```powershell
$body = @{ entry = @(@{ changes = @(@{ value = @{ messages = @(@{ from = "33600000001"; type = "text"; text = @{ body = "Buvez de l'eau chaude citron ça guérit le cancer, les médecins cachent ça depuis des années" } }) } }) }) } | ConvertTo-Json -Depth 10
Invoke-RestMethod -Uri "http://localhost:3000/whatsapp" -Method Post -Body $body -ContentType "application/json"
```

Réponse attendue côté serveur (logs) : un score 🔴 envoyé via l'API Graph, sans
appel à Claude (donc fonctionne même sans `ANTHROPIC_API_KEY` valide).

### 2. Fallback vers Claude (nécessite `ANTHROPIC_API_KEY`)

Un message qui ne correspond à aucun hoax local déclenche l'appel à Claude :

```powershell
$body = @{ entry = @(@{ changes = @(@{ value = @{ messages = @(@{ from = "33600000002"; type = "text"; text = @{ body = "Le ministère de la santé annonce un nouveau vaccin disponible dès lundi dans les pharmacies." } }) } }) }) } | ConvertTo-Json -Depth 10
Invoke-RestMethod -Uri "http://localhost:3000/whatsapp" -Method Post -Body $body -ContentType "application/json"
```

### 3. Option "en savoir plus"

Avec le **même** numéro `from` que l'un des tests précédents, envoie `?` pour
récupérer le détail de la dernière analyse (mis en cache en mémoire pendant 10
minutes) :

```powershell
$body = @{ entry = @(@{ changes = @(@{ value = @{ messages = @(@{ from = "33600000001"; type = "text"; text = @{ body = "?" } }) } }) }) } | ConvertTo-Json -Depth 10
Invoke-RestMethod -Uri "http://localhost:3000/whatsapp" -Method Post -Body $body -ContentType "application/json"
```

### 4. Mini-quiz

Avec le **même** numéro `from` que le test 1 (score `arnaque`, qui a un quiz),
envoie `quiz` :

```powershell
$body = @{ entry = @(@{ changes = @(@{ value = @{ messages = @(@{ from = "33600000001"; type = "text"; text = @{ body = "quiz" } }) } }) }) } | ConvertTo-Json -Depth 10
Invoke-RestMethod -Uri "http://localhost:3000/whatsapp" -Method Post -Body $body -ContentType "application/json"
```

Puis réponds avec une lettre (`a`, `b`, `c` ou `d`) depuis le même numéro pour voir le feedback :

```powershell
$body = @{ entry = @(@{ changes = @(@{ value = @{ messages = @(@{ from = "33600000001"; type = "text"; text = @{ body = "a" } }) } }) }) } | ConvertTo-Json -Depth 10
Invoke-RestMethod -Uri "http://localhost:3000/whatsapp" -Method Post -Body $body -ContentType "application/json"
```

### 5. Vérification du webhook (poignée de main Meta)

```powershell
Invoke-RestMethod -Uri "http://localhost:3000/whatsapp?hub.mode=subscribe&hub.verify_token=TA_VALEUR_DE_WHATSAPP_VERIFY_TOKEN&hub.challenge=12345"
```

Réponse attendue : `12345` (le serveur renvoie le challenge tel quel si le token correspond).

Si tu es sous macOS/Linux ou dans un vrai shell Bash, `curl` classique avec `-d`
fonctionne normalement sans ce problème d'échappement.

## Configurer WhatsApp Cloud API (Meta)

1. Sur [developers.facebook.com](https://developers.facebook.com/apps/), ouvre ton
   app → **WhatsApp → API Setup**. Tu y trouveras `WHATSAPP_PHONE_NUMBER_ID`, un
   jeton d'accès temporaire, et le numéro de test gratuit.
2. Ajoute jusqu'à 5 numéros destinataires de test dans "Manage phone number list"
   (chacun vérifié par un code reçu directement dans WhatsApp).
3. Déploie le serveur (Render/Railway) ou expose ton port local via un tunnel
   (ex: `ngrok http 3000`) — Meta exige une URL **publique en HTTPS**.
4. Dans **WhatsApp → Configuration → Webhook**, renseigne :
   - Callback URL : `https://<ton-url-publique>/whatsapp`
   - Verify token : la même valeur que `WHATSAPP_VERIFY_TOKEN` dans `.env`
   - Abonne le champ `messages`
5. Transfère un message suspect au numéro de test depuis un des numéros WhatsApp ajoutés à l'étape 2.

## Base de hoax locaux

[data/hoax-locaux.json](data/hoax-locaux.json) contient 23 entrées adaptées au
contexte béninois : 9 ancrées sur des alertes réellement vérifiées (CNIN — Centre
National d'Investigations Numériques du Bénin ; Bénin Check), 14 sur des patterns
très documentés en Afrique de l'Ouest francophone. À enrichir avec des exemples
directement collectés auprès de l'entourage (10-20 personnes, cf. cahier des
charges) pour renforcer l'argument "collecte locale et réelle" du pitch — voir la
source citée dans le `detail` de chaque entrée pour savoir laquelle est ancrée sur
une alerte précise. Chaque entrée :

| Champ | Description |
|---|---|
| `keywords` | Mots-clés pour le matching (voir [src/analyzer.js](src/analyzer.js)) |
| `score` | `vert` \| `orange` \| `rouge` \| `arnaque` |
| `techniques` | 0 à 2 techniques de manipulation |
| `lecon` | Une phrase courte et réutilisable |
| `detail` | 2-4 phrases, affichées sur `"?"` — jamais de fausse source précise, toujours une méthode de vérification générique |
| `actions` | Consignes de sécurité courtes, uniquement pour `rouge`/`arnaque` (liste vide sinon) |
| `quiz` | `{ question, options: [4], correctIndex, explanation }` — mini-test affiché sur `"quiz"` |

## Confidentialité

Le contenu des messages n'est jamais stocké. [src/privacyLog.js](src/privacyLog.js)
ajoute uniquement une ligne (`timestamp`, hash SHA-256 tronqué du numéro, score) à
`data/analysis-log.jsonl` — ce fichier est généré au runtime et ignoré par git.
