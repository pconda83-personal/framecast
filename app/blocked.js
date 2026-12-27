// Moderation: what Framecast never shares or lists for everyone (likes, Most liked, the reports people email).
// This is not Private: private is what one person hides on their own PC (app/library.js). Blocked is for all.
// The app, its home page, Framecast Go and the like counter (cloud/likes/blocked.mjs, the same text) all use this file.
//
// The lists hold short codes (blockedCode() below), not names, so this project never spells out the sites and words it blocks.
// Add or check one with scripts/block.js; it writes the counter's copy too. blocked.example and blockedtestword are for tests.
// Kept off the public lists by people's reports, or by hand: the counter's job (cloud/likes/worker.mjs).

// prettier-ignore
const BLOCKED_SITES = new Set(['12sev6bjh8c', '19vqnwsjyac', '1d8r18rk4nt', '1eho7wm8ndm', '1eibioqdyrc', '1hzk2wdec3d', '1nji9dgfy2z', '1wblo6cval1', '1wm02r48dup', '1wrm173fptn', '1wszleae61i', '1yios41dkb8', '1ynvdvkn280', '20ampt8tk59', '210im42mfxx', '21v330h2hud', '269f9lhbpe7', '428ic98yd0', '568otqfu37', 'f9j22xt38d', 'gwo86jdgrp', 'hvpeo9ns4h', 'qlnlil5ztn', 'qxf819mmjy', 'qxpmgsc7fx', 't8r0cqs5is', 'uku35rafxz', 'vu6imbf5ki', 'ycyt11xxo2']); // whole sites, with everything under them
// prettier-ignore
const BLOCKED_PARTS = new Set(['1m7pfd8r5zu', '1otcegn2nqo', '1unv6ue37qd', '2do03c5ww6c', '2mwcywji3o', 'drbubrvh7r', 'hr3we9uqz7', 's4kve9jlyl', 'y6yrei4xy3']); // anywhere in a site's name
// prettier-ignore
const BLOCKED_WORDS = new Set(['12s99szs1ke', '13cirpewiv2', '16p4mayz7yy', '184limrhef9', '1hb9vpgur24', '1i44jfrp8ee', '1m7pfd8r5zu', '1ryo8wjmgnx', '1sgfsvz6wkl', '1unv6ue37qd', '1uwhda71wdp', '1w7j4jspwmd', '1yyzsdyngx1', '20tlc5pvx3l', '21d2cthf9zw', '25j1j9wtbot', '2bmuy4l35rb', '2do03c5ww6c', '2e901lr5ada', '2flrvhty7a9', '2mwcywji3o', '2uf65bc6s2', '38y1n88ump', '3eh5b1ayeo', '4cx0eejus2', '6nk3yk2ogk', '7s3279gis7', '8hbb8o26gu', '8kietdcp6d', 'aig6n3b61m', 'bcq7rgsvq6', 'd3zxmkj4p7', 'drbubrvh7r', 'eivvf1uaii', 'gdkhhmlhos', 'hr3we9uqz7', 'n2b3zr9efe', 'olh73oo1l2', 'pj0tokexmi', 't2tp22n7kz', 't7anx8yn7j', 'vh24w4ziow', 'wod72tehty', 'y6yrei4xy3']); // whole words in a title or a web address

// A word's code (cyrb53, a small well-known text hash). One-way in practice, but guessable: it hides names from readers, it doesn't guard secrets.
function blockedCode(text) {
  let a = 0xdeadbeef,
    b = 0x41c6ce57;
  for (const c of String(text).toLowerCase()) {
    const n = c.codePointAt(0);
    a = Math.imul(a ^ n, 2654435761);
    b = Math.imul(b ^ n, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

const PART_SIZES = [3, 4, 5, 6, 7, 8]; // how long the parts in BLOCKED_PARTS can be
const hasBlockedWord = text =>
  String(text || '')
    .split(/[^\p{L}\p{N}]+/u)
    .some(w => w && BLOCKED_WORDS.has(blockedCode(w)));

// Is this site blocked? host: its name, such as www.example.com.
function isBlockedSite(host) {
  const labels = String(host || '')
    .toLowerCase()
    .replace(/\.$/, '')
    .split('.');
  if (labels.length < 2) return false;
  for (let i = 0; i < labels.length - 1; i++)
    if (BLOCKED_SITES.has(blockedCode(labels.slice(i).join('.')))) return true;
  if (labels.some(hasBlockedWord)) return true; // its ending too: some endings are only for such sites
  return labels.some(l =>
    PART_SIZES.some(size => {
      for (let i = 0; i + size <= l.length; i++) if (BLOCKED_PARTS.has(blockedCode(l.slice(i, i + size)))) return true;
      return false;
    }),
  );
}

// Is this video or site blocked, by its site, its address or its title?
function isBlocked({ url, title } = {}) {
  if (hasBlockedWord(title)) return true;
  let u;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  let path = u.pathname;
  try {
    path = decodeURIComponent(path);
  } catch {
    /* not valid text: checked as it is */
  }
  return isBlockedSite(u.hostname) || hasBlockedWord(path);
}

// Likes are shared from these sites only. A list of adult sites can never be complete, so a like from any other site
// stays on your PC. Only sites that keep adult videos off, or say which ones are (YouTube: page/panel-page.js). Left out on
// purpose: sites where anyone can post anything, with nothing to tell us its age limit.
const SHARED_SITES = [
  'youtube.com',
  'youtu.be',
  'deovr.com',
  'airpano.com',
  'goxr.io',
  '3dstreaming.org',
  'discover.matterport.com',
  'nationalgallery.org.uk',
  'resortlife.travel',
  'experiments.withgoogle.com',
  'wulfdesign.github.io',
];
function canBeShared({ url, title } = {}) {
  if (!URL.canParse(url) || isBlocked({ url, title })) return false;
  const host = new URL(url).hostname.replace(/\.$/, '');
  return SHARED_SITES.some(s => host === s || host.endsWith('.' + s));
}

// Takes the names of blocked sites out of a text, such as an error report.
// (?<!…): starts at the first letter of a word only. Trying every letter took a second for a word of 20,000.
const hideBlockedSites = (text, instead) =>
  String(text).replace(/(?<![\w-])[\w-]+(?:\.[\w-]+)+/g, name => (isBlockedSite(name) ? instead : name));

if (typeof module !== 'undefined')
  module.exports = {
    BLOCKED_SITES,
    BLOCKED_PARTS,
    BLOCKED_WORDS,
    blockedCode,
    isBlockedSite,
    isBlocked,
    canBeShared,
    hideBlockedSites,
  };
