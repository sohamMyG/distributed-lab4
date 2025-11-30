// urlshortener-service/src/app.js
const express = require('express');
const { Pool } = require('pg');
const IORedis = require('ioredis');

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;
const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
const REDIS_CHANNEL = 'links';

// Postgres connection pool
const pool = new Pool({
  host: process.env.PG_HOST || 'localhost',
  port: process.env.PG_PORT || 5432,
  user: process.env.PG_USER || 'postgres',
  password: process.env.PG_PASSWORD || 'postgres',
  database: process.env.PG_DATABASE || 'urlshortener'
});

// Redis publisher
const redis = new IORedis(REDIS_URL);

// initialize database
(async () => {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS links (
        id SERIAL PRIMARY KEY,
        short TEXT UNIQUE NOT NULL,
        long_url TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    console.log("PostgreSQL initialized");
  } catch (err) {
    console.error("PostgreSQL init error:", err);
    process.exit(1);
  } finally {
    client.release();
  }
})();

// short code generator
function generateCode(length = 6) {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let out = '';
  for (let i = 0; i < length; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

// health
app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'urlshortener' });
});

// create short link
app.post('/links', async (req, res) => {
  const { url } = req.body;
  if (!url) return res.status(400).json({ error: 'url is required' });

  let code;
  for (let tries = 0; tries < 5; tries++) {
    code = generateCode();
    try {
      await pool.query(
        'INSERT INTO links (short, long_url) VALUES ($1, $2)',
        [code, url]
      );
      break;
    } catch (err) {
      if (err.code === '23505') {
        // unique violation (short code collision)
        code = null;
        continue;
      } else {
        console.error("DB insert error:", err);
        return res.status(500).json({ error: 'internal db error' });
      }
    }
  }

  if (!code) return res.status(500).json({ error: "failed to generate unique code" });

  // publish event
  const event = {
    event: 'LinkCreated',
    short: code,
    long: url,
    created_at: new Date().toISOString()
  };
  try {
    await redis.publish(REDIS_CHANNEL, JSON.stringify(event));
  } catch (err) {
    console.error("Failed to publish event:", err);
    // no rollback – by design
  }

  res.status(201).json({ short: code, url });
});

// lookup short code (optional debugging)
app.get('/links/:code', async (req, res) => {
  const { code } = req.params;
  const result = await pool.query(
    'SELECT long_url FROM links WHERE short = $1',
    [code]
  );

  if (result.rows.length === 0)
    return res.status(404).json({ error: 'not found' });

  res.json({ url: result.rows[0].long_url });
});

app.listen(PORT, () => {
  console.log(`UrlShortenerService listening on port ${PORT}`);
  console.log('Redis publisher at', REDIS_URL, 'channel:', REDIS_CHANNEL);
});
