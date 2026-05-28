#!/usr/bin/env node
/**
 * get-user-token.js
 *
 * Spins up a local HTTP server on port 3000 that serves a MusicKit JS page.
 * Open http://localhost:3000 in Safari (or Chrome) and click "Authorize".
 * The page will display your user music token — paste it into APPLE_USER_TOKEN.
 *
 * Requires: APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY in env / .env
 */

import { createServer } from 'http';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import jwt from 'jsonwebtoken';

function loadEnv() {
  try {
    const lines = readFileSync('.env', 'utf8').split('\n');
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
      if (!process.env[key]) process.env[key] = val;
    }
  } catch { /* no .env */ }
}

loadEnv();

const TEAM_ID = process.env.APPLE_TEAM_ID;
const KEY_ID = process.env.APPLE_KEY_ID;
const PRIVATE_KEY_PATH = process.env.APPLE_PRIVATE_KEY;

if (!TEAM_ID || !KEY_ID || !PRIVATE_KEY_PATH) {
  console.error('Set APPLE_TEAM_ID, APPLE_KEY_ID, and APPLE_PRIVATE_KEY first.');
  process.exit(1);
}

const privateKey = readFileSync(resolve(PRIVATE_KEY_PATH), 'utf8');
const developerToken = jwt.sign({}, privateKey, {
  algorithm: 'ES256',
  expiresIn: '1h',
  issuer: TEAM_ID,
  header: { alg: 'ES256', kid: KEY_ID },
});

const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Apple Music Auth</title>
  <script src="https://js-cdn.music.apple.com/musickit/v3/musickit.js"></script>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 640px; margin: 60px auto; padding: 0 20px; }
    button { padding: 12px 24px; font-size: 16px; cursor: pointer; border-radius: 8px; border: none;
             background: #fc3c44; color: #fff; margin-top: 16px; }
    pre { background: #f4f4f4; padding: 16px; border-radius: 8px; word-break: break-all;
          white-space: pre-wrap; font-size: 13px; }
    .hidden { display: none; }
  </style>
</head>
<body>
  <h1>Apple Music User Token</h1>
  <p>Click <strong>Authorize</strong> to sign in with your Apple ID.
     Your user music token will appear below — copy it into <code>APPLE_USER_TOKEN</code>.</p>
  <button id="btn">Authorize with Apple Music</button>

  <div id="result" class="hidden">
    <h2>Your user music token:</h2>
    <pre id="token"></pre>
    <p>Copy the token above and set it as <code>APPLE_USER_TOKEN</code> in your <code>.env</code> file.</p>
  </div>

  <div id="error" class="hidden" style="color:red"></div>

  <script>
    document.getElementById('btn').addEventListener('click', async () => {
      try {
        await MusicKit.configure({
          developerToken: ${JSON.stringify(developerToken)},
          app: { name: 'Apple Music Playlist Script', build: '1.0' },
        });
        const music = MusicKit.getInstance();
        const userToken = await music.authorize();
        document.getElementById('token').textContent = userToken;
        document.getElementById('result').classList.remove('hidden');
      } catch (err) {
        document.getElementById('error').textContent = 'Error: ' + err.message;
        document.getElementById('error').classList.remove('hidden');
      }
    });
  </script>
</body>
</html>`;

const server = createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html' });
  res.end(html);
});

server.listen(3000, () => {
  console.log('Auth server running at http://localhost:3000');
  console.log('Open that URL in your browser and click Authorize.');
  console.log('Press Ctrl+C when done.\n');
});
