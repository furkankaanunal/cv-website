# Furkan Kaan Ünal — Personal CV Website

A responsive personal CV website in English for **Furkan Kaan Ünal** (Management Information Systems, Boğaziçi University), paired with a lightweight Express backend that securely proxies an AI CV assistant powered by Google Gemini.

## Architecture

- **`public/`** — Standalone static CV website (pure HTML, CSS, and Vanilla JS).
  - `index.html`, `styles.css`, `main.js`: Core CV website.
  - `chat-widget.js`, `chat-widget.css`: Optional, self-contained floating chatbot module.
- **`server.js`** — Lightweight Node.js/Express server that serves `public/`, exposes `GET /api/health`, and securely proxies `POST /api/chat` to the Gemini API using the `GEMINI_API_KEY` environment variable.
- **`data/cv-context.md`** — Grounded CV knowledge base used as the assistant's system prompt.

## Run Locally (Full Stack with AI Chatbot)

1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the server with your `GEMINI_API_KEY` set in the environment:
   ```bash
   GEMINI_API_KEY="your_key" npm start
   ```
3. Open `http://localhost:3000`.

## Standalone Static Deployment (e.g., AWS EC2 without Chatbot)

The frontend in `public/` has zero build steps and works directly with Nginx or Apache:

1. Copy `public/index.html`, `public/styles.css`, and `public/main.js` to your web server root (for example, `/var/www/html/` on EC2).
2. Remove the two optional chatbot asset tags (`chat-widget.css` and `chat-widget.js`) from `<head>` in `index.html`.
3. Serve the static files normally—no Node.js runtime or API keys are required.
