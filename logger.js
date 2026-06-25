/**
 * logger.js
 * Writes structured JSON log entries to agent.log for each processed query.
 * Failures are silently swallowed — logging should never break the agent.
 */

const fs = require('fs');
const path = require('path');

const LOG_FILE = path.join(__dirname, 'agent.log');

/**
 * Write a log entry.
 * @param {object} entry
 * @param {string} entry.query
 * @param {object} entry.classification
 * @param {object} entry.decision
 * @param {number} entry.docsFound
 * @param {string} entry.response
 * @param {number} [entry.durationMs]
 */
function log(entry) {
  const logEntry = {
    timestamp: new Date().toISOString(),
    query: entry.query,
    classification: entry.classification,
    decision: entry.decision,
    docsFound: entry.docsFound,
    // Truncate response to avoid huge log files
    responseSummary:
      typeof entry.response === 'string'
        ? entry.response.substring(0, 300).replace(/\n/g, ' ') + (entry.response.length > 300 ? '…' : '')
        : '',
    durationMs: entry.durationMs || null,
  };

  try {
    fs.appendFileSync(LOG_FILE, JSON.stringify(logEntry) + '\n', 'utf-8');
  } catch (_) {
    // Silently fail — logging must never crash the agent
  }
}

module.exports = { log };
