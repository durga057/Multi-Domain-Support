// This file builds the final message that the user will see.
// It uses simple text templates based on the decision (REPLY or ESCALATE)
// and plugs in the documents found by the retriever.

// A helper function to build the support contact info footer for each domain.
// This is always appended to the bottom of the response so the user knows where
// to get more help if the automated answer wasn't enough.
function buildContactInfo(domain, isEscalation) {
  const contacts = {
    HackerRank: { email: 'support@hackerrank.com', web: 'https://support.hackerrank.com' },
    Claude: { email: 'support.anthropic.com', web: 'https://support.anthropic.com' },
    Visa: { phone: '1-800-VISA-911\n         (or call the number on the back of your Visa card)' },
  };

  const contact = contacts[domain];

  // If we don't know the domain, we just give a generic support label.
  if (!contact) return '\n\n📞 Contact General Support';

  // For escalations, we use a more urgent header.
  // For normal replies, we use a polite "Still need help?" header.
  const header = isEscalation
    ? `\n\n📞 Contact ${domain} / Your Card-Issuing Bank:`
    : `\n\n─── Still need help? ──────────────────────────────────\nIf this didn't fully resolve your issue, contact ${domain === 'Visa' ? 'Visa / Your Card-Issuing Bank' : domain + ' Support'}:`;

  const lines = [header];
  if (contact.email) lines.push(`  Email: ${contact.email}`);
  if (contact.web) lines.push(`  Web:   ${contact.web}`);
  if (contact.phone) lines.push(`  Phone: ${contact.phone}`);

  return lines.join('\n');
}

// Builds the final response when the decision is ESCALATE.
// Escalate means it's a fraud or security issue, so we don't try to answer it.
// We just tell the user that a human specialist will look into it.
function generateEscalation(classification, decision, docs) {
  const { domain } = classification;
  const isVisa = domain === 'Visa';

  // Visa has specific escalation wording because it usually involves stolen cards.
  const baseMessage = isVisa
    ? `We're very sorry to hear about this. Fraud and unauthorized activity are treated with the highest urgency at Visa. Please do not attempt to resolve this yourself — a specialist team needs to review your case immediately. Contact us right away at:`
    : `Thank you for reaching out to ${domain} Support. Your request has been flagged for specialist review. Our team will be happy to assist you. Please contact us at:`;

  return `⚠️  This issue requires human specialist attention.\n\n${baseMessage} ${buildContactInfo(domain, true)}`;
}

// Builds the final response when the decision is REPLY.
// This uses the documents from the knowledge base to build an answer.
function generateReply(classification, decision, docs) {
  const { domain } = classification;

  // If the retriever couldn't find any relevant documents,
  // we give a polite fallback message with contact info instead of hallucinating an answer.
  if (!docs || docs.length === 0) {
    return `I wasn't able to find specific documentation for your query in the ${domain} support knowledge base.\n\nFor the most accurate and up-to-date assistance, please reach out directly:${buildContactInfo(domain, false).replace('─── Still need help? ──────────────────────────────────\nIf this didn\'t fully resolve your issue, contact ', '')}`;
  }

  // The best matching document (index 0) becomes our main answer.
  const mainDoc = docs[0];
  let response = `Here's what I found in our ${domain} support knowledge base:\n\n📖 ${mainDoc.title}\n\n${mainDoc.content}`;

  // If there's a second document with a good score, we add it as related information.
  if (docs.length > 1) {
    const secondaryDoc = docs[1];
    response += `\n\n─── Related Information ───────────────────────────────\n📖 ${secondaryDoc.title}\n\n${secondaryDoc.content}`;
  }

  // Finally, we attach the support footer so they can reach a human if needed.
  response += buildContactInfo(domain, false);

  return response;
}

// This is the main function that routes the decision to the right response generator.
// @param {string} query          - the user's raw message
// @param {object} classification - the detected type and domain
// @param {object} decision       - whether to REPLY or ESCALATE
// @param {array}  docs           - the documents retrieved from the knowledge base
function respond(query, classification, decision, docs) {
  if (decision.action === 'ESCALATE') {
    return generateEscalation(classification, decision, docs);
  }
  return generateReply(classification, decision, docs);
}

module.exports = { respond };
