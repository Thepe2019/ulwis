const express = require('express');
const { analyzeMessage } = require('./analyzer');
const { appendAnalysisLog } = require('./privacyLog');
const { sendWhatsAppMessage, markAsReadWithTypingIndicator } = require('./whatsappClient');
const {
  formatShortReply,
  formatDetailReply,
  formatNoRecentAnalysisReply,
  formatNoQuizAvailable,
  formatQuizQuestion,
  formatQuizFeedback,
  formatErrorReply,
} = require('./responseFormatter');

const router = express.Router();

// Cache en mémoire pour "?" et "quiz" (dernière analyse par numéro expéditeur, plus
// un drapeau "en attente d'une réponse au quiz"). Volontairement non persisté : si le
// process redémarre (fréquent sur free tier), le cache est vidé — acceptable pour une
// démo et évite d'introduire une DB.
const lastAnalysisByPhone = new Map();
const CACHE_TTL_MS = 10 * 60 * 1000;

function getCachedEntry(phoneNumber) {
  const cached = lastAnalysisByPhone.get(phoneNumber);
  if (!cached) return null;

  if (Date.now() - cached.timestamp > CACHE_TTL_MS) {
    lastAnalysisByPhone.delete(phoneNumber);
    return null;
  }

  return cached;
}

function setCachedAnalysis(phoneNumber, result) {
  lastAnalysisByPhone.set(phoneNumber, { result, timestamp: Date.now(), awaitingQuizAnswer: false });
}

function setAwaitingQuizAnswer(phoneNumber, value) {
  const cached = lastAnalysisByPhone.get(phoneNumber);
  if (cached) {
    cached.awaitingQuizAnswer = value;
  }
}

const QUIZ_ANSWER_LETTERS = ['a', 'b', 'c', 'd'];

// Meta appelle cette route une seule fois, au moment où on enregistre l'URL du
// webhook dans la console développeur, pour vérifier qu'on en est bien propriétaire.
router.get('/whatsapp', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token === process.env.WHATSAPP_VERIFY_TOKEN) {
    res.status(200).send(challenge);
  } else {
    console.error('[webhook] Échec de la vérification du webhook (verify_token invalide).');
    res.sendStatus(403);
  }
});

// Structure d'un événement entrant Meta :
// { entry: [{ changes: [{ value: { messages: [{ from, type, text: { body } }] } }] }] }
// D'autres événements (accusés de lecture, messages non-texte) passent par la même
// route : on les ignore silencieusement plutôt que de planter dessus.
function extractIncomingTextMessage(body) {
  const message = body?.entry?.[0]?.changes?.[0]?.value?.messages?.[0];

  if (!message || message.type !== 'text' || !message.from) {
    return null;
  }

  return {
    from: message.from,
    text: (message.text?.body || '').trim(),
    messageId: message.id,
  };
}

router.post('/whatsapp', async (req, res) => {
  const incoming = extractIncomingTextMessage(req.body);

  if (!incoming) {
    // Pas un message texte entrant (statut de livraison, image, audio, etc.) :
    // rien à traiter, mais on accuse quand même réception pour éviter les retries Meta.
    res.sendStatus(200);
    return;
  }

  const { from, text, messageId } = incoming;

  if (!text) {
    await trySend(from, 'Transfère-moi le message que tu veux vérifier.', res);
    return;
  }

  // Best-effort : affiche "en train d'écrire..." pendant qu'on prépare la réponse.
  // Ne doit jamais bloquer ni faire échouer le traitement du message si ça échoue.
  if (messageId) {
    try {
      await markAsReadWithTypingIndicator(messageId);
    } catch (typingError) {
      console.error(
        '[webhook] Indicateur de saisie non affiché (non bloquant) :',
        typingError
      );
    }
  }

  const normalized = text.trim().toLowerCase();

  try {
    if (normalized === '?') {
      const entry = getCachedEntry(from);
      await sendWhatsAppMessage(
        from,
        entry ? formatDetailReply(entry.result) : formatNoRecentAnalysisReply()
      );
      res.sendStatus(200);
      return;
    }

    if (normalized === 'quiz') {
      const entry = getCachedEntry(from);
      if (entry?.result?.quiz) {
        setAwaitingQuizAnswer(from, true);
        await sendWhatsAppMessage(from, formatQuizQuestion(entry.result.quiz));
      } else {
        await sendWhatsAppMessage(from, formatNoQuizAvailable());
      }
      res.sendStatus(200);
      return;
    }

    // Une lettre seule (a/b/c/d) n'est traitée comme réponse au quiz que si on est
    // effectivement en attente d'une réponse — sinon un vrai message d'un mot comme
    // "a" serait mal interprété.
    const entry = getCachedEntry(from);
    if (entry?.awaitingQuizAnswer && entry.result?.quiz && QUIZ_ANSWER_LETTERS.includes(normalized)) {
      setAwaitingQuizAnswer(from, false);
      await sendWhatsAppMessage(from, formatQuizFeedback(normalized, entry.result.quiz));
      res.sendStatus(200);
      return;
    }

    const result = await analyzeMessage(text);
    setCachedAnalysis(from, result);
    // Ne bloque pas la réponse à l'utilisateur sur l'écriture du log (non critique).
    appendAnalysisLog(from, result.score);

    await sendWhatsAppMessage(from, formatShortReply(result));
    res.sendStatus(200);
  } catch (error) {
    console.error('[webhook] Erreur lors de l\'analyse du message :', error);
    await trySend(from, formatErrorReply(), res);
  }
});

// Envoie un message et répond 200 à Meta dans tous les cas — si l'envoi WhatsApp
// échoue aussi, on le logge mais on n'y peut plus rien pour cette requête.
async function trySend(to, text, res) {
  try {
    await sendWhatsAppMessage(to, text);
  } catch (sendError) {
    console.error('[webhook] Échec de l\'envoi du message WhatsApp :', sendError);
  }
  res.sendStatus(200);
}

module.exports = router;
