require('dotenv').config();

const express = require('express');
const whatsappWebhook = require('./webhook');

const app = express();
const port = process.env.PORT || 3000;

// Meta envoie les webhooks en JSON.
app.use(express.json());

app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.use(whatsappWebhook);

app.listen(port, () => {
  console.log(`Serveur démarré sur le port ${port}`);
});
