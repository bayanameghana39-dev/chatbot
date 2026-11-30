"""
Intelligent CollegeMate Assistant Chatbot Engine.
Handles:
- Question understanding & synonym mapping
- Domain detection (admissions, courses, fees, internships, placements)
- Follow-up resolution via conversation history
- Strict college isolation (never mixes data across colleges)
- Detailed, natural-language answer synthesis from the SQLite knowledge base
- Optional Gemini LLM natural-language enhancement when GEMINI_API_KEY is configured
"""

import json
import os
import re
from typing import Any, Dict, List, Optional, Tuple

from knowledge_base import KnowledgeBase

DOMAIN_KEYWORDS: Dict[str, Dict[str, int]] = {
    "admissions": {
        "admission": 4,
        "admissions": 4,
        "addmission": 4,
        "admisson": 4,
        "admision": 4,
        "admisions": 4,
        "admit": 3,
        "join": 4,
        "apply": 3,
        "application": 3,
        "eligible": 4,
        "eligibility": 4,
        "qualify": 3,
        "qualification": 3,
        "entrance": 4,
        "exam": 3,
        "exams": 3,
        "eapcet": 4,
        "eamcet": 4,
        "jee": 4,
        "josaa": 4,
        "kleee": 4,
        "vsat": 4,
        "v-sat": 4,
        "gat": 4,
        "seee": 4,
        "mitsucet": 4,
        "counselling": 4,
        "counseling": 4,
        "document": 4,
        "documents": 4,
        "cutoff": 3,
        "rank": 2,
        "seat": 2,
        "lateral": 3,
        "ecet": 3,
        "process": 1,
    },
    "courses": {
        "course": 4,
        "courses": 4,
        "cours": 4,
        "corse": 4,
        "cource": 4,
        "cources": 4,
        "branch": 4,
        "branches": 4,
        "btech": 3,
        "b.tech": 3,
        "mtech": 3,
        "m.tech": 3,
        "degree": 3,
        "degrees": 3,
        "program": 3,
        "programs": 3,
        "specialization": 4,
        "specializations": 4,
        "stream": 3,
        "streams": 3,
        "duration": 3,
        "curriculum": 3,
        "syllabus": 3,
        "minor": 3,
        "honours": 3,
        "ece": 2,
        "eee": 2,
        "mechanical": 2,
        "civil": 2,
        "biotech": 2,
        "department": 2,
        "departments": 2,
    },
    "fees": {
        "fee": 4,
        "fees": 4,
        "tuition": 4,
        "tution": 4,
        "tuton": 4,
        "cost": 4,
        "costs": 4,
        "expense": 3,
        "expenses": 3,
        "hostel": 4,
        "mess": 4,
        "accommodation": 3,
        "scholarship": 4,
        "scholarships": 4,
        "waiver": 4,
        "concession": 4,
        "concessions": 4,
        "reimbursement": 4,
        "payment": 3,
        "pay": 2,
        "loan": 3,
        "vidya": 3,
        "jnanabhumi": 3,
        "remission": 4,
        "semester": 1,
    },
    "internships": {
        "internship": 7,
        "internships": 7,
        "intenship": 7,
        "intenships": 7,
        "intership": 7,
        "interships": 7,
        "internshp": 7,
        "intern": 5,
        "interns": 5,
        "practice": 3,
        "training": 3,
        "industrial": 3,
        "skill": 3,
        "skills": 3,
        "prepare": 3,
        "preparation": 3,
        "workshop": 2,
        "bootcamp": 3,
        "summer": 3,
        "eduskills": 4,
        "aicte": 3,
        "research": 2,
        "project": 2,
    },
    "placements": {
        "placement": 7,
        "placements": 7,
        "placment": 7,
        "placments": 7,
        "placemnt": 7,
        "placemnts": 7,
        "placed": 5,
        "package": 4,
        "packages": 4,
        "salary": 4,
        "ctc": 4,
        "lpa": 4,
        "average": 3,
        "median": 3,
        "highest": 3,
        "company": 3,
        "companies": 4,
        "recruiter": 4,
        "recruiters": 4,
        "job": 3,
        "jobs": 3,
        "hire": 3,
        "hiring": 3,
        "career": 3,
        "drive": 3,
        "drives": 3,
        "offer": 3,
        "offers": 3,
        "cdc": 3,
    },
}

