// This file is responsible for reading the user's query and figuring out:
// 1. Which product domain it belongs to (HackerRank, Claude, or Visa)
// 2. What type of request it is (FAQ, Billing, Fraud, etc.)
// 3. How confident we are about our answer (0.0 to 1.0)
// We do all this using simple keyword matching — no AI API needed!

// These are the words that help us identify which product the user is talking about.
// For example, if someone says "my visa card was declined", we know it's a Visa issue.
const DOMAIN_KEYWORDS = {
  HackerRank: [
    'hackerrank', 'hacker rank', 'coding challenge', 'code challenge',
    'coding test', 'assessment', 'submission', 'certificate', 'leaderboard',
    'contest', 'compile', 'runtime', 'plagiarism', 'test case', 'badge',
    'hackerrank for work', 'recruiter', 'candidate', 'skill test',
    'programming challenge', 'time limit', 'memory limit', 'code editor',
  ],
  Claude: [
    'claude', 'anthropic', 'claude.ai', 'claude api', 'llm', 'language model',
    'ai assistant', 'ai model', 'model usage', 'prompt', 'token', 'context window',
    'rate limit claude', 'api key claude', 'claude subscription', 'ai tool',
    'generative ai', 'chatbot anthropic',
  ],
  Visa: [
    'visa', 'card', 'credit card', 'debit card', 'transaction', 'payment',
    'bank', 'atm', 'pin', 'chip', 'contactless', 'chargeback', 'merchant',
    'statement', 'balance', 'declined', 'card blocked', 'activate card',
    'lost card', 'stolen card', 'travel notice', 'foreign transaction',
    'cashback', 'rewards', 'spending limit', 'fraud alert',
  ],
};

// These are the words that help us understand what kind of problem the user has.
// For example, "hacked" or "stolen" tells us it's a fraud problem.
// I put Fraud first because it's the most serious and should be caught first.
const TYPE_KEYWORDS = {
  Fraud: [
    'fraud', 'unauthorized', 'not me', 'not mine', 'someone else', 'hacked',
    'stolen', 'theft', 'identity theft', 'scam', 'phishing', 'compromised',
    'breach', 'without my permission', 'without my knowledge',
    'i did not authorize', 'i didnt authorize', "didn't authorize",
    'suspicious charge', 'suspicious transaction',
  ],
  'Account Access': [
    'login', 'log in', 'sign in', 'password', 'forgot password', 'reset password',
    'locked out', 'locked account', 'cant access', "can't access", 'account blocked',
    'verification code', 'otp', 'email not received', 'account disabled',
    'suspended account',
  ],
  Billing: [
    'billing', 'charge', 'charged', 'invoice', 'subscription', 'payment failed',
    'payment issue', 'pricing', 'plan', 'upgrade', 'downgrade', 'cancel plan',
    'refund', 'money back', 'overcharged', 'charged twice', 'double charge',
    'wrong amount', 'billed incorrectly', 'receipt', 'transaction fee',
  ],
  'Technical Issue': [
    'error', 'bug', 'crash', 'not working', 'broken', 'fail', 'failed',
    'timeout', 'slow', 'performance', 'api error', '429', '500', '503',
    'compile error', 'runtime error', 'submission failed', 'code not running',
    'page not loading', 'app crash', 'cannot submit', "can't submit",
  ],
  Permissions: [
    '2fa', 'two factor', 'two-factor', 'authentication', 'authenticator',
    'totp', 'security key', 'access control', 'role', 'permission', 'admin',
    'enable security', 'disable 2fa', 'backup code', 'recovery code',
  ],
  FAQ: [
    'how do i', 'how to', 'what is', 'can i', 'is it possible', 'where can',
    'what are', 'does it', 'explain', 'guide', 'tutorial', 'steps', 'help with',
    'feature', 'documentation', 'info about', 'tell me about',
  ],
};

// This helper counts how many keywords from a list appear in the user's query.
// More matches = more confident we are about the classification.
function countMatches(q, keywords) {
  return keywords.filter((kw) => q.includes(kw)).length;
}

// Here I'm figuring out which product domain the query belongs to.
// I go through all three domains and count keyword matches.
// Whichever has the most matches wins.
function detectDomain(q) {
  let best = { domain: 'HackerRank', matchCount: 0 };

  for (const [domain, keywords] of Object.entries(DOMAIN_KEYWORDS)) {
    const count = countMatches(q, keywords);
    if (count > best.matchCount) {
      best = { domain, matchCount: count };
    }
  }

  return best;
}

// Here I'm figuring out the type of request (FAQ, Fraud, Billing, etc.)
// I check in priority order because Fraud is more urgent than FAQ.
// Whichever type has the most keyword matches is selected.
function detectType(q) {
  const priority = ['Fraud', 'Account Access', 'Billing', 'Technical Issue', 'Permissions', 'FAQ'];
  let best = { type: 'Other', matchCount: 0 };

  for (const type of priority) {
    const count = countMatches(q, TYPE_KEYWORDS[type]);
    if (count > best.matchCount) {
      best = { type, matchCount: count };
    }
  }

  return best;
}

// This gives us a confidence score based on how many keywords matched.
// If nothing matched (total = 0), we give a low confidence of 0.3.
// The more matches, the higher the confidence — up to a max of 0.97.
function computeConfidence(domainMatches, typeMatches) {
  const total = domainMatches + typeMatches;
  if (total === 0) return 0.3;
  if (total === 1) return 0.55;
  if (total === 2) return 0.70;
  if (total === 3) return 0.80;
  if (total === 4) return 0.88;
  return Math.min(0.97, 0.88 + (total - 4) * 0.03);
}

// These are the valid company names from the CSV.
// We use this to check if the "company" column gives us a reliable domain hint.
const VALID_DOMAINS = new Set(['HackerRank', 'Claude', 'Visa']);

// This is the main function that classifies a user query.
// If the CSV already tells us the company (like "Visa"), we trust that and skip keyword detection for domain.
// Then we still use keywords to figure out the request type.
// @param {string} query   - the user's support message
// @param {string} company - the company from the CSV (optional hint)
function classify(query, company) {
  const q = query.toLowerCase();

  // If the company field is a valid domain, use it directly instead of guessing from keywords.
  // This makes classification much more accurate when the company is known.
  const hintedDomain = VALID_DOMAINS.has(company) ? company : null;
  const { domain: detectedDomain, matchCount: domainHits } = detectDomain(q);
  const domain = hintedDomain || detectedDomain;

  const { type, matchCount: typeHits } = detectType(q);

  // If we got the domain from the company column, we boost confidence a bit
  // because we're more sure about the domain being correct.
  const baseConfidence = computeConfidence(domainHits, typeHits);
  const confidence = hintedDomain
    ? Math.min(0.97, baseConfidence + 0.15)
    : baseConfidence;

  // Build a simple reason string so we can show the user why we classified this way
  const reasoning = hintedDomain
    ? `Domain "${domain}" provided explicitly in ticket. Matched ${typeHits} type keyword(s) for "${type}".`
    : (domainHits === 0 && typeHits === 0
        ? 'No strong keyword signals detected — using default classification.'
        : `Matched ${domainHits} domain keyword(s) for "${domain}" and ${typeHits} type keyword(s) for "${type}".`);

  return { type, domain, confidence, reasoning };
}

module.exports = { classify };
