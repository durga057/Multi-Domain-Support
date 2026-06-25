// This file searches our local knowledge base (JSON files) to find
// documents that are relevant to the user's query.
// Think of it like a mini search engine that works completely offline.
// It scores each document based on how many keywords from the query match.

const fs = require('fs');
const path = require('path');

// Each product domain has its own JSON file with support articles.
// We load the right one based on which domain was detected by the classifier.
const CORPUS_FILES = {
  HackerRank: 'hackerrank.json',
  Claude:     'claude.json',
  Visa:       'visa.json',
};

// These are very common English words that appear everywhere and don't help with matching.
// We remove them before comparing, so words like "the" or "is" don't accidentally boost the score.
const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'your', 'have',
  'not', 'are', 'you', 'can', 'will', 'how', 'what', 'when', 'where',
  'why', 'who', 'was', 'has', 'had', 'its', 'into', 'our', 'all',
  'but', 'any', 'may', 'more', 'also', 'some', 'been', 'than', 'then',
  'they', 'their', 'there', 'here', 'just', 'out', 'about', 'get',
  'use', 'set', 'new', 'each', 'way', 'make', 'over', 'do', 'did',
  'does', 'would', 'could', 'should', 'now', 'my', 'me', 'an', 'is',
  'in', 'on', 'at', 'to', 'of', 'a', 'i',
]);

// Load the JSON knowledge base for a given domain.
// If the file doesn't exist or has an error, we return an empty list
// so the agent can still give a fallback response instead of crashing.
function loadCorpus(domain) {
  const filename = CORPUS_FILES[domain];
  if (!filename) return [];

  const filepath = path.join(__dirname, filename);
  try {
    const raw = fs.readFileSync(filepath, 'utf-8');
    return JSON.parse(raw);
  } catch (err) {
    console.error(`[retriever] Failed to load corpus for ${domain}:`, err.message);
    return [];
  }
}

// This breaks a sentence into individual meaningful words.
// We lowercase everything and remove punctuation so "Password" and "password" count as the same.
// We also filter out stop words and very short tokens like "a" or "is".
function tokenize(text) {
  return (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t));
}

// This gives a document a relevance score based on how many query words appear in it.
// I give more weight to title matches because if the title matches, the document is very likely relevant.
// Tag and content matches also add to the score, just with different weights.
function scoreDocument(queryTokens, doc) {
  if (queryTokens.length === 0) return 0;

  // We put the content of each field into a Set so lookups are fast (O(1))
  const titleTokens    = new Set(tokenize(doc.title    || ''));
  const tagTokens      = new Set((doc.tags || []).flatMap((t) => tokenize(t)));
  const categoryTokens = new Set(tokenize(doc.category || ''));
  const contentTokens  = new Set(tokenize(doc.content  || ''));

  let score = 0;

  // For each word in the query, check if it appears in any part of the document.
  // Title match gets 1.5 bonus because it's the strongest signal.
  for (const token of queryTokens) {
    if (contentTokens.has(token))  score += 1.0;
    if (titleTokens.has(token))    score += 1.5;
    if (tagTokens.has(token))      score += 1.2;
    if (categoryTokens.has(token)) score += 0.8;
  }

  // Normalize the score so it's between 0 and 1 regardless of how long the query is.
  const maxPossible = queryTokens.length * (1.0 + 1.5 + 1.2 + 0.8);
  return score / maxPossible;
}

// This is the main function that finds the most relevant documents for a query.
// We return the top-K results (default 3) sorted by score — highest first.
// We also filter out documents with very low scores (below 0.03) to avoid junk results.
// @param {string} query  - the user's original support message
// @param {string} domain - which product domain to search in
// @param {number} topK   - how many top results to return
function retrieve(query, domain, topK = 3) {
  const corpus = loadCorpus(domain);
  if (!corpus.length) return [];

  const queryTokens = tokenize(query);

  // Score every document in the knowledge base against the query
  const scored = corpus.map((doc) => ({
    ...doc,
    score: scoreDocument(queryTokens, doc),
  }));

  // Sort by score (best first), filter out near-zero matches, and return top K
  return scored
    .filter((d) => d.score > 0.03)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

module.exports = { retrieve };
