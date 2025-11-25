const express = require('express');
const app = express();
app.use(express.json());

app.get('/health', (req, res) => res.json({ status: 'ok', service: 'urlshortener' }));

app.listen(process.env.PORT || 3000, () =>
  console.log('UrlShortenerService listening on port', process.env.PORT || 3000)
);
