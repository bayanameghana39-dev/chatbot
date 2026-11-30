"""
Automated verification tests for CollegeMate Assistant.
Tests:
1. All 10 colleges load from SQLite / KnowledgeBase.
2. Every college has all 5 domains (50 college-domain sections total).
3. All 50 college-domain sections contain rich college-specific data.
4. Admissions, Courses, Fees, Internships, and Placements questions return detailed explanations.
5. Synonym & follow-up conversation history resolution works cleanly.
6. Changing college strictly isolates information (no cross-college mixing).
7. Chatbot answers explain information directly rather than returning only website links.
8. Flask API endpoints (/api/health, /api/colleges, /api/domains, /api/college-info/<id>, /api/chat) work end-to-end when Flask is installed.
"""

import sys
import unittest
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from chatbot import CollegeMateChatbot  # noqa: E402
from database import seed_database  # noqa: E402
from knowledge_base import KnowledgeBase  # noqa: E402

try:
    from app import create_app  # noqa: E402

    HAS_FLASK = True
except ImportError:
    HAS_FLASK = False


class TestKnowledgeBaseAndChatbot(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        seed_database(force=True)
        cls.kb = KnowledgeBase(auto_seed=False)
        cls.bot = CollegeMateChatbot(kb=cls.kb)

    def test_10_colleges_and_50_domain_sections(self) -> None:
        colleges = self.kb.get_colleges()
        self.assertEqual(len(colleges), 10)
        domains = [d["id"] for d in self.kb.get_domains()]
        self.assertEqual(domains, ["admissions", "courses", "fees", "internships", "placements"])

        total_sections = 0
        for college in colleges:
            info = self.kb.get_college_full_info(college["id"])
            self.assertIsNotNone(info)
            for domain_id in domains:
                self.assertIn(domain_id, info["domains"])
                section = info["domains"][domain_id]
                self.assertTrue(len(section.get("summary", "")) > 40)
                total_sections += 1
        self.assertEqual(total_sections, 50)

    def test_all_five_domains_detailed_answers_for_every_college(self) -> None:
        domain_prompts = {
            "admissions": "What is the B.Tech admission process and eligibility?",
            "courses": "Which B.Tech branches and courses are offered?",
            "fees": "What are the tuition fees, hostel costs, and scholarships?",
            "internships": "What internship opportunities and training programs exist?",
            "placements": "What are the placement statistics and recruiting companies?",
        }
        for college in self.kb.get_colleges():
            for expected_domain, prompt in domain_prompts.items():
                resp = self.bot.answer_question(college["id"], prompt)
                self.assertEqual(resp["college_id"], college["id"])
                self.assertEqual(resp["domain"], expected_domain)
                self.assertGreater(len(resp["answer"]), 180)
                self.assertNotIn("visit the official website", resp["answer"].lower())
                self.assertNotIn("please visit the website", resp["answer"].lower())

    def test_synonym_understanding(self) -> None:
        for question in [
            "How can I join this college?",
            "How do I get admission into B.Tech?",
            "What are the eligibility requirements?",
        ]:
            resp = self.bot.answer_question("kl-university", question)
            self.assertEqual(resp["domain"], "admissions")
            self.assertIn("KLEEE", resp["answer"])

    def test_follow_up_conversation_history(self) -> None:
        first = self.bot.answer_question("iit-tirupati", "What is the admission process?")
        self.assertEqual(first["domain"], "admissions")
        history = [
            {"role": "user", "content": "What is the admission process?", "domain": "admissions"},
            {"role": "assistant", "content": first["answer"], "domain": "admissions"},
        ]
        follow_up = self.bot.answer_question(
            "iit-tirupati",
            "Explain it in simple words.",
            conversation_history=history,
        )
        self.assertEqual(follow_up["domain"], "admissions")
        self.assertTrue(follow_up["used_follow_up_context"])
        self.assertIn("JEE Advanced", follow_up["answer"])

    def test_college_isolation_when_switching_college(self) -> None:
        kl_resp = self.bot.answer_question("kl-university", "What is the admission process?")
        iit_resp = self.bot.answer_question("iit-tirupati", "What is the admission process?")
        self.assertIn("KLEEE", kl_resp["answer"])
        self.assertNotIn("JoSAA", kl_resp["answer"])
        self.assertIn("JoSAA", iit_resp["answer"])
        self.assertNotIn("KLEEE", iit_resp["answer"])

    def test_named_college_and_all_colleges_queries(self) -> None:
        named = self.bot.answer_question(
            "kl-university",
            "What are the placement opportunities at IIT Tirupati?",
        )
        self.assertEqual(named["college_id"], "iit-tirupati")
        self.assertEqual(named["domain"], "placements")
        self.assertIn("CDC", named["answer"])

        all_fees = self.bot.answer_question("all", "Compare B.Tech fees across all colleges")
        self.assertEqual(all_fees["college_id"], "all")
        self.assertEqual(all_fees["domain"], "fees")
        self.assertNotIn("All 10", all_fees["answer"])
        for college in self.kb.get_colleges():
            self.assertIn(college["short_name"], all_fees["answer"])

        names_only = self.bot.answer_question("all", "List all college names")
        self.assertEqual(names_only["domain"], "overview")
        self.assertNotIn("Type:", names_only["answer"])
        self.assertNotIn("Summary:", names_only["answer"])
        for college in self.kb.get_colleges():
            self.assertIn(college["name"], names_only["answer"])


@unittest.skipUnless(HAS_FLASK, "Flask is not installed in this Python runtime")
class TestFlaskApiEndpoints(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.app = create_app()
        cls.client = cls.app.test_client()

    def test_health_colleges_domains_and_chat(self) -> None:
        health = self.client.get("/api/health")
        self.assertEqual(health.status_code, 200)
        self.assertEqual(health.get_json()["colleges_loaded"], 10)

        colleges = self.client.get("/api/colleges")
        self.assertEqual(colleges.status_code, 200)
        self.assertEqual(colleges.get_json()["count"], 10)

        domains = self.client.get("/api/domains")
        self.assertEqual(domains.status_code, 200)
        self.assertEqual(domains.get_json()["count"], 5)

        info = self.client.get("/api/college-info/gitam-university")
        self.assertEqual(info.status_code, 200)
        self.assertIn("internships", info.get_json()["domains"])

        chat = self.client.post(
            "/api/chat",
            json={
                "college_id": "gitam-university",
                "question": "What are the internship opportunities for CSE students?",
                "conversation_history": [],
            },
        )
        self.assertEqual(chat.status_code, 200)
        body = chat.get_json()
        self.assertEqual(body["domain"], "internships")
        self.assertIn("GITAM", body["answer"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
