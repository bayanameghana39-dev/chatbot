"""
Flask Backend API for CollegeMate Assistant.
Exposes:
- GET  /api/health
- GET  /api/colleges
- GET  /api/college-info/<college_id>
- GET  /api/domains
- POST /api/chat
Also serves the frontend HTML/CSS/JS application when accessed at /.
"""

import os
from pathlib import Path

from dotenv import load_dotenv
from flask import Flask, jsonify, request, send_from_directory
from flask_cors import CORS

from chatbot import CollegeMateChatbot
from database import log_chat_message, seed_database
from knowledge_base import KnowledgeBase

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = BASE_DIR / "frontend"


def create_app() -> Flask:
    app = Flask(__name__, static_folder=str(FRONTEND_DIR), static_url_path="")
    CORS(app, resources={r"/api/*": {"origins": "*"}})

    seed_stats = seed_database(force=False)
    kb = KnowledgeBase(auto_seed=False)
    bot = CollegeMateChatbot(kb=kb)

    @app.get("/")
    def index():
        return send_from_directory(str(FRONTEND_DIR), "index.html")

    @app.get("/api/health")
    def health():
        colleges = kb.get_colleges()
        return jsonify(
            {
                "status": "ok",
                "service": "CollegeMate Assistant Flask Backend",
                "colleges_loaded": len(colleges),
                "domains_per_college": len(kb.get_domains()),
                "database": seed_stats,
            }
        )

    @app.get("/api/colleges")
    def get_colleges():
        colleges = kb.get_colleges()
        return jsonify({"colleges": colleges, "count": len(colleges)})

    @app.get("/api/domains")
    def get_domains():
        domains = kb.get_domains()
        return jsonify({"domains": domains, "count": len(domains)})

    @app.get("/api/college-info/<college_id>")
    def get_college_info(college_id: str):
        info = kb.get_college_full_info(college_id)
        if not info:
            return jsonify({"error": f"College '{college_id}' not found."}), 404
        return jsonify(info)

    @app.get("/api/all-college-info")
    def get_all_college_info():
        colleges = kb.get_colleges()
        items = [kb.get_college_full_info(c["id"]) for c in colleges]
        return jsonify({"colleges": items, "count": len(items)})

    @app.post("/api/chat")
    def chat():
        payload = request.get_json(silent=True) or {}
        college_id = (payload.get("college_id") or "all").strip()
        question = (payload.get("question") or "").strip()
        history = payload.get("conversation_history") or []
        session_id = (payload.get("session_id") or "default").strip()

        if not question:
            return jsonify({"error": "question is required."}), 400
        if not isinstance(history, list):
            return jsonify({"error": "conversation_history must be a list."}), 400

        try:
            result = bot.answer_question(
                college_id=college_id,
                question=question,
                conversation_history=history,
            )
            log_chat_message(session_id, result["college_id"], "user", question, result["domain"])
            log_chat_message(session_id, result["college_id"], "assistant", result["answer"], result["domain"])
            return jsonify(result)
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 404
        except Exception as exc:
            return jsonify({"error": f"Unable to process chat request: {exc}"}), 500

    return app


app = create_app()

if __name__ == "__main__":
    port = int(os.getenv("PORT", "5000"))
    app.run(host="0.0.0.0", port=port, debug=os.getenv("FLASK_DEBUG", "false").lower() == "true")
