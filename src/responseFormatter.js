const SCORE_EMOJI = {
  vert: '🟢',
  orange: '🟡',
  rouge: '🔴',
  arnaque: '🚨',
};

const SCORE_LABEL = {
  vert: 'Fiable',
  orange: 'À vérifier',
  rouge: 'Désinformation probable',
  arnaque: 'Arnaque probable',
};

const QUIZ_LETTERS = ['A', 'B', 'C', 'D'];

// Réponse courte envoyée juste après l'analyse. 4 lignes pour vert/orange ; jusqu'à
// 5 pour rouge/arnaque (ligne d'actions de sécurité en plus, jugé plus important que
// la limite stricte dans ce cas précis).
function formatShortReply(result) {
  const emoji = SCORE_EMOJI[result.score] || '⚪';
  const label = SCORE_LABEL[result.score] || result.score;
  const lines = [`${emoji} ${label}`];

  if (result.techniques && result.techniques.length > 0) {
    lines.push(`Technique(s) repérée(s) : ${result.techniques.join(' + ')}`);
  }

  lines.push(`💡 ${result.lecon}`);

  const isSevere = result.score === 'rouge' || result.score === 'arnaque';
  if (isSevere && result.actions && result.actions.length > 0) {
    lines.push(`🛡 ${result.actions.join(' ')}`);
  }

  lines.push(
    result.quiz
      ? 'Réponds "?" pour les détails, ou "quiz" pour un mini-test.'
      : 'Réponds "?" pour en savoir plus.'
  );

  return lines.join('\n');
}

// Réponse détaillée, envoyée uniquement si l'utilisateur répond "?".
function formatDetailReply(result) {
  const emoji = SCORE_EMOJI[result.score] || '⚪';
  const lines = [`${emoji} En détail :`, result.detail];

  if (result.quiz) {
    lines.push('Réponds "quiz" pour tester ce que tu as retenu.');
  }

  return lines.join('\n');
}

function formatNoRecentAnalysisReply() {
  return "Je n'ai pas d'analyse récente à détailler. Transfère-moi d'abord le message à vérifier.";
}

function formatNoQuizAvailable() {
  return "Pas de mini-test disponible pour l'instant. Transfère-moi d'abord un message à vérifier.";
}

function formatQuizQuestion(quiz) {
  const optionLines = quiz.options.map((option, index) => `${QUIZ_LETTERS[index]}) ${option}`);

  return [
    `🧠 Mini-test : ${quiz.question}`,
    ...optionLines,
    'Réponds avec la lettre (A, B, C ou D).',
  ].join('\n');
}

// givenLetter attendu en minuscule ('a' | 'b' | 'c' | 'd'), déjà validé par l'appelant.
function formatQuizFeedback(givenLetter, quiz) {
  const correctLetter = QUIZ_LETTERS[quiz.correctIndex].toLowerCase();

  if (givenLetter === correctLetter) {
    return ['✅ Exact !', quiz.explanation].join('\n');
  }

  const correctOption = quiz.options[quiz.correctIndex];
  return [
    `❌ Pas tout à fait — la bonne réponse était ${correctLetter.toUpperCase()}) ${correctOption}.`,
    quiz.explanation,
  ].join('\n');
}

function formatErrorReply() {
  return "Désolé, l'analyse a rencontré un problème technique. Réessaie dans quelques instants.";
}

module.exports = {
  formatShortReply,
  formatDetailReply,
  formatNoRecentAnalysisReply,
  formatNoQuizAvailable,
  formatQuizQuestion,
  formatQuizFeedback,
  formatErrorReply,
};
