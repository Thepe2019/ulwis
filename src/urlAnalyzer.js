// Analyse heuristique des liens présents dans un message : aucune requête réseau,
// seulement des motifs structurels connus pour être associés aux sites frauduleux.
// Ce ne sont que des indices transmis à Claude en plus du texte — jamais une preuve,
// et jamais présenté à l'utilisateur comme une "vérification en direct" du lien.

const URL_REGEX = /https?:\/\/[^\s<>"')]+/gi;

const URL_SHORTENERS = [
  'bit.ly', 'tinyurl.com', 'cutt.ly', 'shorturl.at', 'is.gd', 't.co',
  'ow.ly', 'rebrand.ly', 'bl.ink', 'buff.ly', 'rb.gy', 'shrtco.de',
];

// TLD peu coûteux et fréquemment utilisés pour des domaines jetables d'arnaque
// (ex: le "benin-grant.obtenir.buzz" signalé par le CNIN). Liste volontairement
// conservatrice : un domaine dans cette liste est un indice, pas une preuve.
const SUSPICIOUS_TLDS = [
  'buzz', 'xyz', 'top', 'click', 'win', 'loan', 'work', 'gq', 'tk', 'ml',
  'cf', 'monster', 'rest', 'quest', 'cam',
];

// Marques fréquemment usurpées + leur(s) vrai(s) domaine(s) connu(s). Liste courte
// et volontairement prudente — un nom de marque absent d'ici n'est simplement pas
// vérifié, ce n'est pas un signal en soi.
const BRAND_OFFICIAL_DOMAINS = {
  whatsapp: ['whatsapp.com'],
  facebook: ['facebook.com', 'fb.com'],
  unicef: ['unicef.org'],
  gouvernement: ['gouv.bj'],
  gouv: ['gouv.bj'],
};

const IPV4_HOST_REGEX = /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/;

function extractUrls(text) {
  return text.match(URL_REGEX) || [];
}

function getHostname(url) {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

function analyzeUrl(url) {
  const hostname = getHostname(url);
  const flags = [];

  if (!hostname) {
    return { url, flags: ['url_non_parsable'] };
  }

  if (IPV4_HOST_REGEX.test(hostname)) {
    flags.push('adresse_ip_au_lieu_dun_nom_de_domaine');
  }

  if (URL_SHORTENERS.some((shortener) => hostname === shortener || hostname.endsWith(`.${shortener}`))) {
    flags.push('raccourcisseur_durl_destination_cachee');
  }

  const tld = hostname.split('.').pop();
  if (SUSPICIOUS_TLDS.includes(tld)) {
    flags.push(`extension_de_domaine_peu_fiable_(.${tld})`);
  }

  for (const [brand, officialDomains] of Object.entries(BRAND_OFFICIAL_DOMAINS)) {
    const mentionsBrand = hostname.includes(brand);
    const isOfficialDomain = officialDomains.some(
      (domain) => hostname === domain || hostname.endsWith(`.${domain}`)
    );
    if (mentionsBrand && !isOfficialDomain) {
      flags.push(`nom_"${brand}"_present_mais_domaine_non_officiel`);
    }
  }

  return { url, flags };
}

// Retourne uniquement les liens qui portent au moins un signal — un lien "propre"
// n'a rien d'intéressant à signaler à Claude.
function analyzeUrls(text) {
  return extractUrls(text)
    .map(analyzeUrl)
    .filter((analysis) => analysis.flags.length > 0);
}

// Bloc de texte à injecter dans le prompt envoyé à Claude. Retourne '' si rien à signaler.
function formatUrlContextForPrompt(text) {
  const flagged = analyzeUrls(text);
  if (flagged.length === 0) return '';

  const lines = flagged.map(
    ({ url, flags }) => `- ${url} → signaux structurels détectés : ${flags.join(', ')}`
  );

  return [
    '',
    "Analyse heuristique automatique des liens présents dans le message (indices structurels uniquement, pas une vérification en temps réel du contenu du site) :",
    ...lines,
  ].join('\n');
}

module.exports = {
  extractUrls,
  analyzeUrl,
  analyzeUrls,
  formatUrlContextForPrompt,
};
