const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const LOG_PATH = path.join(__dirname, '..', 'data', 'analysis-log.jsonl');

// Confidentialité par design : on ne conserve jamais le texte du message,
// seulement un score et un identifiant non réversible dérivé du numéro.
function hashPhoneNumber(phoneNumber) {
  return crypto.createHash('sha256').update(phoneNumber).digest('hex').slice(0, 16);
}

async function appendAnalysisLog(phoneNumber, score) {
  const entry = {
    timestamp: new Date().toISOString(),
    phoneHash: hashPhoneNumber(phoneNumber),
    score,
  };

  try {
    await fs.promises.appendFile(LOG_PATH, JSON.stringify(entry) + '\n', 'utf-8');
  } catch (error) {
    // Le log est un bonus (argument de pitch confidentialité), pas critique pour
    // la réponse à l'utilisateur : on logge l'échec côté serveur sans jamais
    // faire échouer la requête WhatsApp à cause de ça.
    console.error('[privacyLog] Échec écriture log analyse :', error);
  }
}

module.exports = {
  appendAnalysisLog,
  hashPhoneNumber,
};
