# OmniSupport AI — Multi-Domain Support Triage Agent

This project is a simple support triage system that I built using Node.js.
It helps to handle support queries for three platforms:

* HackerRank
* Claude
* Visa

The main idea of this project is to take a user query, understand it, decide what to do, and give a proper response or escalate it if needed.

---

## 🚀 Features

* The project runs completely locally (no API or internet needed)
* Uses simple rule-based logic to understand user queries
* Searches answers from local JSON files (knowledge base)
* Detects sensitive issues like fraud or account problems and escalates them
* Works in two modes:

  * Interactive (manual input)
  * Batch processing (CSV file)

---

## 🛠️ Setup Instructions

### Prerequisites

* Node.js should be installed (version 14 or above)

### Installation

1. Open terminal and go to project folder:

```bash
cd Multi-Domain-Support
```

2. Install dependencies (optional):

```bash
npm install
```

Note: This project mainly uses built-in Node.js modules, so installation is not strictly required.

---

## 💻 Usage

### 1. Interactive Mode

Run the agent:

```bash
npm start
```

or

```bash
node agent.js
```

Now you can type your query in the terminal and see how the system works step-by-step.

---

### 2. Batch Mode (CSV)

To process multiple support tickets:

```bash
npm run batch
```

or

```bash
node run_tickets.js
```

This will:

* Read input from `support_tickets.csv`
* Process all queries
* Generate output in `output.csv`

---

## 🧠 My Approach

I divided the system into 4 main steps so that it behaves like a real AI system but without using any external APIs.

---

### 1. Classification (classifier.js)

In this step, I check the user query using keywords.

* First, I identify which platform the query belongs to (HackerRank, Claude, or Visa)
* Then I find the type of issue:

  * FAQ
  * Billing
  * Fraud
  * Account Access
  * Technical Issue

I also calculate a simple confidence score based on how many keywords matched.

---

### 2. Decision Engine (decision.js)

Here, I decide whether to:

* ✅ Reply automatically
* 🚨 Escalate to human support

I escalate when:

* It is a fraud-related issue
* It involves account access
* It contains sensitive words like "stolen", "unauthorized", etc.

This is important because some issues should not be handled automatically.

---

### 3. Retriever (retriever.js)

This part works like a small search engine.

* I clean the query (remove symbols, convert to lowercase)
* Remove common words (like "is", "the", etc.)
* Compare with documents in JSON files

Scoring:

* Title match → highest priority
* Tags → medium
* Content → lower

Then I return the most relevant documents.

---

### 4. Responder (responder.js)

This is the final step where the output is generated.

* Uses only retrieved data (no guessing)
* Formats the response clearly
* Adds support contact details if needed
* If the issue is sensitive → shows escalation message

---

## 🔒 Safety Handling

* The system does not answer risky queries directly
* It escalates fraud and account issues
* It avoids giving wrong or fake information
* It blocks unrelated or harmful requests

---

## 🎯 Conclusion

This project shows how a support system can be built without using AI APIs.
Instead of using LLMs, I used:

* Rule-based logic
* Keyword matching
* Local data retrieval

This makes the system:

* Fast
* Reliable
* Safe
* Cost-free

---
# Multi-Domain-Support