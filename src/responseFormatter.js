const SCORE_EMOJI = {
  vert: '🟢',
  orange: '🟡',
  rouge: '🔴',
};

const SCORE_LABEL = {
  vert: 'Fiable',
  orange: 'À vérifier',
  rouge: 'Désinformation probable',
};

// Réponse courte, max 4 lignes, envoyée juste après l'analyse.
function formatShortReply(result) {
  const emoji = SCORE_EMOJI[result.score] || '⚪';
  const label = SCORE_LABEL[result.score] || result.score;
  const techniquesLine = result.techniques.join(' + ');

  return [
    `${emoji} ${label}`,
    `Technique(s) repérée(s) : ${techniquesLine}`,
    `💡 ${result.lecon}`,
    'Réponds "?" pour en savoir plus.',
  ].join('\n');
}

// Réponse détaillée, envoyée uniquement si l'utilisateur répond "?".
function formatDetailReply(result) {
  const emoji = SCORE_EMOJI[result.score] || '⚪';
  return [`${emoji} En détail :`, result.detail].join('\n');
}

function formatNoRecentAnalysisReply() {
  return "Je n'ai pas d'analyse récente à détailler. Transfère-moi d'abord le message à vérifier.";
}

function formatErrorReply() {
  return "Désolé, l'analyse a rencontré un problème technique. Réessaie dans quelques instants.";
}

module.exports = {
  formatShortReply,
  formatDetailReply,
  formatNoRecentAnalysisReply,
  formatErrorReply,
};
