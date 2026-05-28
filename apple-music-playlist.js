#!/usr/bin/env node
/**
 * apple-music-playlist.js
 *
 * Fetches all artists from an Apple Music library playlist via the Apple Music REST API.
 *
 * Required environment variables (or .env file):
 *   APPLE_TEAM_ID      – 10-character Apple Developer Team ID
 *   APPLE_KEY_ID       – MusicKit key ID (from Apple Developer portal)
 *   APPLE_PRIVATE_KEY  – Path to the .p8 private key file downloaded from Apple
 *   APPLE_USER_TOKEN   – User music token (run `node get-user-token.js` to obtain)
 *
 * Optional:
 *   PLAYLIST_NAME      – Filter to a specific playlist by name (case-insensitive substring match)
 *                        If omitted, lists artists from all playlists
 *
 * Usage:
 *   PLAYLIST_NAME="My Playlist" node apple-music-playlist.js
 */

import jwt from 'jsonwebtoken';
import { readFileSync } from 'fs';
import { resolve } from 'path';

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

function loadEnv() {
  // Simple .env loader — supports KEY=value lines, ignores comments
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
  } catch {
    // No .env file — rely on environment
  }
}

loadEnv();

const TEAM_ID = process.env.APPLE_TEAM_ID;
const KEY_ID = process.env.APPLE_KEY_ID;
const PRIVATE_KEY_PATH = process.env.APPLE_PRIVATE_KEY;
const USER_TOKEN = process.env.APPLE_USER_TOKEN;
const PLAYLIST_FILTER = process.env.PLAYLIST_NAME ?? '';

const MUSIC_API = 'https://api.music.apple.com/v1';

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

function validateConfig() {
  const missing = [];
  if (!TEAM_ID) missing.push('APPLE_TEAM_ID');
  if (!KEY_ID) missing.push('APPLE_KEY_ID');
  if (!PRIVATE_KEY_PATH) missing.push('APPLE_PRIVATE_KEY');
  if (!USER_TOKEN) missing.push('APPLE_USER_TOKEN');

  if (missing.length) {
    console.error('Missing required environment variables:\n  ' + missing.join('\n  '));
    console.error('\nSee README or run: node get-user-token.js');
    process.exit(1);
  }
}

// ---------------------------------------------------------------------------
// Developer token (JWT)
// ---------------------------------------------------------------------------

function createDeveloperToken() {
  const privateKey = readFileSync(resolve(PRIVATE_KEY_PATH), 'utf8');
  return jwt.sign({}, privateKey, {
    algorithm: 'ES256',
    expiresIn: '1h',
    issuer: TEAM_ID,
    header: { alg: 'ES256', kid: KEY_ID },
  });
}

// ---------------------------------------------------------------------------
// Apple Music API helpers
// ---------------------------------------------------------------------------

async function appleRequest(path, developerToken) {
  const url = `${MUSIC_API}${path}`;
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${developerToken}`,
      'Music-User-Token': USER_TOKEN,
    },
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Apple Music API error ${res.status} for ${path}: ${body}`);
  }

  return res.json();
}

async function fetchAllPages(firstPath, developerToken) {
  const items = [];
  let path = firstPath;

  while (path) {
    const data = await appleRequest(path, developerToken);
    items.push(...(data.data ?? []));
    // Apple paginates via data.next — it's a full path like /v1/me/...
    path = data.next ? data.next.replace(MUSIC_API, '') : null;
  }

  return items;
}

// ---------------------------------------------------------------------------
// Core logic
// ---------------------------------------------------------------------------

async function fetchArtistsFromPlaylist(playlist, developerToken) {
  const id = playlist.id;
  const name = playlist.attributes?.name ?? id;

  console.log(`\nPlaylist: "${name}"`);

  const tracks = await fetchAllPages(
    `/me/library/playlists/${id}/tracks`,
    developerToken
  );

  if (!tracks.length) {
    console.log('  (empty)');
    return { name, artists: [] };
  }

  const artists = [
    ...new Set(
      tracks
        .map((t) => t.attributes?.artistName)
        .filter(Boolean)
    ),
  ].sort((a, b) => a.localeCompare(b));

  artists.forEach((a) => console.log(`  - ${a}`));
  console.log(`  (${artists.length} unique artist${artists.length !== 1 ? 's' : ''})`);

  return { name, artists };
}

async function main() {
  validateConfig();

  const developerToken = createDeveloperToken();

  console.log('Fetching library playlists...');
  const allPlaylists = await fetchAllPages('/me/library/playlists', developerToken);

  const playlists = PLAYLIST_FILTER
    ? allPlaylists.filter((p) =>
        p.attributes?.name?.toLowerCase().includes(PLAYLIST_FILTER.toLowerCase())
      )
    : allPlaylists;

  if (!playlists.length) {
    console.log(
      PLAYLIST_FILTER
        ? `No playlists matching "${PLAYLIST_FILTER}" found.`
        : 'No playlists found in your library.'
    );
    return;
  }

  console.log(`Found ${playlists.length} playlist${playlists.length !== 1 ? 's' : ''}.`);

  const results = [];
  for (const playlist of playlists) {
    const result = await fetchArtistsFromPlaylist(playlist, developerToken);
    results.push(result);
  }

  // Summary: all unique artists across matched playlists
  if (playlists.length > 1) {
    const allArtists = [...new Set(results.flatMap((r) => r.artists))].sort((a, b) =>
      a.localeCompare(b)
    );
    console.log(`\n=== All unique artists across ${playlists.length} playlists ===`);
    allArtists.forEach((a) => console.log(`  - ${a}`));
    console.log(`Total: ${allArtists.length} unique artist${allArtists.length !== 1 ? 's' : ''}`);
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
