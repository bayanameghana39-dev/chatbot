"""
Knowledge Base access layer for CollegeMate Assistant.
Ensures strict college isolation and exposes structured domain data.
"""

from typing import Any, Dict, List, Optional

from database import (
    fetch_college_by_id,
    fetch_college_domains,
    fetch_college_faqs,
    fetch_colleges,
    seed_database,
)

DOMAINS = [
    {
        "id": "admissions",
        "name": "Admissions",
        "description": "Eligibility criteria, entrance exams, counselling workflow, application steps, and required documents.",
    },
    {
        "id": "courses",
        "name": "Courses",
        "description": "B.Tech branches, postgraduate degrees, course duration, specializations, and academic structure.",
    },
    {
        "id": "fees",
        "name": "Fees",
        "description": "Tuition fees, hostel and mess charges, scholarships, fee waivers, and payment guidelines.",
    },
    {
        "id": "internships",
        "name": "Internships",
        "description": "Internship opportunities, industry connections, Practice School / training, and preparation tips.",
    },
    {
        "id": "placements",
        "name": "Placements",
        "description": "Placement process, recruitment training, verified recruiters, package statistics, and career services.",
    },
]


class KnowledgeBase:
    """Provides verified, college-isolated access to all 10 colleges and 5 domains."""

    def __init__(self, auto_seed: bool = True) -> None:
        if auto_seed:
            seed_database(force=False)

    def get_domains(self) -> List[Dict[str, str]]:
        return list(DOMAINS)

    def get_colleges(self) -> List[Dict[str, Any]]:
        return fetch_colleges()

    def get_college(self, college_id: str) -> Optional[Dict[str, Any]]:
        return fetch_college_by_id(college_id)

    def get_college_full_info(self, college_id: str) -> Optional[Dict[str, Any]]:
        college = fetch_college_by_id(college_id)
        if not college:
            return None
        domains = fetch_college_domains(college_id)
        faqs = fetch_college_faqs(college_id)
        return {
            "college": college,
            "domains": domains,
            "faqs": faqs,
        }

    def get_domain_info(self, college_id: str, domain: str) -> Optional[Dict[str, Any]]:
        domains = fetch_college_domains(college_id)
        return domains.get(domain)

    def get_faqs(self, college_id: str, domain: Optional[str] = None) -> List[Dict[str, Any]]:
        return fetch_college_faqs(college_id, domain=domain)
