#!/usr/bin/env node
/**
 * validate-creator.js
 * 
 * Checks if a soundgasm creator exists and has tracks.
 * Used by the add-creator GitHub Action before adding to creators.json.
 * 
 * Usage: node scripts/validate-creator.js <creator_name>
 * 
 * Exit codes:
 *   0 = valid creator with tracks
 *   1 = invalid / no tracks / error
 */

const https = require('https');
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const CREATORS_FILE = path.join(DATA_DIR, 'creators.json');
const ADDITIONS_FILE = path.join(DATA_DIR, 'additions.json');

/** Blocked content filter — same regex as the app */
const BLOCKED = /\b(loli\w*|shota\w*|under\s?age\w*|pre-?teens?|child(ren)?|kids?|minors?|(1[0-7]|[1-9])\s?(yo|y\/o|years?[\s-]old))\b/i;

function fetch(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (soundgasm-catalog validator)' },
      timeout: 30000
    }, res => {
      if (res.statusCode === 301 || res.statusCode === 302) {
        return fetch(res.headers.location).then(resolve, reject);
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode}`));
      }
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('Timeout')); });
  });
}

async function main() {
  const name = process.argv[2];
  if (!name) {
    console.error('Usage: node validate-creator.js <creator_name>');
    process.exit(1);
  }

  // Validate name format
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(name)) {
    console.error(`✗ Invalid creator name: "${name}"`);
    process.exit(1);
  }

  // Check if already exists
  if (fs.existsSync(CREATORS_FILE)) {
    const catalog = JSON.parse(fs.readFileSync(CREATORS_FILE, 'utf-8'));
    if (catalog.creators.some(c => c.name.toLowerCase() === name.toLowerCase())) {
      console.log(`⚠ Creator "${name}" already in catalog — will re-scrape`);
      // Don't exit — allow re-scrape
    }
  }

  console.log(`Validating ${name}...`);

  try {
    const html = await fetch(`https://soundgasm.net/u/${name}/`);

    // Count track links
    const linkRegex = /href="(?:https?:\/\/soundgasm\.net)?\/u\/[^"\/]+\/[^"\/\s?#]+\/?"/gi;
    const matches = html.match(linkRegex) || [];

    if (matches.length === 0) {
      console.error(`✗ No tracks found for "${name}"`);
      process.exit(1);
    }

    // Check content filter on page
    if (BLOCKED.test(html)) {
      console.error(`✗ Creator "${name}" contains blocked content`);
      process.exit(1);
    }

    console.log(`✓ "${name}" is valid: ~${matches.length} track links found`);

    // Add to creators.json if not already there
    const catalog = fs.existsSync(CREATORS_FILE)
      ? JSON.parse(fs.readFileSync(CREATORS_FILE, 'utf-8'))
      : { version: 1, updated: new Date().toISOString(), creators: [] };

    if (!catalog.creators.some(c => c.name.toLowerCase() === name.toLowerCase())) {
      catalog.creators.push({
        name,
        added: new Date().toISOString().split('T')[0],
        source: 'user_submission',
        trackCount: 0
      });
      catalog.updated = new Date().toISOString();
      fs.writeFileSync(CREATORS_FILE, JSON.stringify(catalog, null, 2));
      console.log(`  Added "${name}" to creators.json`);
    }

    // Add to additions.json
    const additions = fs.existsSync(ADDITIONS_FILE)
      ? JSON.parse(fs.readFileSync(ADDITIONS_FILE, 'utf-8'))
      : { version: 1, updated: new Date().toISOString(), description: 'User-submitted creators', creators: [] };

    if (!additions.creators.some(c => c.name.toLowerCase() === name.toLowerCase())) {
      additions.creators.push({
        name,
        added: new Date().toISOString(),
        estimatedTracks: matches.length
      });
      additions.updated = new Date().toISOString();
      fs.writeFileSync(ADDITIONS_FILE, JSON.stringify(additions, null, 2));
      console.log(`  Added "${name}" to additions.json`);
    }

  } catch (err) {
    console.error(`✗ Could not reach "${name}": ${err.message}`);
    process.exit(1);
  }
}

main();
