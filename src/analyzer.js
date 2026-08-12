const fs = require('fs');
const path = require('path');
const Anthropic = require('@anthropic-ai/sdk');
const { formatUrlContextForPrompt } = require('./urlAnalyzer');

const HOAX_DB_PATH = path.join(__dirname, '..', 'data', 'hoax-locaux.json');
// Jamais de simple vrai/faux : "arnaque" est distinct de "rouge" (désinformation)
// car elle appelle des actions de sécurité différentes (ne pas cliquer, ne pas payer...).
const VALID_SCORES = ['vert', 'orange', 'rouge', 'arnaque'];

let anthropicClient = null;
function getAnthropicClient() {
  if (!anthropicClient) {
    if (!process.env.ANTHROPIC_API_KEY) {
      throw new Error('ANTHROPIC_API_KEY manquante — impossible d\'appeler Claude.');
    }
    anthropicClient = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  }
  return anthropicClient;
}

function loadHoaxDatabase() {
  const raw = fs.readFileSync(HOAX_DB_PATH, 'utf-8');
  const parsed = JSON.parse(raw);
  return parsed.hoaxes || [];
}

// Chargée une fois au démarrage : le fichier ne change pas pendant que le process tourne.
const hoaxDatabase = loadHoaxDatabase();

const COMBINING_DIACRITICS = new RegExp('[̀-ͯ]', 'g');

function normalize(text) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(COMBINING_DIACRITICS, ''); // retire les accents pour un matching plus tolérant
}

// Matching simple par mots-clés : un hoax est considéré comme trouvé si au moins
// min(2, nb_mots_clés) de ses mots-clés apparaissent dans le message. Volontairement
// naïf (pas de NLP) — suffisant pour une base de 15-20 entrées collectées à la main.
function matchLocalHoax(messageText) {
  const normalizedMessage = normalize(messageText);

  for (const hoax of hoaxDatabase) {
    const requiredMatches = Math.min(2, hoax.keywords.length);
    const matchCount = hoax.keywords.filter((keyword) =>
      normalizedMessage.includes(normalize(keyword))
    ).length;

    if (matchCount >= requiredMatches) {
      return {
        score: hoax.score,
        techniques: hoax.techniques,
        lecon: hoax.lecon,
        detail: hoax.detail,
        actions: hoax.actions || [],
        quiz: hoax.quiz || null,
        source: 'local',
      };
    }
  }

  return null;
}

