#!/usr/bin/env node
/**
 * scrape-profiles.js
 * 
 * Fetches every creator in data/creators.json from soundgasm.net,
 * parses their track list, and writes per-creator JSON + updates creators.json
 * with track counts and last-scraped timestamps.
 * 
 * Usage: node scripts/scrape-profiles.js
 * 
 * Rate-limited to 1 request per 2 seconds to be polite to soundgasm.net.
 */

const fs = require('fs');
const path = require('path');
const https = require('https');

const DATA_DIR = path.join(__dirname, '..', 'data');
const PROFILES_DIR = path.join(DATA_DIR, 'profiles');
const CREATORS_FILE = path.join(DATA_DIR, 'creators.json');
const DELAY_MS = 2000; // 2s between requests

/** Blocked content filter — same regex as the app */
const BLOCKED = /\b(loli\w*|shota\w*|under\s?age\w*|pre-?teens?|child(ren)?|kids?|minors?|(1[0-7]|[1-9])\s?(yo|y\/o|years?[\s-]old))\b/i;

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function fetch(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (soundgasm-catalog scraper)' },
      timeout: 30000
    }, res => {
      if (res.statusCode === 301 || res.statusCode === 302) {
        return fetch(res.headers.location).then(resolve, reject);
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode} for ${url}`));
      }
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error(`Timeout: ${url}`)); });
  });
}

function slugTitle(s) {
  try { s = decodeURIComponent(s); } catch {}
  return s.replace(/[-_]+/g, ' ').trim();
}

function parseProfile(html, creatorName) {
  const tracks = [];
  const seen = new Set();

  // Match track links: /u/CreatorName/track-slug
  const linkRegex = /href="(?:https?:\/\/soundgasm\.net)?\/u\/([^"\/]+)\/([^"\/\s?#]+)\/?"/gi;
  // Match descriptions that follow track links
  const descRegex = /class="soundDescription"[^>]*>([^<]*)</gi;

  const links = [];
  let m;
  while ((m = linkRegex.exec(html)) !== null) {
    if (m[1].toLowerCase() === creatorName.toLowerCase()) {
      links.push({ artist: m[1], slug: m[2], index: m.index });
    }
  }

  // Extract titles from <a> tags — find the text content
  const titleRegex = /href="(?:https?:\/\/soundgasm\.net)?\/u\/[^"\/]+\/[^"\/\s?#]+\/?"\s*>([^<]*)</gi;
  const titles = {};
  while ((m = titleRegex.exec(html)) !== null) {
    const slug = m[0].match(/\/u\/[^"\/]+\/([^"\/\s?#]+)/)?.[1];
    if (slug) titles[slug] = m[1].trim();
  }

  // Extract descriptions
  const descs = [];
  while ((m = descRegex.exec(html)) !== null) {
    descs.push({ text: m[1].trim(), index: m.index });
  }

  for (const link of links) {
    const url = `https://soundgasm.net/u/${creatorName}/${link.slug}`;
    if (seen.has(url)) continue;
    seen.add(url);

    const title = titles[link.slug] || slugTitle(link.slug);

    // Find the first description that appears after this link
    const desc = descs.find(d => d.index > link.index)?.text || '';

    // Apply content filter
    if (BLOCKED.test([title, desc, slugTitle(link.slug)].join(' '))) continue;

    tracks.push({ url, artist: creatorName, title, descr: desc });
  }

  return tracks;
}

async function scrapeCreator(creator) {
  const name = creator.name;
  console.log(`  Scraping ${name}...`);

  try {
    const html = await fetch(`https://soundgasm.net/u/${name}/`);
    const tracks = parseProfile(html, name);

    if (tracks.length === 0) {
      console.log(`    ⚠ No tracks found for ${name}`);
      return { ...creator, trackCount: 0, lastScraped: new Date().toISOString(), error: 'no_tracks' };
    }

    // Write per-creator profile
    if (!fs.existsSync(PROFILES_DIR)) fs.mkdirSync(PROFILES_DIR, { recursive: true });
    fs.writeFileSync(
      path.join(PROFILES_DIR, `${name}.json`),
      JSON.stringify({ creator: name, scraped: new Date().toISOString(), tracks }, null, 2)
    );

    console.log(`    ✓ ${tracks.length} tracks`);
    return { ...creator, trackCount: tracks.length, lastScraped: new Date().toISOString(), error: undefined };
  } catch (err) {
    console.error(`    ✗ Error: ${err.message}`);
    return { ...creator, lastScraped: new Date().toISOString(), error: err.message };
  }
}

async function main() {
  console.log('=== soundgasm-catalog scraper ===\n');

  if (!fs.existsSync(CREATORS_FILE)) {
    console.error('creators.json not found');
    process.exit(1);
  }

  const catalog = JSON.parse(fs.readFileSync(CREATORS_FILE, 'utf-8'));
  const creators = catalog.creators || [];
  console.log(`Found ${creators.length} creators to scrape\n`);

  const updated = [];
  for (let i = 0; i < creators.length; i++) {
    const result = await scrapeCreator(creators[i]);
    updated.push(result);
    // Rate limit: wait between requests (skip after last)
    if (i < creators.length - 1) await sleep(DELAY_MS);
  }

  // Update creators.json
  catalog.creators = updated;
  catalog.updated = new Date().toISOString();
  fs.writeFileSync(CREATORS_FILE, JSON.stringify(catalog, null, 2));

  const total = updated.reduce((s, c) => s + (c.trackCount || 0), 0);
  console.log(`\nDone. ${updated.length} creators, ${total} total tracks.`);
}

main().catch(err => {
  console.error('Fatal:', err);
  process.exit(1);
});
