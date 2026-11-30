(function () {
  if (window.location.protocol === "file:") {
    return;
  }

  const STARTER_PROMPTS = [
    "Tell me about Furkan's education",
    "Summarize his internship experience",
    "What are his technical skills?",
    "What are his career interests?"
  ];

  const WELCOME_TEXT =
    "Hi! I'm Furkan's AI CV assistant. Ask me anything about his education at Boğaziçi University, his finance and accounting internships, technical skills, projects, or career interests.";

  let conversationHistory = [];
  let isSending = false;

  function escapeHtml(text) {
    return text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatSafeMarkdown(text) {
    const escaped = escapeHtml(text.trim());
    const lines = escaped.split(/\r?\n/);
    const htmlParts = [];
    let inList = false;

    for (const rawLine of lines) {
      const line = rawLine.trim();
      const bulletMatch = line.match(/^[-*•]\s+(.*)$/);

      if (bulletMatch) {
        if (!inList) {
          htmlParts.push("<ul>");
          inList = true;
        }
        const item = bulletMatch[1].replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
        htmlParts.push(`<li>${item}</li>`);
      } else {
        if (inList) {
          htmlParts.push("</ul>");
          inList = false;
        }
        if (line.length > 0) {
          const formatted = line.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
          htmlParts.push(`<p>${formatted}</p>`);
        }
      }
    }

    if (inList) {
      htmlParts.push("</ul>");
    }

    return htmlParts.join("") || `<p>${escaped}</p>`;
  }

  function mountWidget() {
    const root = document.createElement("div");
    root.className = "cv-chat-root";
    root.innerHTML = `
      <section class="cv-chat-panel" id="cv-chat-panel" aria-label="AI CV Assistant" aria-hidden="true">
        <header class="cv-chat-header">
          <div class="cv-chat-title-group">
            <h2 class="cv-chat-title">Ask AI About Furkan</h2>
            <p class="cv-chat-subtitle">Education, experience, skills &amp; projects</p>
          </div>
          <div class="cv-chat-header-actions">
            <button type="button" class="cv-chat-icon-btn" id="cv-chat-reset" title="Clear chat" aria-label="Clear chat">&#8635;</button>
            <button type="button" class="cv-chat-icon-btn" id="cv-chat-close" title="Close chat" aria-label="Close chat">&times;</button>
          </div>
        </header>

        <div class="cv-chat-messages" id="cv-chat-messages" role="log" aria-live="polite"></div>

        <div class="cv-chat-suggestions" id="cv-chat-suggestions" aria-label="Suggested questions"></div>

        <form class="cv-chat-form" id="cv-chat-form">
          <input
            type="text"
            class="cv-chat-input"
            id="cv-chat-input"
            placeholder="Ask about Furkan's background..."
            maxlength="500"
            autocomplete="off"
            aria-label="Ask a question about Furkan"
            required
          >
          <button type="submit" class="cv-chat-send" id="cv-chat-send">Send</button>
        </form>
      </section>

      <button type="button" class="cv-chat-launcher" id="cv-chat-launcher" aria-expanded="false" aria-controls="cv-chat-panel">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
        </svg>
        <span>Ask AI Assistant</span>
      </button>
    `;

    document.body.appendChild(root);

    const panel = root.querySelector("#cv-chat-panel");
    const launcher = root.querySelector("#cv-chat-launcher");
    const closeBtn = root.querySelector("#cv-chat-close");
    const resetBtn = root.querySelector("#cv-chat-reset");
    const messagesEl = root.querySelector("#cv-chat-messages");
    const suggestionsEl = root.querySelector("#cv-chat-suggestions");
    const form = root.querySelector("#cv-chat-form");
    const input = root.querySelector("#cv-chat-input");
    const sendBtn = root.querySelector("#cv-chat-send");

    function appendMessage(role, text) {
      const bubble = document.createElement("div");
      bubble.className = `cv-chat-msg ${role}`;
      if (role === "user") {
        bubble.textContent = text;
      } else {
        bubble.innerHTML = formatSafeMarkdown(text);
      }
      messagesEl.appendChild(bubble);
      messagesEl.scrollTop = messagesEl.scrollHeight;
      return bubble;
    }

    function appendLoadingIndicator() {
      const bubble = document.createElement("div");
      bubble.className = "cv-chat-msg bot";
      bubble.innerHTML = `
        <div class="cv-chat-typing">
          <span class="cv-chat-dots" aria-hidden="true"><span></span><span></span><span></span></span>
          <span class="cv-chat-status-text">Thinking...</span>
        </div>
      `;
      messagesEl.appendChild(bubble);
      messagesEl.scrollTop = messagesEl.scrollHeight;
      return bubble;
    }

    function renderSuggestions() {
      suggestionsEl.innerHTML = "";
      STARTER_PROMPTS.forEach((promptText) => {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "cv-chat-chip";
        chip.textContent = promptText;
        chip.addEventListener("click", () => {
          sendMessage(promptText);
        });
        suggestionsEl.appendChild(chip);
      });
      suggestionsEl.style.display = "flex";
    }

    function resetConversation() {
      conversationHistory = [];
      messagesEl.innerHTML = "";
      appendMessage("bot", WELCOME_TEXT);
      renderSuggestions();
    }

    function setPanelOpen(open) {
      panel.classList.toggle("open", open);
      panel.setAttribute("aria-hidden", String(!open));
      launcher.setAttribute("aria-expanded", String(open));
      if (open) {
        input.focus();
      }
    }

    async function sendMessage(rawText) {
      const text = rawText.trim();
      if (!text || isSending) return;

      isSending = true;
      sendBtn.disabled = true;
      input.value = "";
      suggestionsEl.style.display = "none";

      appendMessage("user", text);
      const loadingBubble = appendLoadingIndicator();
      const statusTextEl = loadingBubble.querySelector(".cv-chat-status-text");

      const slowNoticeTimer = window.setTimeout(() => {
        if (statusTextEl) {
          statusTextEl.textContent = "Waking up server, please wait a moment...";
        }
      }, 4500);

      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 55000);

      try {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: text,
            history: conversationHistory.slice(-8)
          }),
          signal: controller.signal
        });

        const payload = await response.json().catch(() => ({}));
        loadingBubble.remove();

        if (!response.ok || !payload.reply) {
          const errText =
            payload.error ||
            "Sorry, the assistant could not respond right now. Please try again in a moment.";
          appendMessage("error", errText);
          return;
        }

        appendMessage("bot", payload.reply);
        conversationHistory.push({ role: "user", text });
        conversationHistory.push({ role: "model", text: payload.reply });
        if (conversationHistory.length > 10) {
          conversationHistory = conversationHistory.slice(-10);
        }
      } catch (err) {
        loadingBubble.remove();
        const isAbort = err && err.name === "AbortError";
        appendMessage(
          "error",
          isAbort
            ? "The request timed out while the server was waking up. Please try sending your question again."
            : "Unable to reach the AI assistant right now. Please check your connection and try again."
        );
      } finally {
        window.clearTimeout(slowNoticeTimer);
        window.clearTimeout(timeoutId);
        isSending = false;
        sendBtn.disabled = false;
        input.focus();
      }
    }

    launcher.addEventListener("click", () => {
      const isOpen = panel.classList.contains("open");
      setPanelOpen(!isOpen);
    });

    closeBtn.addEventListener("click", () => setPanelOpen(false));
    resetBtn.addEventListener("click", resetConversation);

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && panel.classList.contains("open")) {
        setPanelOpen(false);
      }
    });

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      sendMessage(input.value);
    });

    resetConversation();
  }

  async function init() {
    try {
      const response = await fetch("/api/health", { cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json();
      if (data && data.chatEnabled) {
        mountWidget();
      }
    } catch (_err) {
      // Running as a standalone static website without backend; keep widget hidden.
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