SUBTOPIC_PATTERNS = {
    "documents": r"\b(document|documents|certificate|certificates|paperwork|tc|transfer)\b",
    "eligibility": r"\b(eligib|criteria|qualification|percentage|marks|10\+2|intermediate)\b",
    "exams": r"\b(exam|exams|entrance|test|kleee|eapcet|eamcet|jee|josaa|vsat|gat|seee|mitsucet)\b",
    "counselling": r"\b(counsel|allotment|web options|slot)\b",
    "process": r"\b(process|steps|step|apply|application|join|how to|how do i get|procedure|rounds|drive)\b",
    "tuition": r"\b(tuition|tution|annual fee|semester fee|per year|per semester|btech fee|b\.tech fee|course fee)\b",
    "other_fees": r"\b(other fee|registration fee|exam fee|caution deposit)\b",
    "payment": r"\b(payment|pay|installment|emi|online payment)\b",
    "scholarships": r"\b(scholarship|scholarships|waiver|concession|reimbursement|remission|financial aid|vidya|jnanabhumi)\b",
    "hostel": r"\b(hostel|mess|accommodation|room|stay|boarding)\b",
    "branches": r"\b(branch|branches|btech|b\.tech|stream|streams|department|departments)\b",
    "specializations": r"\b(specialization|specializations|minor|honours|elective|electives)\b",
    "duration": r"\b(duration|how many years|semesters)\b",
    "other_courses": r"\b(mtech|m\.tech|mba|mca|phd|postgraduate|other courses|other programs)\b",
    "structure": r"\b(structure|curriculum|credits|syllabus|ffcs|cbcs)\b",
    "opportunities": r"\b(opportunit|internship|internships|intenship|intenships|intership|interships|internshp|intern|interns)\b",
    "industry": r"\b(industry|mou|tie-up|partner|partners|connections)\b",
    "training": r"\b(training|skill|skills|workshop|bootcamp|eduskills|certification)\b",
    "recruiters": r"\b(recruiter|recruiters|company|companies|visit|hiring)\b",
    "packages": r"\b(package|packages|salary|ctc|lpa|average|median|highest|stat|statistics|rate)\b",
    "career": r"\b(career|cdc|cell|support|services|guidance)\b",
    "prepare": r"\b(prepare|preparation|tips|ready|readiness)\b",
    "website": r"\b(website|portal|url|link|official site)\b",
    "location": r"\b(location|located|where is|where are|city|address|district)\b",
    "established": r"\b(established|founded|started|which year)\b",
    "accreditation": r"\b(accreditation|naac|nba|aicte|ugc|approved)\b",
    "all_details": r"\b(complete|full|entire|detailed|breakdown|everything|all details)\b",
    "cse_focus": r"\b(cse|computer science|software|coding|ai|data science|it)\b",
    "simple": r"\b(simple|simply|easy|short|brief|beginner|plain words|simple words|summarize|summary)\b",
}


