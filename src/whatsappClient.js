// Version de l'API Graph ciblée. Meta déprécie les anciennes versions au fil du
// temps — si les appels commencent à échouer avec une erreur de version, il
// suffit de bumper cette constante.
const GRAPH_API_VERSION = 'v21.0';

async function sendWhatsAppMessage(to, text) {
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const token = process.env.WHATSAPP_TOKEN;

  if (!phoneNumberId || !token) {
    throw new Error(
      'WHATSAPP_PHONE_NUMBER_ID ou WHATSAPP_TOKEN manquant — impossible d\'envoyer un message WhatsApp.'
    );
  }

  const response = await fetch(
    `https://graph.facebook.com/${GRAPH_API_VERSION}/${phoneNumberId}/messages`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to,
        type: 'text',
        text: { body: text },
      }),
    }
  );

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`Échec de l'envoi WhatsApp (HTTP ${response.status}) : ${errorBody}`);
  }

  return response.json();
}

// Marque le message reçu comme lu et affiche la bulle "en train d'écrire..." native
// de WhatsApp pendant qu'on prépare la vraie réponse (analyse locale ou appel Claude).
// Affichée ~25s max ou jusqu'à l'envoi du message suivant — largement suffisant vu la
// contrainte des 15s de réponse. Fonctionnalité récente de l'API Graph : si l'appel
// échoue avec une erreur de type "champ inconnu", il faudra bumper GRAPH_API_VERSION
// ci-dessus vers une version plus récente (non vérifiable pour l'instant, compte Meta
// bloqué en attente de vérification — voir README).
async function markAsReadWithTypingIndicator(messageId) {
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const token = process.env.WHATSAPP_TOKEN;

  if (!phoneNumberId || !token) {
    throw new Error(
      'WHATSAPP_PHONE_NUMBER_ID ou WHATSAPP_TOKEN manquant — impossible d\'afficher l\'indicateur de saisie.'
    );
  }

  const response = await fetch(
    `https://graph.facebook.com/${GRAPH_API_VERSION}/${phoneNumberId}/messages`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        status: 'read',
        message_id: messageId,
        typing_indicator: { type: 'text' },
      }),
    }
  );

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`Échec de l'indicateur de saisie (HTTP ${response.status}) : ${errorBody}`);
  }

  return response.json();
}

module.exports = { sendWhatsAppMessage, markAsReadWithTypingIndicator };
