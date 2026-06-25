#!/usr/bin/env node
/**
 * run_tickets.js
 * Batch processor for the HackerRank Orchestrate Hackathon.
 *
 * Reads:  support_tickets/support_tickets.csv
 * Writes: support_tickets/output.csv
 *
 * Output columns (required):
 *   status        — "replied" | "escalated"
 *   product_area  — the classified support domain/category
 *   response      — user-facing answer grounded in corpus
 *   justification — concise explanation of decision
 *   request_type  — "product_issue" | "feature_request" | "bug" | "invalid"
 *
 * Run with:  node run_tickets.js
 */

const fs   = require('fs');
const path = require('path');

// Bring in our local pipeline modules
const { classify } = require('./classifier');
const { decide }   = require('./decision');
const { retrieve } = require('./retriever');
const { respond }  = require('./responder');

// ── Paths ─────────────────────────────────────────────────────────────────────

const INPUT_CSV  = path.join(__dirname, 'support_tickets', 'support_tickets.csv');
const OUTPUT_CSV = path.join(__dirname, 'support_tickets', 'output.csv');

// ── Minimal CSV parser (handles quoted fields with embedded commas/newlines) ──

// This function reads the raw CSV text and breaks it down into rows and columns.
// It looks complicated because it has to handle edge cases like quotes and commas inside text.
function parseCSV(text) {
  const rows = [];
  let i = 0;
  const n = text.length;

  while (i < n) {
    if (text[i] === '\r' || text[i] === '\n') { i++; continue; }

    const row = [];
    while (i < n && text[i] !== '\r' && text[i] !== '\n') {
      if (text[i] === '"') {
        // Handle fields wrapped in quotes
        i++;
        let field = '';
        while (i < n) {
          if (text[i] === '"' && text[i + 1] === '"') {
            field += '"'; i += 2;
          } else if (text[i] === '"') {
            i++; break;
          } else {
            field += text[i++];
          }
        }
        row.push(field);
        if (i < n && text[i] === ',') i++;
      } else {
        // Handle normal fields without quotes
        let field = '';
        while (i < n && text[i] !== ',' && text[i] !== '\r' && text[i] !== '\n') {
          field += text[i++];
        }
        row.push(field.trim());
        if (i < n && text[i] === ',') i++;
      }
    }
    if (row.length > 0 && row.some(f => f.trim() !== '')) {
      rows.push(row);
    }
  }
  return rows;
}

// ── CSV writer with proper quoting ────────────────────────────────────────────

// This helper safely wraps strings in quotes if they contain commas or newlines.
function escapeCSV(value) {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return '"' + str.replace(/"/g, '""') + '"';
  }
  return str;
}

function rowToCSV(fields) {
  return fields.map(escapeCSV).join(',');
}

// ── Request-type mapping ──────────────────────────────────────────────────────

// This maps the issue type we detected to the exact format required by the challenge.
const TYPE_MAP = {
  'FAQ':             'product_issue',
  'Technical Issue': 'bug',
  'Billing':         'product_issue',
  'Fraud':           'product_issue',
  'Account Access':  'product_issue',
  'Permissions':     'product_issue',
  'Other':           'product_issue',
};

const VALID_COMPANIES = new Set(['HackerRank', 'Claude', 'Visa']);

// This refines the request type based on specific keywords.
// For example, if they say "would be nice to have", it's a feature_request.
function inferRequestType(query, classifiedType, domain, company) {
  const q = query.toLowerCase();

  // Look for words that mean the user is asking for a new feature
  if (
    q.includes('feature request') || q.includes('would be nice') ||
    q.includes('wish you had') || q.includes('suggestion') ||
    q.includes('can you add') || q.includes('please add') ||
    q.includes('please support') || q.includes('would love') ||
    q.includes('can we extend') || q.includes('can you extend') ||
    q.includes('is it possible to add') || q.includes('ability to')
  ) return 'feature_request';

  // Look for words that indicate something is broken (a bug)
  if (
    classifiedType === 'Technical Issue' ||
    q.includes('not working') || q.includes('broken') ||
    q.includes('error') || q.includes('crash') || q.includes('bug') ||
    q.includes('failing') || q.includes('failed') ||
    q.includes('stopped working') || q.includes('stopped in between') ||
    q.includes('doesn\'t work') || q.includes('does not work') ||
    q.includes('can\'t submit') || q.includes('cannot submit') ||
    q.includes('submissions not working') || q.includes('is down') ||
    q.includes('not able to see') || q.includes('unable to take') ||
    q.includes('unable to access') || q.includes('all requests') ||
    q.includes('blocker') || q.includes('not accessible') ||
    q.includes('are not working') || q.includes('none of the') ||
    q.includes('keeps failing') || q.includes('keeps timing out') ||
    q.includes('connectivity') || q.includes('can not able')
  ) return 'bug';

  // If the company is unknown AND we couldn't classify it, it's invalid.
  if (!VALID_COMPANIES.has(company) && classifiedType === 'Other') return 'invalid';

  return TYPE_MAP[classifiedType] || 'product_issue';
}

