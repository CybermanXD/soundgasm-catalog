#!/usr/bin/env node
/**
 * build-hot.js
 * 
 * Reads all per-creator profile JSONs and builds hot.json:
 * - Takes up to 5 tracks from each creator (most prolific first)
 * - Caps at 200 tracks total
 * - Sorted by creator track count descending (hottest creators first)
 * 
 * Usage: node scripts/build-hot.js
 */

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const PROFILES_DIR = path.join(DATA_DIR, 'profiles');
const HOT_FILE = path.join(DATA_DIR, 'hot.json');
const MAX_PER_CREATOR = 5;
const MAX_TOTAL = 200;

function main() {
  console.log('Building hot.json...');

  if (!fs.existsSync(PROFILES_DIR)) {
    console.log('No profiles directory — writing empty hot.json');
    fs.writeFileSync(HOT_FILE, JSON.stringify({
      version: 1,
      updated: new Date().toISOString(),
      description: 'Auto-generated: creators with most tracks, refreshed daily',
      tracks: []
    }, null, 2));
    return;
  }

  const files = fs.readdirSync(PROFILES_DIR).filter(f => f.endsWith('.json'));
  
  // Load all profiles, sort by track count descending
  const profiles = files.map(f => {
    try {
      return JSON.parse(fs.readFileSync(path.join(PROFILES_DIR, f), 'utf-8'));
    } catch { return null; }
  }).filter(Boolean).sort((a, b) => (b.tracks?.length || 0) - (a.tracks?.length || 0));

  const tracks = [];
  for (const profile of profiles) {
    if (tracks.length >= MAX_TOTAL) break;
    const slice = (profile.tracks || []).slice(0, MAX_PER_CREATOR);
    for (const t of slice) {
      if (tracks.length >= MAX_TOTAL) break;
      tracks.push({
        url: t.url,
        artist: t.artist,
        title: t.title,
        descr: t.descr || ''
      });
    }
  }

  const hot = {
    version: 1,
    updated: new Date().toISOString(),
    description: 'Auto-generated: creators with most tracks, refreshed daily',
    tracks
  };

  fs.writeFileSync(HOT_FILE, JSON.stringify(hot, null, 2));
  console.log(`✓ hot.json: ${tracks.length} tracks from ${profiles.length} creators`);
}

main();
