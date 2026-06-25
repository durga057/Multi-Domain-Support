// This file decides what the agent should DO with a query.
// After we classify the query, we need to decide:
//   - Should we answer it ourselves? (REPLY)
//   - Or is it too risky and needs a human? (ESCALATE)
// The rules here are intentionally simple and clear to avoid mistakes.

// These request types are ALWAYS sent to a human because they involve security.
// Fraud = someone stole money. Account Access = someone might be locked out.
// We never try to resolve these automatically because getting it wrong could be dangerous.
const ESCALATE_TYPES = new Set(['Fraud', 'Account Access']);

// These are sensitive words that tell us the situation is serious,
// even if the classifier didn't label it as "Fraud".
// For example, someone saying "hacked" should always go to a human agent.
const SENSITIVE_KEYWORDS = [
  'unauthorized',
  'someone else',
  'not me',
  'not mine',
  'stolen',
  'theft',
  'hacked',
  'compromised',
  'breach',
  'illegal',
  'fraud',
  'scam',
  'lost card',
  'missing card',
  'dispute',
  'lawyer',
  'legal',
  'lawsuit',
  'police',
  'fbi',
  'crime',
  'identity theft',
  'without my permission',
  'without my knowledge',
  'i did not authorize',
  'i didnt authorize',
  "didn't authorize",
];

// These are billing-related words that mean the user has an actual dispute,
// not just a question about billing. Real disputes need human review.
const BILLING_DISPUTE_KEYWORDS = [
  'charged twice',
  'double charge',
  'wrong amount',
  'overcharged',
  'refund my',
  'give me a refund',
  'money back',
  'did not receive',
  "didn't receive",
  'never arrived',
  'billed incorrectly',
];

// This is the main decision function.
// It goes through a set of rules in order to decide ESCALATE or REPLY.
// I put Fraud first because it's the most urgent case.
// @param {object} classification - what the classifier decided (type, domain, confidence)
// @param {string} query          - the original query from the user
function decide(classification, query) {
  const queryLower = query.toLowerCase();
  const { type } = classification;

  // Rule 1: Fraud is always escalated — no exceptions.
  // We can't risk getting a fraud case wrong by answering it automatically.
  if (type === 'Fraud') {
    return {
      action: 'ESCALATE',
      reason: 'Fraud-related issues require immediate human intervention for security.',
    };
  }

  // Rule 2: Account Access issues are escalated because someone might be locked out
  // due to a security breach, and only a human can verify identity safely.
  if (type === 'Account Access') {
    return {
      action: 'ESCALATE',
      reason: 'Account access issues may indicate a security breach — human review required.',
    };
  }

  // Rule 3: Even if the type is not Fraud, check if the message contains dangerous words.
  // This catches cases the classifier might have missed.
  const triggeredKeyword = SENSITIVE_KEYWORDS.find((kw) => queryLower.includes(kw));
  if (triggeredKeyword) {
    return {
      action: 'ESCALATE',
      reason: `Query contains sensitive term "${triggeredKeyword}" — escalating for human review.`,
    };
  }

  // Rule 4: If it's a billing issue but the user is asking for a refund or disputing a charge,
  // we send it to a human because money disputes need careful handling.
  if (type === 'Billing') {
    const triggeredBillingKw = BILLING_DISPUTE_KEYWORDS.find((kw) => queryLower.includes(kw));
    if (triggeredBillingKw) {
      return {
        action: 'ESCALATE',
        reason: `Billing dispute detected ("${triggeredBillingKw}") — requires human financial review.`,
      };
    }
  }

  // If none of the above rules triggered, it's safe to reply automatically.
  return {
    action: 'REPLY',
    reason: 'Query is a standard support request — safe for automated response.',
  };
}

module.exports = { decide };
