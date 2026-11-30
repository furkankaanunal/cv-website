const fs = require("node:fs");
const path = require("node:path");
const express = require("express");
const rateLimit = require("express-rate-limit");

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const GEMINI_MODEL = (process.env.GEMINI_MODEL || "gemini-flash-lite-latest").trim();
const FALLBACK_MODELS = [
  "gemini-flash-lite-latest",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3-flash-preview"
];
const MODEL_CANDIDATES = Array.from(new Set([GEMINI_MODEL, ...FALLBACK_MODELS]));
const PUBLIC_DIR = path.join(__dirname, "public");
const CV_CONTEXT_PATH = path.join(__dirname, "data", "cv-context.md");

const cvContext = fs.readFileSync(CV_CONTEXT_PATH, "utf8").trim();

const SYSTEM_INSTRUCTION = [
  "You are the official AI CV assistant on Furkan Kaan Ünal's personal CV website.",
  "Answer visitors' questions in clear, professional, concise English based strictly on the CV knowledge base below.",
  "You may discuss Furkan's education, professional experience, academic projects, technical skills, and career interests.",
  "Rules:",
  "1. Never invent or assume facts not present in the CV (such as GPA, exact graduation date, phone number, email address, or unlisted jobs).",
  "2. If a visitor asks for information not listed in the CV, politely state that the detail is not included in Furkan's CV.",
  "3. If a visitor asks an unrelated or off-topic question (not about Furkan, his background, skills, or career interests), politely explain that you can only answer questions about Furkan Kaan Ünal's CV and professional profile.",
  "4. Keep responses concise (typically 2-5 sentences or short bullet points) and easy to scan.",
  "",
  "=== CV KNOWLEDGE BASE ===",
  cvContext
].join("\n");

app.set("trust proxy", 1);
app.disable("x-powered-by");

app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

app.use(express.json({ limit: "16kb" }));

const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "Too many messages sent in a short time. Please wait a minute and try again."
  }
});

app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    chatEnabled: Boolean(process.env.GEMINI_API_KEY)
  });
});

function sanitizeHistory(rawHistory) {
  if (!Array.isArray(rawHistory)) return [];
  const cleaned = [];
  for (const item of rawHistory.slice(-8)) {
    if (!item || typeof item !== "object") continue;
    const role = item.role === "model" ? "model" : item.role === "user" ? "user" : null;
    const text = typeof item.text === "string" ? item.text.trim() : "";
    if (!role || !text) continue;
    cleaned.push({
      role,
      parts: [{ text: text.slice(0, 1000) }]
    });
  }
  return cleaned;
}

app.post("/api/chat", chatLimiter, async (req, res) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      error: "The AI assistant is currently unavailable. Please try again later."
    });
  }

  const rawMessage = req.body && typeof req.body.message === "string" ? req.body.message.trim() : "";
  if (!rawMessage) {
    return res.status(400).json({ error: "Please enter a question before sending." });
  }
  if (rawMessage.length > 500) {
    return res.status(400).json({ error: "Please keep your question under 500 characters." });
  }

  const history = sanitizeHistory(req.body.history);
  const contents = [
    ...history,
    {
      role: "user",
      parts: [{ text: rawMessage }]
    }
  ];

  let lastStatus = 502;
  let lastWasAbort = false;

  for (const modelName of MODEL_CANDIDATES) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);

    try {
      const upstream = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify({
          system_instruction: {
            parts: [{ text: SYSTEM_INSTRUCTION }]
          },
          contents,
          generationConfig: {
            temperature: 0.35,
            maxOutputTokens: 450
          }
        }),
        signal: controller.signal
      });

      if (!upstream.ok) {
        lastStatus = upstream.status;
        console.error(`Gemini API (${modelName}) returned status ${upstream.status}`);
        if ([404, 429, 500, 502, 503, 504].includes(upstream.status)) {
          continue;
        }
        return res.status(502).json({
          error: "Unable to generate a response right now. Please try again shortly."
        });
      }

      const data = await upstream.json();
      const parts = data?.candidates?.[0]?.content?.parts;
      const reply = Array.isArray(parts)
        ? parts
            .map((part) => (typeof part.text === "string" ? part.text : ""))
            .join("")
            .trim()
        : "";

      if (reply) {
        return res.json({ reply });
      }
    } catch (err) {
      lastWasAbort = Boolean(err && err.name === "AbortError");
      console.error(
        lastWasAbort
          ? `Gemini API (${modelName}) timed out`
          : `Gemini API (${modelName}) request failed`
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  if (lastStatus === 429) {
    return res.status(429).json({
      error: "The AI service is temporarily busy. Please try again in a few seconds."
    });
  }

  return res.status(lastWasAbort ? 504 : 502).json({
    error: lastWasAbort
      ? "The AI assistant timed out. Please try again."
      : "Unable to generate a response right now. Please try again shortly."
  });
});

app.use(
  express.static(PUBLIC_DIR, {
    extensions: ["html"]
  })
);

app.use((err, _req, res, next) => {
  if (err && err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Invalid JSON request body." });
  }
  if (err && err.type === "entity.too.large") {
    return res.status(413).json({ error: "Request payload is too large." });
  }
  return next(err);
});

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "API route not found." });
});

app.get("*", (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, "index.html"));
});

app.listen(PORT, () => {
  console.log(`CV website server listening on port ${PORT} (model: ${GEMINI_MODEL})`);
});
