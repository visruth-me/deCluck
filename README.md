# DeCluck

An AI-powered email organization assistant that helps users find important emails, understand conversations, and decide which emails can be archived.

## Features

- **Email Search:** Search and filter emails by sender, subject, category, and content.
- **Email Analysis:** Extract summaries, categories, dates, and action items from emails.
- **AI Agent:** Understands user requests and uses tools to search emails, inspect conversations, and make recommendations.
- **Related Conversations:** Find emails related to a particular person or topic.
- **Safe Actions:** Review and approve or reject suggested email actions before they are applied.
- **Activity History:** View previous agent runs, tool calls, and decisions.
- **Inbox Overview:** See how many emails are in the inbox, archived, or not yet analyzed, with a count per category.

## Tech Stack

- **Frontend:** React, TypeScript
- **Backend:** Node.js, Express, TypeScript
- **Database:** MongoDB (local or MongoDB Atlas), with an in-memory option for running without a database
- **AI:** Any model with tool calling that supports the OpenAI chat-completions format (tested with Gemini)

## How It Works

DeCluck uses an LLM-based agent to understand user requests and decide which tools to use.

The agent can search emails, retrieve additional context, and recommend actions. These tools are executed by the backend, which also handles validation and safety checks. The agent runs in a loop with limits on the number of model calls and tool calls.

Email actions are not performed automatically. Recommendations are saved for the user to review and approve before they are applied. Archiving only changes an email's status; nothing is deleted.

The application also includes a mock mode that allows the project to run without an external AI API.

## Running Locally

### 1. Clone the repository

```bash
git clone https://github.com/visruth-me/deCluck.git
cd deCluck
```

### 2. Start the backend

```bash
cd server
npm install
```

Create a `.env` file in the `server` directory using `.env.example` as a reference.

For mock mode, set:

```env
LLM_MODE=mock
```

For a live model, configure the appropriate provider. For example, with Gemini:

```env
LLM_MODE=live
LLM_API_KEY=your_api_key
LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai/
LLM_MODEL=your_model_name
```

Optional settings:

```env
ANALYZE_WITH_MOCK=true      # use the mock for bulk email analysis to save API quota
AGENT_MAX_STEPS=8           # maximum model calls per agent run
AGENT_MAX_TOOL_CALLS=30     # maximum tool calls per agent run
```

To use MongoDB, set the connection string (local MongoDB or MongoDB Atlas):

```env
MONGODB_URI=your_mongodb_connection_string
```

Start the backend:

```bash
npm run dev
```

To run without a database (data resets when the server restarts):

```bash
npm run dev:memory
```

### 3. Start the frontend

Open another terminal:

```bash
cd client
npm install
npm run dev
```

Open the local URL displayed by Vite.

## Checking the Build

From the `server` directory:

```bash
npm run build
```

## Current Limitations

- Uses sample email data instead of connecting to a real Gmail inbox.
- Email archiving is simulated within the application.
- Mock mode uses predefined logic rather than an actual LLM.
- Live model behaviour depends on the configured provider and model.
- Free API tiers may rate-limit live runs.

## Future Improvements

- Gmail integration and email synchronisation.
- User authentication.
- Support for undoing archived actions.
- Improved email search and agent responses.

---

**Note:** This project is a work in progress.