const ANALYSIS_TOOL = {
  name: 'submit_analysis',
  description:
    "Soumet le résultat structuré de l'analyse d'un message pour détecter de la désinformation ou une arnaque.",
  input_schema: {
    type: 'object',
    properties: {
      score: {
        type: 'string',
        enum: VALID_SCORES,
        description:
          "vert = fiable ou sans signal de manipulation, orange = douteux/invérifiable en l'état, " +
          'rouge = désinformation probable (fausse info, canular, contexte trompeur), ' +
          "arnaque = tentative d'escroquerie/phishing (vise à voler de l'argent ou des données)",
      },
      techniques: {
        type: 'array',
        items: { type: 'string' },
        minItems: 0,
        maxItems: 2,
        description:
          '0 à 2 techniques de manipulation détectées, nommées simplement, en français courant ' +
          '(ex: "Urgence artificielle", "Fausse autorité", "Appât au gain"). Liste vide si score vert.',
      },
      lecon: {
        type: 'string',
        description:
          'Une seule phrase courte, ancrée dans un élément concret du message reçu (une ' +
          'expression, un chiffre, une promesse précise) — jamais une leçon générique qui ' +
          "pourrait s'appliquer à n'importe quel message. Réutilisable par l'utilisateur pour " +
          "reconnaître ce type de message à l'avenir.",
      },
      detail: {
        type: 'string',
        description:
          '3 à 5 phrases denses, en trois temps : (1) ce qui, précisément dans CE message, a ' +
          'déclenché ton analyse — cite un élément concret ; (2) pourquoi cette technique ' +
          'fonctionne psychologiquement (le mécanisme qui pousse à y croire ou agir vite) ; ' +
          '(3) UNE méthode de vérification générique et actionnable. Jamais de nom de source, ' +
          "organisme ou URL précis inventé — jamais de généralité qui ignore le message reçu.",
      },
      actions: {
        type: 'array',
        items: { type: 'string' },
        minItems: 0,
        maxItems: 3,
        description:
          'Uniquement pour score rouge ou arnaque : 1 à 3 consignes de sécurité très courtes ' +
          '("Ne clique pas sur le lien", "Ne transfère pas ce message", ' +
          '"Ne communique jamais tes informations bancaires"). Liste vide pour vert/orange.',
      },
      quiz: {
        type: 'object',
        description:
          "Mini-quiz à choix multiples pour entraîner l'utilisateur à repérer seul ce type de " +
          'signal — toujours généré, même pour un score vert (dans ce cas sur un signal ' +
          "d'alerte général de désinformation plutôt que sur ce message précis).",
        properties: {
          question: {
            type: 'string',
            description:
              'Question courte et concrète, ancrée si possible dans un élément réel du message ' +
              'analysé (une expression ou un détail qui y figure) plutôt qu\'une question abstraite ' +
              'qui marcherait pour n\'importe quel message.',
          },
          options: {
            type: 'array',
            items: { type: 'string' },
            minItems: 4,
            maxItems: 4,
            description:
              '4 options courtes. Les 3 mauvaises réponses doivent être plausibles et ' +
              'instructives — des erreurs de raisonnement réalistes qu\'un débutant pourrait ' +
              'vraiment faire — jamais des options absurdes ou trivialement fausses : le but est ' +
              'de tester une vraie compréhension, pas de deviner par élimination.',
          },
          correctIndex: {
            type: 'integer',
            minimum: 0,
            maximum: 3,
            description: "Index (0 à 3) de la bonne réponse dans 'options'.",
          },
          explanation: {
            type: 'string',
            description:
              'Deux phrases dans un ton encourageant : justifie la bonne réponse, PUIS donne un ' +
              'repère réutilisable pour reconnaître ce même pattern dans un message différent.',
          },
        },
        required: ['question', 'options', 'correctIndex', 'explanation'],
      },
    },
    required: ['score', 'techniques', 'lecon', 'detail', 'actions', 'quiz'],
  },
};

const SYSTEM_PROMPT = `Tu es un assistant d'éducation aux médias intégré à un bot WhatsApp destiné à de jeunes adultes sans formation particulière en vérification de l'information.

Un utilisateur transfère un message qu'il a reçu et veut savoir s'il doit s'en méfier. Analyse le texte fourni et appelle l'outil submit_analysis.

Échelle de score (jamais de simple vrai/faux — la réalité est plus nuancée) :
- vert : fiable, ou factuel, aucune manipulation décelable
- orange : douteux ou invérifiable en l'état, mérite une vérification
- rouge : désinformation probable (fausse information, canular, contexte trompeur, contenu ancien présenté comme récent...)
- arnaque : tentative d'escroquerie/phishing (vise à voler de l'argent, des données personnelles ou bancaires, ou pousse vers un lien suspect)

Règles strictes :
1. N'invente jamais de nom de source, d'organisme officiel ou d'URL précis que tu ne peux pas vérifier réellement — c'est plus dangereux que de ne rien citer. Dans "detail", termine plutôt par une méthode générique que l'utilisateur peut appliquer lui-même (chercher les mots-clés sur un site d'actualité reconnu, consulter le site officiel de l'organisme mentionné...).
2. Jamais de score chiffré ni de pourcentage de confiance — reste sur l'échelle vert/orange/rouge/arnaque.
3. Pour rouge et arnaque uniquement : remplis "actions" avec des consignes de sécurité concrètes et courtes. Liste vide sinon.
4. Personnalisation obligatoire : ancre "lecon" et "detail" dans un élément concret et précis du message reçu (une expression, un chiffre, une promesse, un nom cité) — jamais une leçon générique interchangeable d'un message à l'autre. L'utilisateur doit sentir que tu as vraiment lu SON message, pas récité un cours théorique.
5. "detail" doit permettre une compréhension complète, pas juste un constat : (a) ce qui, précisément dans ce message, a déclenché ton analyse, (b) pourquoi cette technique fonctionne psychologiquement — le mécanisme qui pousse à y croire ou à agir vite —, puis (c) une méthode de vérification générique et actionnable.
6. Génère toujours un mini-quiz à choix multiples qui aide l'utilisateur à s'entraîner à repérer seul ce type de signal — même pour un score vert (quiz sur un signal d'alerte général dans ce cas). Ancre la question dans un élément concret du message quand c'est possible. Les 3 mauvaises réponses doivent être plausibles et instructives (de vraies erreurs de raisonnement), jamais absurdes — le quiz doit tester une compréhension réelle, pas se deviner par élimination. L'explication finale justifie la bonne réponse ET donne un repère réutilisable pour reconnaître ce pattern ailleurs.
7. Ton : jamais condescendant, jamais moralisateur, jamais alarmiste. L'utilisateur ne doit pas se sentir jugé s'il a cru au message. Philosophie du projet : on ne demande pas à l'utilisateur de nous faire confiance, on l'aide à devenir capable de vérifier lui-même.
8. Si une "Analyse heuristique automatique des liens" est fournie avec le message : ce sont des indices structurels détectés automatiquement (extension de domaine, raccourcisseur, usurpation de marque...), jamais une vérification réelle du contenu du site. Utilise-les comme UN signal parmi d'autres dans ton raisonnement, mais ne dis jamais avoir "visité", "vérifié" ou "consulté" le lien toi-même — tu n'en es pas capable.`;

