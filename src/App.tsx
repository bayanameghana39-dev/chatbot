/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  GraduationCap,
  Send,
  Trash2,
} from "lucide-react";

interface CollegeProfile {
  id: string;
  name: string;
  short_name: string;
  location: string;
  type: string;
  accreditation: string;
  established: number;
  official_website: string;
  overview: string;
  admission_mode: string;
  campus_area?: string;
}

interface ChatSource {
  label: string;
  url: string;
  academic_year?: string;
}

interface ChatEntry {
  id: string;
  role: "user" | "assistant";
  content: string;
  domain?: string;
  collegeId?: string;
  collegeName?: string;
  sources?: ChatSource[];
  suggestedSwitchCollege?: {
    id: string;
    name: string;
    short_name: string;
  } | null;
}

function renderInlineBold(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function FormattedAnswer({ text }: { text: string }) {
  const lines = text.split("\n");
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keyBase: number) => {
    if (listItems.length > 0) {
      blocks.push(
        <ul key={`ul-${keyBase}`} className="my-2 list-disc space-y-1 pl-5 text-slate-700">
          {listItems.map((item, idx) => (
            <li key={idx}>{renderInlineBold(item)}</li>
          ))}
        </ul>
      );
      listItems = [];
    }
  };

  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(index);
      return;
    }
    if (line.startsWith("### ")) {
      flushList(index);
      blocks.push(
        <h3 key={`h-${index}`} className="mt-3 mb-1.5 text-sm font-bold text-slate-900">
          {line.slice(4)}
        </h3>
      );
    } else if (line.startsWith("- ") || line.startsWith("* ")) {
      listItems.push(line.slice(2));
    } else {
      flushList(index);
      blocks.push(
        <p key={`p-${index}`} className="my-1.5 leading-relaxed text-slate-700">
          {renderInlineBold(line)}
        </p>
      );
    }
  });
  flushList(lines.length);

  return <div className="text-sm">{blocks}</div>;
}

