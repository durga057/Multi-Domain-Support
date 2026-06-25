#!/usr/bin/env node
// This is the main file for the interactive command-line agent.
// It glues all the pieces together: classifier -> decision -> retriever -> responder.

const readline = require('readline');
const { classify } = require('./classifier');
const { decide }   = require('./decision');
const { retrieve } = require('./retriever');
const { respond }  = require('./responder');

// This prints a nice-looking header when the tool starts up
function printHeader() {
  console.log('\n' + '═'.repeat(62));
  console.log('  🤖  OmniSupport AI — Terminal Agent');
  console.log('  Domains: HackerRank  │  Claude  │  Visa');
  console.log('  Mode:    Rule-based keyword matching (no API required)');
  console.log('═'.repeat(62));
  console.log('  Type your support query and press Enter.');
  console.log('  Commands: "exit" to quit  |  "help" for examples\n');
}

// This runs the user's query through the entire pipeline step by step.
function processQuery(query) {
  const start = Date.now();

  // Step 1: Figure out the domain and issue type using keywords
  process.stdout.write('  [Step 1] Classifying query  (rule-based)...\n');
  const classification = classify(query);

  // Step 2: Decide whether it's safe to reply or if we must escalate to a human
  process.stdout.write('  [Step 2] Applying decision rules...\n');
  const decision = decide(classification, query);

  // Step 3: Search the local JSON files for relevant documents
  process.stdout.write('  [Step 3] Retrieving corpus documents...\n');
  const docs = retrieve(query, classification.domain);

  // Step 4: Build the final text response
  process.stdout.write('  [Step 4] Generating response...\n');
  const response = respond(query, classification, decision, docs);

  const duration = Date.now() - start;

  // Print out the results so the user can see what the agent decided
  console.log('\n  ┌── Analysis ─────────────────────────────────────────────────');
  console.log(`  │ Domain:     ${classification.domain}`);
  console.log(`  │ Type:       ${classification.type}`);
  console.log(`  │ Confidence: ${(classification.confidence * 100).toFixed(0)}%`);
  console.log(`  │ Action:     ${decision.action === 'ESCALATE' ? '🚨 ESCALATE' : '✅ REPLY'}`);
  console.log(`  │ Reasoning:  ${classification.reasoning}`);
  console.log(`  │ Processing: ${duration}ms`);
  console.log('  └─────────────────────────────────────────────────────────────\n');

  console.log('  [Response]\n');
  
  // A simple way to format the response string to fit nicely in the terminal (indentation)
  const formattedResponse = response
    .split('\n')
    .map(line => `  ${line}`)
    .join('\n');
    
  console.log(formattedResponse);
  console.log('\n' + '─'.repeat(62) + '\n');
}

// Set up the terminal to listen for user input
const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  prompt: '  You › ',
});

printHeader();
rl.prompt();

// This loop runs every time the user types a message and hits Enter.
rl.on('line', (line) => {
  const query = line.trim();

  // If the user didn't type anything, just ask again
  if (!query) {
    rl.prompt();
    return;
  }

  // Handle special commands
  if (query.toLowerCase() === 'exit' || query.toLowerCase() === 'quit') {
    console.log('\n  Shutting down. Goodbye!\n');
    process.exit(0);
  }

  if (query.toLowerCase() === 'help') {
    console.log('\n  Examples of things you can ask:');
    console.log('  - "My visa card was stolen in Paris, what do I do?"');
    console.log('  - "How do I add more time for a candidate on HackerRank?"');
    console.log('  - "I lost access to my Claude team workspace."\n');
    rl.prompt();
    return;
  }

  // Run the core pipeline!
  console.log('\n' + '─'.repeat(62));
  processQuery(query);
  
  // Ask for the next input
  rl.prompt();
}).on('close', () => {
  console.log('\n  Shutting down. Goodbye!\n');
  process.exit(0);
});
