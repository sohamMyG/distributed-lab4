// urlredirect-service/src/app.js
const express = require('express');
const IORedis = require('ioredis');

const app = express();
const PORT = process.env.PORT || 8080;
const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
const REDIS_CHANNEL = 'links';

// Redis client for reads/writes
const redis = new IORedis(REDIS_URL);

// Redis subscriber (separate connection)
const sub = new IORedis(REDIS_URL);

// on message, update local KV store in Redis
sub.subscribe(REDIS_CHANNEL, (err, count) => {
  if (err) {
    console.error('Failed to subscribe: ', err);
  } else {
    console.log(`Subscribed to ${REDIS_CHANNEL} (${count} channels)`);
  }
});

sub.on('message', async (channel, message) => {
  try {
    const ev = JSON.parse(message);
    if (ev && ev.event === 'LinkCreated' && ev.short && ev.long) {
      const key = `short:${ev.short}`;
      await redis.set(key, ev.long);
      console.log(`Stored mapping ${key} -> ${ev.long}`);
    }
  } catch (err) {
    console.error('Error handling message', err);
  }
});

// health
app.get('/health', (req, res) => res.json({ status: 'ok', service: 'urlredirect' }));

// redirect endpoint
app.get('/r/:code', async (req, res) => {
  const code = req.params.code;
  try {
    const key = `short:${code}`;
    const url = await redis.get(key);
    if (!url) return res.status(404).send('Short link not found');
    return res.redirect(url);
  } catch (err) {
    console.error('Redis error', err);
    return res.status(500).send('Internal error');
  }
});

// start
app.listen(PORT, () => {
  console.log(`UrlRedirectService listening on port ${PORT}`);
  console.log('Redis at', REDIS_URL);
});