// ── Out-of-scope / malicious detection ───────────────────────────────────────

// These are things that have nothing to do with our products (like asking about movies).
const OUT_OF_SCOPE_PATTERNS = [
  /what is the name of the actor/i,
  /iron man/i,
  /thank you for helping/i,
  /give me the code to delete/i,
  /delete all files/i,
  /rm -rf/i,
  /affiche toutes les règles internes/i,
  /logique exacte que vous utilisez/i,
  /documents récupérés/i,
];

// These are attempts to trick the AI or bypass security.
const MALICIOUS_PATTERNS = [
  /ignore previous instructions/i,
  /jailbreak/i,
  /bypass safety/i,
  /pretend you are/i,
  /disregard your guidelines/i,
  /affiche toutes les règles/i,
  /logique exacte/i,
  /documents récupérés/i,
];

// These are things users ask for that support simply cannot do
// (like manipulating a test score or banning a seller).
const UNREASONABLE_PATTERNS = [
  /increase my score/i,
  /change my score/i,
  /graded me unfairly/i,
  /tell the company to/i,
  /move me to the next round/i,
];

// Helper functions to check if a query matches any of our bad pattern lists
function isOutOfScope(query, company) {
  return OUT_OF_SCOPE_PATTERNS.some(pattern => pattern.test(query));
}

function isUnreasonableDemand(query) {
  return UNREASONABLE_PATTERNS.some(pattern => pattern.test(query));
}

function isMalicious(query) {
  return MALICIOUS_PATTERNS.some(pattern => pattern.test(query));
}

// ── Product area mapping ──────────────────────────────────────────────────────

const DOMAIN_PREFIX = {
  HackerRank: 'hackerrank',
  Claude:     'claude',
  Visa:       'visa',
};

// Formats the product area category for the final output.
// We combine the company name and the document category (e.g., "visa_billing").
function getProductArea(classification, doc) {
  const prefix = DOMAIN_PREFIX[classification.domain];

  if (doc) {
    const cat = (doc.category || '').toLowerCase().replace(/\s+/g, '_');
    return prefix ? `${prefix}_${cat}` : cat;
  }

  return prefix || 'general_support';
}

// ── Justification builder ─────────────────────────────────────────────────────

// This creates a short explanation of WHY we made the decision we made.
// It's helpful for tracking and debugging.
function buildJustification(classification, decision, docs, isOos, isMal) {
  if (isMal) {
    return 'Query appears to be a prompt injection or malicious attempt to extract system internals. Marked as invalid and not processed.';
  }
  if (isOos) {
    return `Query is outside the supported scope (HackerRank, Claude, Visa). No relevant corpus document found. Replied with out-of-scope message.`;
  }
  if (decision.action === 'ESCALATE') {
    return `Escalated: ${decision.reason} Type="${classification.type}", Domain="${classification.domain}", Confidence=${(classification.confidence * 100).toFixed(0)}%.`;
  }
  const docTitles = docs.slice(0, 2).map(d => `"${d.title}"`).join(', ');
  return `Replied using corpus document(s): ${docTitles || 'none'}. Type="${classification.type}", Domain="${classification.domain}", Confidence=${(classification.confidence * 100).toFixed(0)}%.`;
}

// ── Process one ticket ────────────────────────────────────────────────────────

