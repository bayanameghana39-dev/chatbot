(function () {
  "use strict";

  const API_BASE = window.location.protocol === "file:"
    ? "http://127.0.0.1:5000"
    : "";

  const state = {
    colleges: [],
    selectedCollegeId: "all",
    collegeInfo: null,
    chatHistory: [],
    isSending: false,
  };

  const els = {
    connectionStatus: document.getElementById("connection-status"),
    collegeSelect: document.getElementById("college-select"),
    globalError: document.getElementById("global-error"),
    chatCollegeContext: document.getElementById("chat-college-context"),
    chatMessages: document.getElementById("chat-messages"),
    chatLoading: document.getElementById("chat-loading"),
    chatError: document.getElementById("chat-error"),
    chatForm: document.getElementById("chat-form"),
    chatInput: document.getElementById("chat-input"),
    sendBtn: document.getElementById("send-btn"),
    clearChatBtn: document.getElementById("clear-chat-btn"),
  };

  function showGlobalError(msg) {
    if (!msg) {
      els.globalError.classList.add("hidden");
      els.globalError.textContent = "";
      return;
    }
    els.globalError.textContent = msg;
    els.globalError.classList.remove("hidden");
  }

  function showChatError(msg) {
    if (!msg) {
      els.chatError.classList.add("hidden");
      els.chatError.textContent = "";
      return;
    }
    els.chatError.textContent = msg;
    els.chatError.classList.remove("hidden");
  }

  async function apiFetch(path, options) {
    const response = await fetch(`${API_BASE}${path}`, options);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || `Request failed with status ${response.status}`);
    }
    return data;
  }

  async function checkBackendHealth() {
    try {
      await apiFetch("/api/health");
      els.connectionStatus.textContent = "Chatbot Ready";
      els.connectionStatus.className = "status-text online";
      return true;
    } catch (err) {
      els.connectionStatus.textContent = "Offline";
      els.connectionStatus.className = "status-text offline";
      showGlobalError("Cannot connect to the Flask backend. Run backend/app.py or run.bat and reload.");
      return false;
    }
  }

  function appendInlineFormattedText(parent, text) {
    const parts = text.split(/(\*\*[^*]+\*\*)/g);
    parts.forEach((part) => {
      if (part.startsWith("**") && part.endsWith("**")) {
        const strong = document.createElement("strong");
        strong.textContent = part.slice(2, -2);
        parent.appendChild(strong);
      } else {
        parent.appendChild(document.createTextNode(part));
      }
    });
  }

  function formatAnswerBody(text) {
    const container = document.createElement("div");
    container.className = "message-body";
    const lines = text.split("\n");
    let currentList = null;

    lines.forEach((rawLine) => {
      const line = rawLine.trim();
      if (!line) {
        currentList = null;
        return;
      }

      if (line.startsWith("### ")) {
        currentList = null;
        const h3 = document.createElement("h3");
        h3.textContent = line.slice(4);
        container.appendChild(h3);
      } else if (line.startsWith("- ") || line.startsWith("* ")) {
        if (!currentList) {
          currentList = document.createElement("ul");
          container.appendChild(currentList);
        }
        const li = document.createElement("li");
        appendInlineFormattedText(li, line.slice(2));
        currentList.appendChild(li);
      } else {
        currentList = null;
        const p = document.createElement("p");
        appendInlineFormattedText(p, line);
        container.appendChild(p);
      }
    });

    return container;
  }

  function renderChatMessages() {
    els.chatMessages.innerHTML = "";
    if (state.chatHistory.length === 0) {
      const welcome = document.createElement("div");
      welcome.className = "message assistant";
      const meta = document.createElement("div");
      meta.className = "message-meta";
      meta.textContent = "CollegeMate Chatbot";
      const body = document.createElement("div");
      body.className = "message-body";
      const p = document.createElement("p");
      p.textContent = "Select a college (or keep All Colleges active) and ask your question below. The chatbot will answer only what you ask.";
      body.appendChild(p);
      welcome.appendChild(meta);
      welcome.appendChild(body);
      els.chatMessages.appendChild(welcome);
      return;
    }

    state.chatHistory.forEach((msg) => {
      const card = document.createElement("div");
      card.className = `message ${msg.role}`;

      const meta = document.createElement("div");
      meta.className = "message-meta";
      meta.textContent = msg.role === "user" ? "You" : "CollegeMate";

      card.appendChild(meta);
      card.appendChild(formatAnswerBody(msg.content));

      els.chatMessages.appendChild(card);
    });

    els.chatMessages.scrollTop = els.chatMessages.scrollHeight;
  }

  async function selectCollege(collegeId) {
    if (!collegeId) return;
    state.selectedCollegeId = collegeId;
    if (els.collegeSelect.value !== collegeId) {
      els.collegeSelect.value = collegeId;
    }
    showGlobalError("");
    showChatError("");
    state.chatHistory = [];

    if (collegeId === "all") {
      state.collegeInfo = null;
      els.chatCollegeContext.textContent = "Ask about any college or compare colleges—answers strictly match what you ask.";
      els.chatInput.placeholder = "Ask your question about any college or all colleges...";
      renderChatMessages();
      return;
    }

    const found = state.colleges.find((c) => c.id === collegeId);
    state.collegeInfo = found ? { college: found } : null;
    els.chatCollegeContext.textContent = found ? `Focused on ${found.short_name}` : "Focused on selected college";
    els.chatInput.placeholder = `Ask your question about ${found ? found.short_name : "this college"}...`;
    renderChatMessages();
  }

  async function sendChatMessage(questionText) {
    const question = questionText.trim();
    if (!question || state.isSending) return;

    showChatError("");
    state.isSending = true;
    els.sendBtn.disabled = true;
    els.chatLoading.classList.remove("hidden");

    const historySnapshot = state.chatHistory.map((m) => ({
      role: m.role,
      content: m.content,
      domain: m.domain,
      college_id: m.collegeId,
    }));

    state.chatHistory.push({ role: "user", content: question });
    els.chatInput.value = "";
    renderChatMessages();

    try {
      const response = await apiFetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          college_id: state.selectedCollegeId || "all",
          question,
          conversation_history: historySnapshot,
        }),
      });

      state.chatHistory.push({
        role: "assistant",
        content: response.answer,
        domain: response.domain,
        collegeId: response.college_id,
        collegeName: response.short_name,
        sources: response.sources,
        suggestedSwitchCollege: response.suggested_switch_college || null,
      });

      renderChatMessages();
    } catch (err) {
      showChatError(`Chatbot error: ${err.message}`);
    } finally {
      state.isSending = false;
      els.sendBtn.disabled = false;
      els.chatLoading.classList.add("hidden");
    }
  }

  async function init() {
    const healthy = await checkBackendHealth();
    if (!healthy) return;

    try {
      const collegesData = await apiFetch("/api/colleges");
      state.colleges = collegesData.colleges || [];

      els.collegeSelect.innerHTML = "";
      const allOpt = document.createElement("option");
      allOpt.value = "all";
      allOpt.textContent = "All Colleges";
      els.collegeSelect.appendChild(allOpt);

      state.colleges.forEach((c) => {
        const opt = document.createElement("option");
        opt.value = c.id;
        opt.textContent = c.name;
        els.collegeSelect.appendChild(opt);
      });

      els.collegeSelect.value = "all";
      await selectCollege("all");
    } catch (err) {
      showGlobalError(`Initialization error: ${err.message}`);
    }
  }

  els.collegeSelect.addEventListener("change", (e) => {
    selectCollege(e.target.value);
  });

  els.chatForm.addEventListener("submit", (e) => {
    e.preventDefault();
    sendChatMessage(els.chatInput.value);
  });

  els.clearChatBtn.addEventListener("click", () => {
    state.chatHistory = [];
    showChatError("");
    renderChatMessages();
  });

  init();
})();
