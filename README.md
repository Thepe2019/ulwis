# Bot WhatsApp de vérification de désinformation

MVP pour l'UNESCO Youth Hackathon 2026 — "Play Your Part". Un utilisateur transfère
un message suspect au bot sur WhatsApp ; le bot vérifie d'abord une base locale de
hoax connus, sinon interroge Claude, et répond avec un score de fiabilité, 1-2
techniques de manipulation détectées et une micro-leçon. Répondre "?" à une analyse
donne un détail plus long (mis en cache en mémoire, pas persisté).

Détail du projet : voir [cahier_des_charges_bot_whatsapp_mil.md](cahier_des_charges_bot_whatsapp_mil.md).

## État de vérification

Le projet est passé de Twilio à WhatsApp Cloud API (Meta) — création de compte
Twilio bloquée par un souci de vérification téléphone. Testé en exécution le
10/08/2026 avec le nouveau code Meta : `/health`, la poignée de main webhook `GET`,
le parsing du payload JSON entrant, le matching sur la base de hoax locaux et
l'option `"?"` fonctionnent comme attendu.

**Résolu** : une erreur `Object with ID '...' does not exist` bloquait tout envoi —
c'était une typo de transcription dans `WHATSAPP_PHONE_NUMBER_ID` (deux chiffres
inversés). Corrigé et re-testé : le fallback Claude fonctionne (testé avec une
vraie clé `ANTHROPIC_API_KEY`), et l'envoi Graph API atteint maintenant l'étape
finale attendue.

**Point non résolu — bloque la démo live** : l'envoi échoue avec
`(#131030) Recipient phone number not in allowed list`. C'est exactement le
blocage rencontré plus tôt en essayant d'ajouter un numéro destinataire de test
(y compris le numéro personnel de l'équipe) dans la console Meta — donc pas un
bug du code, mais un compte/numéro de test à débloquer côté Meta avant le 16 août.
Sans un destinataire autorisé, aucun message ne peut être livré, en démo comme en
usage réel. Prévoir la vidéo de démo en filet de sécurité (section 9 du cahier des
charges) si ce n'est pas résolu à temps.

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

### 4. Vérification du webhook (poignée de main Meta)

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

[data/hoax-locaux.json](data/hoax-locaux.json) contient actuellement 3 exemples
**placeholder** explicitement marqués `"placeholder": true` — à remplacer par les
15-20 hoax réels collectés par l'équipe. Chaque entrée : `keywords` (mots-clés pour
le matching), `score`, `techniques`, `lecon`, `detail`.

## Confidentialité

Le contenu des messages n'est jamais stocké. [src/privacyLog.js](src/privacyLog.js)
ajoute uniquement une ligne (`timestamp`, hash SHA-256 tronqué du numéro, score) à
`data/analysis-log.jsonl` — ce fichier est généré au runtime et ignoré par git.