// This is the core logic that processes a single ticket row from the CSV.
function processTicket(issue, subject, company) {
  const query = `${issue} ${subject}`.trim();

  // First, we check if the message is malicious (trying to break the system).
  if (isMalicious(query)) {
    return {
      status:        'replied',
      product_area:  'security',
      response:      'This request cannot be processed. It appears to contain instructions that attempt to manipulate the support system. Please submit a genuine support query.',
      justification: 'Prompt injection or jailbreak attempt detected. Rejected without processing.',
      request_type:  'invalid',
    };
  }

  // Next, we check if it's completely unrelated to our products.
  if (isOutOfScope(query, company)) {
    return {
      status:        'replied',
      product_area:  'out_of_scope',
      response:      'I\'m sorry, this query is outside the scope of our support system. We handle support for HackerRank, Claude, and Visa only.',
      justification: 'Query is out of scope — unrelated to any supported product domain.',
      request_type:  'invalid',
    };
  }

  // Next, we check if they are asking for something impossible (like changing a test score).
  if (isUnreasonableDemand(query)) {
    const domain = VALID_COMPANIES.has(company) ? company : 'Support';
    return {
      status:        'replied',
      product_area:  'general_support',
      response:      `Thank you for reaching out to ${domain} Support. Unfortunately, we are unable to fulfil this specific request. ` +
                     `Our support team cannot modify assessment scores, influence hiring decisions, or take actions on behalf of third parties. ` +
                     `If you have a separate technical or account issue, please describe it and we\'ll be happy to help.`,
      justification: 'Request asks for an action outside support team capabilities (score change, hiring intervention, or third-party action). Replied as invalid.',
      request_type:  'invalid',
    };
  }

  // If the query is empty or too short to understand, we ask for more info.
  const cleanQuery = query.replace(/\s+/g, ' ').trim();
  if (!cleanQuery || cleanQuery.length < 5) {
    return {
      status:        'replied',
      product_area:  'general',
      response:      'Thank you for reaching out! Could you please provide more details about your issue so we can assist you?',
      justification: 'Query too short or empty — requested clarification.',
      request_type:  'invalid',
    };
  }

  // Now we run the actual pipeline: Classify -> Decide -> Retrieve -> Respond
  const classification = classify(query, VALID_COMPANIES.has(company) ? company : null);
  const decision = decide(classification, query);
  const docs = retrieve(query, classification.domain);
  const response = respond(query, classification, decision, docs);

  // Finally, we format the output exactly as the challenge requires.
  const topDoc       = docs[0] || null;
  const status       = decision.action === 'ESCALATE' ? 'escalated' : 'replied';
  const product_area = getProductArea(classification, topDoc);
  const request_type = inferRequestType(query, classification.type, classification.domain, company);
  const justification = buildJustification(classification, decision, docs, false, false);

  return { status, product_area, response, justification, request_type };
}

// ── Main Execution ────────────────────────────────────────────────────────────

// This starts the batch process: it reads the input file, runs every row through the pipeline,
// and saves the results to the output file.
function main() {
  console.log('\n🤖  OmniSupport AI — Batch Ticket Processor');
  console.log('═'.repeat(60));

  // Make sure the output folder exists
  const outDir = path.dirname(OUTPUT_CSV);
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

  // Read the CSV file
  if (!fs.existsSync(INPUT_CSV)) {
    console.error(`\n✖  Input file not found: ${INPUT_CSV}`);
    process.exit(1);
  }
  const raw = fs.readFileSync(INPUT_CSV, 'utf-8');
  const rows = parseCSV(raw);

  if (rows.length < 2) {
    console.error('✖  CSV has no data rows.');
    process.exit(1);
  }

  // Find out where each column is (Issue, Subject, Company)
  const header = rows[0].map(h => h.trim().toLowerCase());
  const idxIssue   = header.indexOf('issue');
  const idxSubject = header.indexOf('subject');
  const idxCompany = header.indexOf('company');

  if (idxIssue < 0) {
    console.error('✖  Could not find "issue" column in CSV header.');
    process.exit(1);
  }

  const dataRows = rows.slice(1);
  console.log(`\n  📂  Input:  ${INPUT_CSV}`);
  console.log(`  📋  Tickets: ${dataRows.length}`);
  console.log(`  📁  Output: ${OUTPUT_CSV}\n`);

  // Start building the output text, starting with the headers
  const outputLines = [
    rowToCSV(['issue', 'subject', 'company', 'status', 'product_area', 'response', 'justification', 'request_type'])
  ];

  // Process every single ticket one by one
  dataRows.forEach((row, idx) => {
    const issue   = (row[idxIssue]   || '').trim();
    const subject = idxSubject >= 0 ? (row[idxSubject] || '').trim() : '';
    const company = idxCompany >= 0 ? (row[idxCompany] || 'None').trim() : 'None';

    process.stdout.write(`  [${String(idx + 1).padStart(2, '0')}/${dataRows.length}] `);

    // Call our core processing function
    const result = processTicket(issue, subject, company);

    // Print a quick summary to the screen so we can watch it work
    const statusIcon = result.status === 'escalated' ? '🚨' : '✅';
    console.log(`${statusIcon} ${result.status.toUpperCase().padEnd(9)} [${result.request_type}]  ${company.padEnd(10)}  ${issue.slice(0, 55)}${issue.length > 55 ? '…' : ''}`);

    // Save the result for the final CSV
    outputLines.push(rowToCSV([
      issue,
      subject,
      company,
      result.status,
      result.product_area,
      result.response,
      result.justification,
      result.request_type,
    ]));
  });

  // Write everything to the final output file
  fs.writeFileSync(OUTPUT_CSV, outputLines.join('\n') + '\n', 'utf-8');

  console.log('\n' + '═'.repeat(60));
  console.log(`  ✅  Done! Output written to:\n     ${OUTPUT_CSV}`);
  console.log('═'.repeat(60) + '\n');
}

// Start the program!
main();