export default function App() {
  const [colleges, setColleges] = useState<CollegeProfile[]>([]);
  const [selectedCollegeId, setSelectedCollegeId] = useState<string>("all");

  const [backendStatus, setBackendStatus] = useState<"checking" | "online" | "offline">("checking");
  const [healthText, setHealthText] = useState<string>("Checking...");
  const [globalError, setGlobalError] = useState<string>("");

  const [chatHistory, setChatHistory] = useState<ChatEntry[]>([]);
  const [chatInput, setChatInput] = useState<string>("");
  const [chatLoading, setChatLoading] = useState<boolean>(false);
  const [chatError, setChatError] = useState<string>("");

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    async function bootstrap() {
      try {
        const [healthRes, collegesRes] = await Promise.all([
          fetch("/api/health"),
          fetch("/api/colleges"),
        ]);

        if (!healthRes.ok || !collegesRes.ok) {
          throw new Error("Chatbot backend returned an unexpected response.");
        }

        await healthRes.json();
        const collegesData = await collegesRes.json();

        setBackendStatus("online");
        setHealthText("Chatbot Ready");
        setColleges(collegesData.colleges || []);
      } catch (err) {
        setBackendStatus("offline");
        setHealthText("Offline");
        setGlobalError(err instanceof Error ? err.message : "Unable to reach chatbot backend.");
      }
    }

    bootstrap();
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatHistory, chatLoading]);

  const activeCollege = colleges.find((c) => c.id === selectedCollegeId);

  async function handleSendMessage(questionText: string) {
    const trimmed = questionText.trim();
    if (!trimmed || chatLoading) return;

    setChatError("");
    setChatLoading(true);
    setChatInput("");

    const historySnapshot = chatHistory.map((m) => ({
      role: m.role,
      content: m.content,
      domain: m.domain,
      college_id: m.collegeId,
    }));

    const userEntry: ChatEntry = {
      id: `u-${Date.now()}`,
      role: "user",
      content: trimmed,
    };
    setChatHistory((prev) => [...prev, userEntry]);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          college_id: selectedCollegeId || "all",
          question: trimmed,
          conversation_history: historySnapshot,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Chatbot failed to generate a response.");
      }

      const assistantEntry: ChatEntry = {
        id: `a-${Date.now()}`,
        role: "assistant",
        content: data.answer,
        domain: data.domain,
        collegeId: data.college_id,
        collegeName: data.short_name,
        sources: data.sources,
        suggestedSwitchCollege: data.suggested_switch_college || null,
      };
      setChatHistory((prev) => [...prev, assistantEntry]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : "Failed to contact chatbot endpoint.");
    } finally {
      setChatLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      {/* Three-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-5 py-3.5">
          <div className="flex shrink-0 items-center gap-2.5">
            <GraduationCap className="h-5 w-5 text-blue-700" aria-hidden="true" />
            <span className="font-display whitespace-nowrap text-lg font-bold tracking-tight text-slate-900">
              CollegeMate Chatbot
            </span>
          </div>

          <div className="flex min-w-0 items-center gap-3">
            <span className="hidden items-center gap-1.5 font-mono text-xs sm:inline-flex">
              {backendStatus === "online" ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              ) : (
                <AlertCircle className="h-3.5 w-3.5 text-red-700" aria-hidden="true" />
              )}
              <span className={backendStatus === "online" ? "text-emerald-800" : "text-red-700"}>
                {healthText}
              </span>
            </span>

            <a
              href="/api/download-zip"
              download="CollegeMate.zip"
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-700 hover:text-blue-700"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download ZIP</span>
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 py-5 sm:px-6">
        {globalError && (
          <div
            role="alert"
            className="mb-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{globalError}</span>
          </div>
        )}

        {/* Dedicated Chatbot Workspace */}
        <section
          id="chatbot"
          className="flex flex-1 flex-col rounded-xl border border-slate-200 bg-white shadow-xs"
          style={{ minHeight: "calc(100vh - 115px)" }}
          aria-labelledby="chat-heading"
        >
          {/* Chat Header with College Scope Selector */}
          <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h1 id="chat-heading" className="font-display text-base font-bold text-slate-900">
                CollegeMate AI Chatbot
              </h1>
              <p className="mt-0.5 text-xs text-slate-500">
                {selectedCollegeId === "all"
                  ? "Ask about any college or compare colleges—answers strictly match what you ask."
                  : `Focused on ${activeCollege ? activeCollege.short_name : "selected college"}`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <label htmlFor="college-select" className="sr-only">
                Select College Scope
              </label>
              <select
                id="college-select"
                value={selectedCollegeId}
                onChange={(e) => {
                  setSelectedCollegeId(e.target.value);
                  setChatHistory([]);
                  setChatError("");
                }}
                className="max-w-xs rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 transition-colors focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              >
                <option value="all">All Colleges</option>
                {colleges.map((college) => (
                  <option key={college.id} value={college.id}>
                    {college.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => {
                  setChatHistory([]);
                  setChatError("");
                }}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear</span>
              </button>
            </div>
          </div>

          {/* Chat Conversation Area */}
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5" aria-live="polite">
            {chatHistory.length === 0 ? (
              <div className="mx-auto my-8 max-w-xl rounded-xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-700">
                <p className="font-semibold text-slate-900">
                  Ask your question in the chatbot below
                </p>
                <p className="mt-1.5 leading-relaxed text-slate-600">
                  Choose a college from the dropdown (or keep{" "}
                  <span className="font-medium text-slate-800">All Colleges</span> selected) and ask exactly what you want to know—the chatbot will answer only what you asked.
                </p>
              </div>
            ) : (
              chatHistory.map((entry) => (
                <div
                  key={entry.id}
                  className={`flex flex-col ${
                    entry.role === "user" ? "items-end" : "items-start"
                  }`}
                >
                  <div
                    className={`max-w-[88%] rounded-xl px-4 py-3 ${
                      entry.role === "user"
                        ? "bg-blue-700 text-white"
                        : "border border-slate-200 bg-slate-50 text-slate-900"
                    }`}
                  >
                    <div
                      className={`mb-1 flex items-center gap-2 text-[11px] font-semibold ${
                        entry.role === "user" ? "text-blue-100" : "text-slate-500"
                      }`}
                    >
                      <span>{entry.role === "user" ? "You" : "CollegeMate"}</span>
                    </div>

                    {entry.role === "user" ? (
                      <p className="text-sm leading-relaxed text-white">{entry.content}</p>
                    ) : (
                      <FormattedAnswer text={entry.content} />
                    )}
                  </div>
                </div>
              ))
            )}

            {chatLoading && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-medium text-slate-600">
                Finding the exact answer...
              </div>
            )}

            <div ref={chatEndRef} />
          </div>

          {chatError && (
            <div
              role="alert"
              className="mx-5 mb-2 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{chatError}</span>
            </div>
          )}

          {/* Chat Input Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage(chatInput);
            }}
            className="flex items-center gap-2 rounded-b-xl border-t border-slate-200 bg-white px-5 py-3.5"
          >
            <label htmlFor="chat-input" className="sr-only">
              Ask a question
            </label>
            <input
              id="chat-input"
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder={
                selectedCollegeId === "all"
                  ? "Ask your question about any college or all colleges..."
                  : `Ask your question about ${activeCollege?.short_name || "this college"}...`
              }
              disabled={chatLoading}
              className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20 disabled:bg-slate-100"
            />
            <button
              type="submit"
              disabled={chatLoading || !chatInput.trim()}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span>Send</span>
            </button>
          </form>
        </section>
      </main>
    </div>
  );
}
