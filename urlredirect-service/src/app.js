const express = require('express');
const app = express();

app.get('/health', (req, res) => res.json({ status: 'ok', service: 'urlredirect' }));

app.listen(process.env.PORT || 8080, () =>
  console.log('UrlRedirectService listening on port', process.env.PORT || 8080)
);