async function analyzeWithClaude(messageText) {
  const client = getAnthropicClient();
  const model = process.env.CLAUDE_MODEL || 'claude-haiku-4-5-20251001';

  const urlContext = formatUrlContextForPrompt(messageText);

  const response = await client.messages.create({
    model,
    max_tokens: 1536,
    system: SYSTEM_PROMPT,
    tools: [ANALYSIS_TOOL],
    tool_choice: { type: 'tool', name: 'submit_analysis' },
    messages: [
      {
        role: 'user',
        content: `Message à analyser :\n"""\n${messageText}\n"""${urlContext}`,
      },
    ],
  });

  const toolUse = response.content.find(
    (block) => block.type === 'tool_use' && block.name === 'submit_analysis'
  );

  if (!toolUse) {
    throw new Error('Claude n\'a pas retourné de résultat structuré (pas de tool_use).');
  }

  const result = toolUse.input;

  if (!VALID_SCORES.includes(result.score)) {
    throw new Error(`Score invalide retourné par Claude : ${result.score}`);
  }
  if (!Array.isArray(result.techniques)) {
    throw new Error('Techniques manquantes ou invalides dans la réponse de Claude.');
  }
  if (!result.lecon || !result.detail) {
    throw new Error('Leçon ou détail manquant dans la réponse de Claude.');
  }

  const quiz = validateQuiz(result.quiz);

  return {
    score: result.score,
    techniques: result.techniques.slice(0, 2),
    lecon: result.lecon,
    detail: result.detail,
    actions: Array.isArray(result.actions) ? result.actions.slice(0, 3) : [],
    quiz,
    source: 'claude',
  };
}

// Un quiz malformé ne doit jamais faire planter toute l'analyse : on le rejette
// silencieusement (log + null) plutôt que de bloquer la réponse principale à l'utilisateur.
function validateQuiz(quiz) {
  if (
    !quiz ||
    typeof quiz.question !== 'string' ||
    !Array.isArray(quiz.options) ||
    quiz.options.length !== 4 ||
    !Number.isInteger(quiz.correctIndex) ||
    quiz.correctIndex < 0 ||
    quiz.correctIndex > 3 ||
    typeof quiz.explanation !== 'string'
  ) {
    console.error('[analyzer] Quiz malformé retourné par Claude, ignoré :', quiz);
    return null;
  }
  return quiz;
}

// Point d'entrée principal : vérifie d'abord la base locale (rapide, gratuit),
// n'appelle Claude que si aucun hoax connu ne correspond.
async function analyzeMessage(messageText) {
  const localMatch = matchLocalHoax(messageText);
  if (localMatch) {
    return localMatch;
  }

  return analyzeWithClaude(messageText);
}

module.exports = {
  analyzeMessage,
  matchLocalHoax,
  analyzeWithClaude,
};