class CollegeMateChatbot:
    """College-specific intelligent assistant backed by SQLite KB + optional Gemini API."""

    def __init__(self, kb: Optional[KnowledgeBase] = None) -> None:
        self.kb = kb or KnowledgeBase(auto_seed=True)

    def _tokenize(self, text: str) -> List[str]:
        return re.findall(r"[a-z0-9.+&-]+", text.lower())

    def detect_domain(
        self,
        question: str,
        history: Optional[List[Dict[str, Any]]] = None,
    ) -> Tuple[str, bool]:
        """
        Detect the most relevant domain from the question, using conversation history
        when the user asks a follow-up such as 'Explain it in simple words' or 'Tell me more'.
        Returns (domain, used_history_fallback).
        """
        tokens = self._tokenize(question)
        scores: Dict[str, int] = {d: 0 for d in DOMAIN_KEYWORDS}

        for tok in tokens:
            for domain, kw_map in DOMAIN_KEYWORDS.items():
                if tok in kw_map:
                    scores[domain] += kw_map[tok]

        # Handle phrase-level boosts
        q_lower = question.lower()
        if "practice school" in q_lower or "training program" in q_lower:
            scores["internships"] += 6
        if "how much" in q_lower or "cost" in q_lower or "how expensive" in q_lower:
            scores["fees"] += 4
        if "how can i join" in q_lower or "how do i get" in q_lower or "how to get into" in q_lower:
            scores["admissions"] += 5
        if "what can i study" in q_lower or "degrees" in q_lower or "academic programs" in q_lower:
            scores["courses"] += 5

        best_domain = max(scores, key=lambda d: scores[d])
        if scores[best_domain] > 0:
            return best_domain, False

        # Fall back to the most recent domain from conversation history for follow-ups
        if history:
            for msg in reversed(history):
                if isinstance(msg, dict) and msg.get("domain") in DOMAIN_KEYWORDS:
                    return msg["domain"], True
                content = str(msg.get("content", "") or msg.get("message", "")).lower()
                for domain, kw_map in DOMAIN_KEYWORDS.items():
                    if any(kw in content for kw in kw_map):
                        return domain, True

        return "overview", False

    def _detect_subtopics(self, question: str) -> List[str]:
        q_lower = question.lower()
        return [key for key, pattern in SUBTOPIC_PATTERNS.items() if re.search(pattern, q_lower)]

    def _format_list(self, items: List[str], limit: Optional[int] = None) -> str:
        subset = items[:limit] if limit else items
        return "\n".join(f"- {item}" for item in subset)

    def _select_requested_domain_payload(
        self,
        domain: str,
        domain_data: Optional[Dict[str, Any]],
        subtopics: List[str],
    ) -> Dict[str, Any]:
        if not domain_data:
            return {}
        picked: Dict[str, Any] = {}
        if domain == "admissions":
            if "eligibility" in subtopics:
                picked["eligibility_criteria"] = domain_data.get("eligibility_criteria")
            if "exams" in subtopics:
                picked["entrance_exams"] = domain_data.get("entrance_exams")
            if "process" in subtopics:
                picked["admission_process_steps"] = domain_data.get("admission_process_steps")
            if "counselling" in subtopics:
                picked["counselling_process"] = domain_data.get("counselling_process")
            if "documents" in subtopics:
                picked["required_documents"] = domain_data.get("required_documents")
            if not picked:
                picked["eligibility_criteria"] = domain_data.get("eligibility_criteria")
                picked["entrance_exams"] = domain_data.get("entrance_exams")
                picked["admission_process_steps"] = domain_data.get("admission_process_steps")
                picked["counselling_process"] = domain_data.get("counselling_process")
                picked["required_documents"] = domain_data.get("required_documents")
        elif domain == "courses":
            if "duration" in subtopics:
                picked["course_duration"] = domain_data.get("course_duration")
            if "branches" in subtopics:
                picked["btech_branches"] = domain_data.get("btech_branches")
            if "specializations" in subtopics:
                picked["specializations"] = domain_data.get("specializations")
            if "other_courses" in subtopics:
                picked["other_major_courses"] = domain_data.get("other_major_courses")
            if "structure" in subtopics:
                picked["academic_structure"] = domain_data.get("academic_structure")
            if not picked:
                picked["course_duration"] = domain_data.get("course_duration")
                picked["btech_branches"] = domain_data.get("btech_branches")
                picked["specializations"] = domain_data.get("specializations")
                picked["other_major_courses"] = domain_data.get("other_major_courses")
                picked["academic_structure"] = domain_data.get("academic_structure")
        elif domain == "fees":
            if "tuition" in subtopics:
                picked["tuition_fees"] = domain_data.get("tuition_fees")
            if "other_fees" in subtopics:
                picked["other_fee_components"] = domain_data.get("other_fee_components")
            if "hostel" in subtopics:
                picked["hostel_and_mess_fees"] = domain_data.get("hostel_and_mess_fees")
            if "scholarships" in subtopics:
                picked["scholarships_and_concessions"] = domain_data.get("scholarships_and_concessions")
            if "payment" in subtopics:
                picked["payment_information"] = domain_data.get("payment_information")
            if not picked:
                picked["tuition_fees"] = domain_data.get("tuition_fees")
                picked["other_fee_components"] = domain_data.get("other_fee_components")
                picked["hostel_and_mess_fees"] = domain_data.get("hostel_and_mess_fees")
                picked["scholarships_and_concessions"] = domain_data.get("scholarships_and_concessions")
                picked["payment_information"] = domain_data.get("payment_information")
        elif domain == "internships":
            if "opportunities" in subtopics:
                picked["internship_opportunities"] = domain_data.get("internship_opportunities")
            if "process" in subtopics:
                picked["internship_process"] = domain_data.get("internship_process")
            if "industry" in subtopics:
                picked["industry_connections"] = domain_data.get("industry_connections")
            if "training" in subtopics:
                picked["training_and_skill_development"] = domain_data.get("training_and_skill_development")
            if "prepare" in subtopics:
                picked["preparation_tips"] = domain_data.get("preparation_tips")
            if not picked:
                picked["internship_opportunities"] = domain_data.get("internship_opportunities")
                picked["internship_process"] = domain_data.get("internship_process")
                picked["industry_connections"] = domain_data.get("industry_connections")
                picked["training_and_skill_development"] = domain_data.get("training_and_skill_development")
                picked["preparation_tips"] = domain_data.get("preparation_tips")
        elif domain == "placements":
            if "packages" in subtopics:
                picked["placement_statistics"] = domain_data.get("placement_statistics")
            if "recruiters" in subtopics:
                picked["verified_recruiters"] = domain_data.get("verified_recruiters")
            if "process" in subtopics:
                picked["placement_process"] = domain_data.get("placement_process")
            if "training" in subtopics:
                picked["placement_training"] = domain_data.get("placement_training")
            if "career" in subtopics:
                picked["career_development_services"] = domain_data.get("career_development_services")
            if not picked:
                picked["placement_statistics"] = domain_data.get("placement_statistics")
                picked["verified_recruiters"] = domain_data.get("verified_recruiters")
                picked["placement_process"] = domain_data.get("placement_process")
                picked["placement_training"] = domain_data.get("placement_training")
                picked["career_development_services"] = domain_data.get("career_development_services")
        if picked:
            picked["academic_year"] = domain_data.get("academic_year")
            return picked
        return domain_data

    def _build_kb_answer(
        self,
        college: Dict[str, Any],
        domain: str,
        domain_data: Optional[Dict[str, Any]],
        question: str,
        subtopics: List[str],
        faqs: List[Dict[str, Any]],
    ) -> str:
        name = college["name"]
        short_name = college["short_name"]
        is_simple = "simple" in subtopics

        if domain == "overview" or not domain_data:
            if "website" in subtopics:
                return f"{short_name}: {college['official_website']}"
            if "location" in subtopics:
                return f"{name} is located in {college['location']}."
            if "established" in subtopics:
                return f"{name} was established in {college.get('established', 'N/A')}."
            if "accreditation" in subtopics:
                return f"{name}: {college['accreditation']}."
            return f"**{name}** ({college['location']})\n\n{college['overview']}"

        academic_year = domain_data.get("academic_year", "Current Reference Cycle")

        if domain == "admissions":
            if is_simple:
                return (
                    f"Here is the {short_name} admission process explained simply ({academic_year}):\n\n"
                    f"1. **Who can apply:** {domain_data['eligibility_criteria']}\n"
                    f"2. **Which exam to take:** {', '.join(domain_data['entrance_exams'][:3])}.\n"
                    f"3. **How admission happens:** {domain_data['counselling_process']}\n"
                    f"4. **Key documents to keep ready:** {', '.join(domain_data['required_documents'][:5])}."
                )

            sections = [f"### {short_name} — Admissions ({academic_year})"]
            has_adm_sub = any(s in subtopics for s in ("documents", "eligibility", "exams", "process", "counselling"))

            if has_adm_sub:
                if "eligibility" in subtopics:
                    sections.append(f"**Eligibility Criteria:**\n{domain_data['eligibility_criteria']}")
                if "exams" in subtopics:
                    sections.append(f"**Accepted Entrance Exams:**\n{self._format_list(domain_data['entrance_exams'])}")
                if "process" in subtopics:
                    sections.append(f"**Admission Process:**\n{self._format_list(domain_data['admission_process_steps'])}")
                if "counselling" in subtopics:
                    sections.append(f"**Counselling & Seat Allotment Process:**\n{domain_data['counselling_process']}")
                if "documents" in subtopics:
                    sections.append(f"**Required Documents:**\n{self._format_list(domain_data['required_documents'])}")
            else:
                sections.append(f"**Eligibility Criteria:**\n{domain_data['eligibility_criteria']}")
                sections.append(f"**Accepted Entrance Exams:**\n{self._format_list(domain_data['entrance_exams'])}")
                sections.append(f"**Admission Process:**\n{self._format_list(domain_data['admission_process_steps'])}")
                sections.append(f"**Counselling Process:**\n{domain_data['counselling_process']}")
                sections.append(f"**Required Documents:**\n{self._format_list(domain_data['required_documents'])}")
            return "\n\n".join(sections)

        if domain == "courses":
            if is_simple:
                branches = ", ".join(domain_data["btech_branches"][:6])
                return (
                    f"**{short_name} Courses in Simple Terms ({academic_year}):**\n\n"
                    f"- **B.Tech Duration:** {domain_data['course_duration']}\n"
                    f"- **Popular B.Tech Branches:** {branches} (and more).\n"
                    f"- **Specializations & Flexibility:** {domain_data['specializations']}\n"
                    f"- **Other Degrees Offered:** {domain_data['other_major_courses'][0]}"
                )

            sections = [f"### {short_name} — Courses ({academic_year})"]
            has_course_sub = any(s in subtopics for s in ("branches", "specializations", "duration", "other_courses", "structure"))
            if has_course_sub:
                if "duration" in subtopics:
                    sections.append(f"**Course Duration:** {domain_data['course_duration']}")
                if "branches" in subtopics:
                    sections.append(f"**B.Tech Branches Offered:**\n{self._format_list(domain_data['btech_branches'])}")
                if "specializations" in subtopics:
                    sections.append(f"**Specializations & Electives:**\n{domain_data['specializations']}")
                if "other_courses" in subtopics:
                    sections.append(f"**Other Major Academic Programs:**\n{self._format_list(domain_data['other_major_courses'])}")
                if "structure" in subtopics:
                    sections.append(f"**Academic Structure:** {domain_data['academic_structure']}")
            else:
                sections.extend([
                    f"**Course Duration:** {domain_data['course_duration']}",
                    f"**B.Tech Branches Offered:**\n{self._format_list(domain_data['btech_branches'])}",
                    f"**Specializations & Electives:**\n{domain_data['specializations']}",
                    f"**Other Major Academic Programs:**\n{self._format_list(domain_data['other_major_courses'])}",
                    f"**Academic Structure:** {domain_data['academic_structure']}",
                ])
            return "\n\n".join(sections)

        if domain == "fees":
            if is_simple:
                return (
                    f"**{short_name} Fees & Scholarships in Simple Words ({academic_year}):**\n\n"
                    f"- **Tuition Fees:** {domain_data['tuition_fees']}\n"
                    f"- **Hostel & Mess:** {domain_data['hostel_and_mess_fees']}\n"
                    f"- **Scholarships / Waivers:** {domain_data['scholarships_and_concessions']}"
                )

            sections = [f"### {short_name} — Fees ({academic_year})"]
            has_fee_sub = any(s in subtopics for s in ("tuition", "other_fees", "payment", "scholarships", "hostel"))

            if has_fee_sub:
                if "tuition" in subtopics:
                    sections.append(f"**Tuition Fees:**\n{domain_data['tuition_fees']}")
                if "other_fees" in subtopics:
                    sections.append(f"**Other Fee Components:**\n{domain_data['other_fee_components']}")
                if "hostel" in subtopics:
                    sections.append(f"**Hostel & Mess Fees:**\n{domain_data['hostel_and_mess_fees']}")
                if "scholarships" in subtopics:
                    sections.append(f"**Scholarships & Fee Concessions:**\n{domain_data['scholarships_and_concessions']}")
                if "payment" in subtopics:
                    sections.append(f"**Payment Information:**\n{domain_data['payment_information']}")
            else:
                sections.append(f"**Tuition Fees:**\n{domain_data['tuition_fees']}")
                sections.append(f"**Other Fee Components:**\n{domain_data['other_fee_components']}")
                sections.append(f"**Hostel & Mess Fees:**\n{domain_data['hostel_and_mess_fees']}")
                sections.append(f"**Scholarships & Fee Concessions:**\n{domain_data['scholarships_and_concessions']}")
                sections.append(f"**Payment Information:**\n{domain_data['payment_information']}")

            return "\n\n".join(sections)

        if domain == "internships":
            if is_simple:
                return (
                    f"**{short_name} Internships Explained Simply ({academic_year}):**\n\n"
                    f"- **What opportunities exist:** {domain_data['internship_opportunities']}\n"
                    f"- **How you get them:** {domain_data['internship_process']}\n"
                    f"- **How to prepare:** {domain_data['preparation_tips']}"
                )

            sections = [f"### {short_name} — Internships ({academic_year})"]
            has_int_sub = any(s in subtopics for s in ("opportunities", "process", "industry", "training", "prepare"))
            if has_int_sub:
                if "opportunities" in subtopics:
                    sections.append(
                        f"**Internship Opportunities{' (including CSE & Tech)' if 'cse_focus' in subtopics else ''}:**\n{domain_data['internship_opportunities']}"
                    )
                if "process" in subtopics:
                    sections.append(f"**Internship Process:**\n{domain_data['internship_process']}")
                if "industry" in subtopics:
                    sections.append(f"**Industry Connections:**\n{domain_data['industry_connections']}")
                if "training" in subtopics:
                    sections.append(f"**Training & Skill Development:**\n{domain_data['training_and_skill_development']}")
                if "prepare" in subtopics:
                    sections.append(f"**How Students Should Prepare:**\n{domain_data['preparation_tips']}")
            else:
                sections.append(f"**Internship Opportunities{' (including CSE & Tech)' if 'cse_focus' in subtopics else ''}:**\n{domain_data['internship_opportunities']}")
                sections.append(f"**Internship Process:**\n{domain_data['internship_process']}")
                sections.append(f"**Industry Connections:**\n{domain_data['industry_connections']}")
                sections.append(f"**Training & Skill Development:**\n{domain_data['training_and_skill_development']}")
                sections.append(f"**Preparation Guidance:**\n{domain_data['preparation_tips']}")
            return "\n\n".join(sections)

        if domain == "placements":
            if is_simple:
                recruiters_preview = ", ".join(domain_data["verified_recruiters"][:6])
                return (
                    f"**{short_name} Placements Explained Simply ({academic_year}):**\n\n"
                    f"- **Package Overview:** {domain_data['placement_statistics']}\n"
                    f"- **Verified Recruiters:** {recruiters_preview}, and others.\n"
                    f"- **How the College Helps:** {domain_data['placement_training']}"
                )

            sections = [f"### {short_name} — Placements ({academic_year})"]
            has_pl_sub = any(s in subtopics for s in ("recruiters", "packages", "process", "training", "career"))
            if has_pl_sub:
                if "packages" in subtopics:
                    sections.append(f"**Verified Placement Statistics & Packages:**\n{domain_data['placement_statistics']}")
                if "recruiters" in subtopics:
                    sections.append(f"**Verified Recruiting Companies:**\n{self._format_list(domain_data['verified_recruiters'])}")
                if "process" in subtopics:
                    sections.append(f"**Placement Process:**\n{domain_data['placement_process']}")
                if "training" in subtopics:
                    sections.append(f"**Placement Training:**\n{domain_data['placement_training']}")
                if "career" in subtopics:
                    sections.append(f"**Career Development Services:**\n{domain_data['career_development_services']}")
            else:
                sections.append(f"**Verified Placement Statistics & Packages:**\n{domain_data['placement_statistics']}")
                sections.append(f"**Verified Recruiting Companies:**\n{self._format_list(domain_data['verified_recruiters'])}")
                sections.append(f"**Campus Placement Process:**\n{domain_data['placement_process']}")
                sections.append(f"**Placement Training & Preparation:**\n{domain_data['placement_training']}")
                sections.append(f"**Career Development Services:**\n{domain_data['career_development_services']}")

            return "\n\n".join(sections)

        return domain_data.get("summary", f"Detailed information for {short_name}.")

    def _try_gemini_enhancement(
        self,
        college: Dict[str, Any],
        domain: str,
        domain_data: Optional[Dict[str, Any]],
        subtopics: List[str],
        question: str,
        history: List[Dict[str, Any]],
    ) -> Optional[str]:
        api_key = os.getenv("GEMINI_API_KEY", "").strip()
        if not api_key or api_key in {"MY_GEMINI_API_KEY", "your_gemini_api_key_here"}:
            return None

        try:
            from google import genai  # type: ignore

            client = genai.Client(api_key=api_key)
            history_lines = []
            for item in history[-6:]:
                role = item.get("role", "user")
                text = item.get("content") or item.get("message") or ""
                if text:
                    history_lines.append(f"{role.upper()}: {text}")

            filtered_data = self._select_requested_domain_payload(domain, domain_data, subtopics)
            kb_context = json.dumps(
                {
                    "college_name": college["name"],
                    "domain": domain,
                    "details": filtered_data,
                },
                ensure_ascii=False,
                indent=2,
            )

            prompt = (
                f"You are CollegeMate Assistant answering a student's question strictly about "
                f"{college['name']} ({college['short_name']}).\n"
                "Rules:\n"
                "1. Answer ONLY what the user specifically asked for. Do NOT include unrelated sections or extra information not requested.\n"
                "2. Use ONLY the verified college data provided below. Never mix information from any other college.\n"
                "3. Never invent fees, placement packages, recruiters, cutoffs, or courses not present in the context.\n"
                "4. Never reply with 'visit the official website' as a substitute for answering—explain the requested details directly.\n"
                "5. Write concisely and clearly.\n\n"
                f"Verified Requested Context:\n{kb_context}\n\n"
                f"Recent Conversation:\n{chr(10).join(history_lines) if history_lines else 'None'}\n\n"
                f"Student Question: {question}"
            )

            response = client.models.generate_content(
                model="gemini-4-hydrogen",
                contents=prompt,
            )
            if response and getattr(response, "text", None):
                return response.text.strip()
        except Exception:
            return None
        return None

    def _detect_mentioned_colleges(
        self, question: str, all_colleges: List[Dict[str, Any]]
    ) -> List[Dict[str, Any]]:
        q_lower = question.lower()
        alias_map = {
            "kl-university": [
                "kl university",
                "kl college",
                "klef",
                "klu",
                "kl",
                "koneru",
                "lakshmaiah",
                "koneru lakshmaiah",
                "vaddeswaram",
            ],
            "iit-tirupati": [
                "iit tirupati",
                "iittp",
                "iit",
                "tirupati iit",
                "tirupati",
                "indian institute of technology tirupati",
            ],
            "vignan-university": [
                "vignan",
                "vignan's",
                "vignans",
                "vfstr",
                "vignan university",
                "vignan college",
                "vadlamudi",
            ],
            "andhra-university-coe": [
                "andhra university",
                "andhra univ",
                "auce",
                "aucoe",
                "au",
                "au college",
                "au college of engineering",
                "andhra university college of engineering",
            ],
            "gitam-university": [
                "gitam",
                "gitam university",
                "gitam college",
                "rushikonda",
                "gandhi institute of technology and management",
            ],
            "jntuk-kakinada": [
                "jntuk",
                "jntu-k",
                "jntu kakinada",
                "ucek",
                "kakinada",
                "jawaharlal nehru technological university kakinada",
            ],
            "jntua-anantapur": [
                "jntua",
                "jntu-a",
                "jntu anantapur",
                "jntuacea",
                "anantapur",
                "jawaharlal nehru technological university anantapur",
            ],
            "vrsec-vijayawada": [
                "vrsec",
                "vrs",
                "vrsiddhartha",
                "siddhartha",
                "vr siddhartha",
                "v r siddhartha",
                "velagapudi",
                "velagapudi ramakrishna",
                "sahe",
            ],
            "gmrit-rajam": ["gmrit", "gmr", "rajam", "gmr institute of technology"],
            "mits-madanapalle": ["mits", "madanapalle", "madanapalle institute", "angallu"],
        }
        matched: List[Dict[str, Any]] = []
        for col in all_colleges:
            aliases = alias_map.get(col["id"], [col["short_name"].lower().split("(")[0].strip()])
            if any(re.search(rf"\b{re.escape(alias)}\b", q_lower) for alias in aliases):
                matched.append(col)
        return matched

    def _is_explicit_all_colleges_query(self, question: str) -> bool:
        q_lower = question.lower()
        patterns = [
            r"\ball\s+(10\s+)?colleges\b",
            r"\bevery\s+college\b",
            r"\ball\s+universities\b",
            r"\bacross\s+colleges\b",
            r"\bwhich\s+colleges\b",
            r"\bwhat\s+(are\s+)?(the\s+)?colleges\b",
            r"\bcollege\s+names\b",
            r"\bnames\s+of\s+(the\s+)?colleges\b",
            r"\blist\s+(of\s+)?colleges\b",
            r"\bcompare\s+all\b",
            r"\bcompare\s+colleges\b",
            r"\blist\s+all\s+colleges\b",
        ]
        return any(re.search(p, q_lower) for p in patterns)

    def _build_multi_college_answer(
        self,
        target_colleges: List[Dict[str, Any]],
        domain: str,
        subtopics: List[str],
    ) -> str:
        if domain == "overview":
            if "location" in subtopics:
                lines = ["### Locations"] + [f"- {col['name']}: {col['location']}" for col in target_colleges]
            elif "website" in subtopics:
                lines = ["### Websites"] + [f"- {col['name']}: {col['official_website']}" for col in target_colleges]
            elif "established" in subtopics:
                lines = ["### Established Years"] + [f"- {col['name']}: {col.get('established', 'N/A')}" for col in target_colleges]
            elif "accreditation" in subtopics:
                lines = ["### Accreditation"] + [f"- {col['name']}: {col['accreditation']}" for col in target_colleges]
            else:
                lines = ["### Colleges"] + [f"- {col['name']}" for col in target_colleges]
            return "\n".join(lines)

        domain_title = domain.capitalize()
        lines: List[str] = [
            f"### {domain_title} Across {'All Colleges' if len(target_colleges) >= 10 else f'{len(target_colleges)} Colleges'}",
        ]

        for col in target_colleges:
            cid = col["id"]
            data = self.kb.get_domain_info(cid, domain) or {}
            year = data.get("academic_year", "2024-25 / 2025-26 Reference")
            if domain == "admissions":
                exams = ", ".join(data.get("entrance_exams", [])[:3])
                parts: List[str] = []
                has_sub = any(s in subtopics for s in ("eligibility", "exams", "process", "counselling", "documents"))
                if not has_sub or "eligibility" in subtopics:
                    parts.append(f"- **Eligibility:** {data.get('eligibility_criteria', '')}")
                if not has_sub or "exams" in subtopics:
                    parts.append(f"- **Exams:** {exams}")
                if "process" in subtopics:
                    steps = "; ".join(data.get("admission_process_steps", []))
                    parts.append(f"- **Admission Process:** {steps}")
                if "counselling" in subtopics:
                    parts.append(f"- **Counselling:** {data.get('counselling_process', '')}")
                if "documents" in subtopics:
                    parts.append(f"- **Required Documents:** {', '.join(data.get('required_documents', []))}")
                detail = "\n".join(parts)
            elif domain == "courses":
                branches = ", ".join(data.get("btech_branches", [])[:6])
                parts = []
                has_sub = any(s in subtopics for s in ("duration", "branches", "specializations", "other_courses", "structure"))
                if "duration" in subtopics:
                    parts.append(f"- **Duration:** {data.get('course_duration', '')}")
                if not has_sub or "branches" in subtopics:
                    parts.append(f"- **B.Tech Branches:** {branches}")
                if "specializations" in subtopics:
                    parts.append(f"- **Specializations:** {data.get('specializations', '')}")
                if not has_sub or "other_courses" in subtopics:
                    parts.append(f"- **Other Programs:** {'; '.join(data.get('other_major_courses', []))}")
                if "structure" in subtopics:
                    parts.append(f"- **Academic Structure:** {data.get('academic_structure', '')}")
                detail = "\n".join(parts)
            elif domain == "fees":
                parts = []
                has_sub = any(s in subtopics for s in ("tuition", "other_fees", "hostel", "scholarships", "payment"))
                if not has_sub or "tuition" in subtopics:
                    parts.append(f"- **Tuition:** {data.get('tuition_fees', '')}")
                if "other_fees" in subtopics:
                    parts.append(f"- **Other Fees:** {data.get('other_fee_components', '')}")
                if "hostel" in subtopics:
                    parts.append(f"- **Hostel & Mess:** {data.get('hostel_and_mess_fees', '')}")
                if "scholarships" in subtopics:
                    parts.append(f"- **Scholarships:** {data.get('scholarships_and_concessions', '')}")
                if "payment" in subtopics:
                    parts.append(f"- **Payment Info:** {data.get('payment_information', '')}")
                detail = "\n".join(parts)
            elif domain == "internships":
                parts = []
                has_sub = any(s in subtopics for s in ("opportunities", "process", "industry", "training", "prepare"))
                if not has_sub or "opportunities" in subtopics:
                    parts.append(f"- **Opportunities:** {data.get('internship_opportunities', '')}")
                if "process" in subtopics:
                    parts.append(f"- **Process:** {data.get('internship_process', '')}")
                if "industry" in subtopics:
                    parts.append(f"- **Industry Connections:** {data.get('industry_connections', '')}")
                if "training" in subtopics:
                    parts.append(f"- **Training & Skills:** {data.get('training_and_skill_development', '')}")
                if "prepare" in subtopics:
                    parts.append(f"- **Preparation:** {data.get('preparation_tips', '')}")
                detail = "\n".join(parts)
            elif domain == "placements":
                recruiters = ", ".join(data.get("verified_recruiters", [])[:6])
                parts = []
                has_sub = any(s in subtopics for s in ("packages", "recruiters", "process", "training", "career"))
                if not has_sub or "packages" in subtopics:
                    parts.append(f"- **Packages & Stats:** {data.get('placement_statistics', '')}")
                if not has_sub or "recruiters" in subtopics:
                    parts.append(f"- **Verified Recruiters:** {recruiters}")
                if "process" in subtopics:
                    parts.append(f"- **Placement Process:** {data.get('placement_process', '')}")
                if "training" in subtopics:
                    parts.append(f"- **Placement Training:** {data.get('placement_training', '')}")
                if "career" in subtopics:
                    parts.append(f"- **Career Services:** {data.get('career_development_services', '')}")
                detail = "\n".join(parts)
            else:
                detail = ""

            if detail:
                lines.append(f"**{col['short_name']}** ({year})\n{detail}")

        return "\n\n".join(lines)

    def answer_question(
        self,
        college_id: str,
        question: str,
        conversation_history: Optional[List[Dict[str, Any]]] = None,
    ) -> Dict[str, Any]:
        clean_question = (question or "").strip()
        if not clean_question:
            raise ValueError("Question cannot be empty.")

        all_colleges = self.kb.get_colleges()
        history = conversation_history or []
        domain, used_history = self.detect_domain(clean_question, history)
        subtopics = self._detect_subtopics(clean_question)

        mentioned = self._detect_mentioned_colleges(clean_question, all_colleges)
        explicit_all_query = self._is_explicit_all_colleges_query(clean_question)

        history_college: Optional[Dict[str, Any]] = None
        if college_id == "all" and len(mentioned) == 0 and not explicit_all_query:
            for h_item in reversed(history):
                if isinstance(h_item, dict):
                    h_cid = h_item.get("college_id")
                    if h_cid and h_cid != "all":
                        found_by_id = self.kb.get_college(h_cid)
                        if found_by_id:
                            history_college = found_by_id
                            break
                    h_text = str(h_item.get("content") or h_item.get("message") or "")
                    h_mentioned = self._detect_mentioned_colleges(h_text, all_colleges)
                    if len(h_mentioned) == 1:
                        history_college = h_mentioned[0]
                        break

        # Case 1: Comparing 2+ named colleges OR explicitly asking across all colleges
        if len(mentioned) >= 2 or (explicit_all_query and len(mentioned) != 1):
            target_colleges = mentioned if len(mentioned) >= 2 else all_colleges
            answer_text = self._build_multi_college_answer(target_colleges, domain, subtopics)
            label = "All Colleges" if len(target_colleges) == len(all_colleges) else ", ".join(c["short_name"] for c in target_colleges)
            return {
                "college_id": "all" if len(target_colleges) == len(all_colleges) else target_colleges[0]["id"],
                "college_name": label,
                "short_name": label,
                "domain": domain,
                "answer": answer_text,
                "sources": [
                    {
                        "label": f"{c['short_name']} Official Portal",
                        "url": c["official_website"],
                        "academic_year": "2024-25 / 2025-26 Reference",
                    }
                    for c in target_colleges[:3]
                ],
                "used_follow_up_context": used_history,
                "mode": "knowledge-base-multi",
                "suggested_follow_ups": [
                    "Compare fees across all colleges",
                    "Compare placements across all colleges",
                    "Which colleges accept AP EAPCET?",
                ],
                "suggested_switch_college": None,
            }

        # Case 2: Exactly 1 college named, in follow-up history, or selected in dropdown
        target_college = (
            mentioned[0]
            if len(mentioned) == 1
            else (history_college or self.kb.get_college(college_id))
        )
        if not target_college:
            if college_id == "all":
                return {
                    "college_id": "all",
                    "college_name": "Select a College",
                    "short_name": "CollegeMate",
                    "domain": "overview",
                    "answer": "Please select a college from the dropdown or mention the college name in your question.",
                    "sources": [],
                    "used_follow_up_context": False,
                    "mode": "knowledge-base",
                    "suggested_follow_ups": [],
                    "suggested_switch_college": None,
                }
            raise ValueError(f"Unknown college_id: {college_id}")

        target_id = target_college["id"]
        domain_data = None if domain == "overview" else self.kb.get_domain_info(target_id, domain)
        faqs = self.kb.get_faqs(target_id, None if domain == "overview" else domain)

        llm_answer = self._try_gemini_enhancement(
            college=target_college,
            domain=domain,
            domain_data=domain_data,
            subtopics=subtopics,
            question=clean_question,
            history=history,
        )
        answer_text = llm_answer or self._build_kb_answer(
            college=target_college,
            domain=domain,
            domain_data=domain_data,
            question=clean_question,
            subtopics=subtopics,
            faqs=faqs,
        )

        sources = [
            {
                "label": f"{target_college['short_name']} Official Portal",
                "url": (domain_data or {}).get("source_url") or target_college["official_website"],
                "academic_year": (domain_data or {}).get("academic_year", "2024-25 / 2025-26 Reference"),
            }
        ]

        return {
            "college_id": target_college["id"],
            "college_name": target_college["name"],
            "short_name": target_college["short_name"],
            "domain": domain,
            "answer": answer_text,
            "sources": sources,
            "used_follow_up_context": used_history,
            "mode": "gemini-grounded" if llm_answer else "knowledge-base",
            "suggested_follow_ups": [f["question"] for f in self.kb.get_faqs(target_id)[:3]],
            "suggested_switch_college": (
                {
                    "id": target_college["id"],
                    "name": target_college["name"],
                    "short_name": target_college["short_name"],
                }
                if target_id != college_id
                else None
            ),
        }
