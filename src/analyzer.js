const fs = require('fs');
const path = require('path');
const Anthropic = require('@anthropic-ai/sdk');

const HOAX_DB_PATH = path.join(__dirname, '..', 'data', 'hoax-locaux.json');
const VALID_SCORES = ['vert', 'orange', 'rouge'];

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
        source: 'local',
      };
    }
  }

  return null;
}

const ANALYSIS_TOOL = {
  name: 'submit_analysis',
  description:
    "Soumet le résultat structuré de l'analyse d'un message pour détecter de la désinformation.",
  input_schema: {
    type: 'object',
    properties: {
      score: {
        type: 'string',
        enum: VALID_SCORES,
        description:
          'vert = fiable ou sans signal de manipulation, orange = doute/à vérifier, rouge = désinformation probable',
      },
      techniques: {
        type: 'array',
        items: { type: 'string' },
        minItems: 1,
        maxItems: 2,
        description:
          "1 à 2 techniques de manipulation détectées, nommées simplement (ex: \"Urgence artificielle\", \"Fausse source\")",
      },
      lecon: {
        type: 'string',
        description:
          "Une seule phrase courte, réutilisable par l'utilisateur pour reconnaître ce type de message à l'avenir.",
      },
      detail: {
        type: 'string',
        description:
          "2 à 4 phrases qui expliquent le raisonnement, affichées seulement si l'utilisateur demande plus de détails.",
      },
    },
    required: ['score', 'techniques', 'lecon', 'detail'],
  },
};

const SYSTEM_PROMPT = `Tu es un assistant d'éducation aux médias intégré à un bot WhatsApp destiné à de jeunes adultes sans formation particulière en vérification de l'information.

Un utilisateur transfère un message qu'il a reçu et veut savoir s'il doit s'en méfier. Analyse le texte fourni et appelle l'outil submit_analysis avec :
- un score de fiabilité (vert/orange/rouge)
- 1 à 2 techniques de manipulation identifiées, nommées simplement, sans jargon
- une micro-leçon d'une phrase, formulée pour que l'utilisateur puisse la retenir et l'appliquer seul la prochaine fois
- un détail de 2 à 4 phrases pour approfondir si demandé

Contraintes de ton : jamais condescendant, jamais moralisateur, jamais alarmiste. L'utilisateur ne doit pas se sentir jugé s'il a cru au message. Si le message est manifestement neutre ou factuel (pas d'intention manipulatoire décelable), donne un score vert et dis-le simplement plutôt que d'inventer des techniques.`;

async function analyzeWithClaude(messageText) {
  const client = getAnthropicClient();
  const model = process.env.CLAUDE_MODEL || 'claude-haiku-4-5-20251001';

  const response = await client.messages.create({
    model,
    max_tokens: 1024,
    system: SYSTEM_PROMPT,
    tools: [ANALYSIS_TOOL],
    tool_choice: { type: 'tool', name: 'submit_analysis' },
    messages: [
      {
        role: 'user',
        content: `Message à analyser :\n"""\n${messageText}\n"""`,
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
  if (!Array.isArray(result.techniques) || result.techniques.length === 0) {
    throw new Error('Techniques manquantes ou invalides dans la réponse de Claude.');
  }
  if (!result.lecon || !result.detail) {
    throw new Error('Leçon ou détail manquant dans la réponse de Claude.');
  }

  return {
    score: result.score,
    techniques: result.techniques.slice(0, 2),
    lecon: result.lecon,
    detail: result.detail,
    source: 'claude',
  };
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
