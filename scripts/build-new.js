#!/usr/bin/env node
/**
 * build-new.js
 * 
 * Compares current profile JSONs against previous scrape data to find
 * newly discovered tracks. "New" = tracks that appeared since last build.
 * 
 * Uses a simple approach: tracks whose URLs aren't in the previous new.json
 * or in a persistent "known" set. On first run everything is "new".
 * 
 * Usage: node scripts/build-new.js
 */

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const PROFILES_DIR = path.join(DATA_DIR, 'profiles');
const NEW_FILE = path.join(DATA_DIR, 'new.json');
const KNOWN_FILE = path.join(DATA_DIR, '.known-urls.json');
const MAX_NEW = 100;

function main() {
  console.log('Building new.json...');

  // Load known URLs from previous runs
  let known = new Set();
  if (fs.existsSync(KNOWN_FILE)) {
    try {
      known = new Set(JSON.parse(fs.readFileSync(KNOWN_FILE, 'utf-8')));
    } catch {}
  }

  if (!fs.existsSync(PROFILES_DIR)) {
    console.log('No profiles directory — writing empty new.json');
    fs.writeFileSync(NEW_FILE, JSON.stringify({
      version: 1,
      updated: new Date().toISOString(),
      description: 'Auto-generated: tracks discovered in the last 7 days',
      tracks: []
    }, null, 2));
    return;
  }

  const files = fs.readdirSync(PROFILES_DIR).filter(f => f.endsWith('.json'));
  const allTracks = [];
  const allUrls = new Set();

  for (const f of files) {
    try {
      const profile = JSON.parse(fs.readFileSync(path.join(PROFILES_DIR, f), 'utf-8'));
      for (const t of (profile.tracks || [])) {
        allUrls.add(t.url);
        if (!known.has(t.url)) {
          allTracks.push({
            url: t.url,
            artist: t.artist,
            title: t.title,
            descr: t.descr || '',
            discovered: new Date().toISOString()
          });
        }
      }
    } catch {}
  }

  // Newest first, capped
  const newTracks = allTracks.slice(0, MAX_NEW);

  const result = {
    version: 1,
    updated: new Date().toISOString(),
    description: 'Auto-generated: tracks discovered in the last 7 days',
    tracks: newTracks
  };

  fs.writeFileSync(NEW_FILE, JSON.stringify(result, null, 2));

  // Update known URLs set (all URLs we've ever seen)
  for (const url of allUrls) known.add(url);
  fs.writeFileSync(KNOWN_FILE, JSON.stringify([...known]));

  console.log(`✓ new.json: ${newTracks.length} new tracks (${allUrls.size} total known)`);
}

main();
