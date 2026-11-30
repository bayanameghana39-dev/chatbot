import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { createServer as createViteServer } from "vite";

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.cwd(), "CollegeMate", "data");
const PROJECT_DIR = path.resolve(process.cwd(), "CollegeMate");
const ZIP_PATH = path.resolve(process.cwd(), "public", "CollegeMate.zip");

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

interface DomainPayload {
  academic_year?: string;
  summary: string;
  source_url?: string;
  [key: string]: unknown;
}

interface FaqItem {
  domain: string;
  question: string;
  answer: string;
}

interface ChatMessage {
  role: string;
  content?: string;
  message?: string;
  domain?: string;
  college_id?: string;
}

const DOMAINS = [
  {
    id: "admissions",
    name: "Admissions",
    description:
      "Eligibility criteria, entrance exams, counselling workflow, application steps, and required documents.",
  },
  {
    id: "courses",
    name: "Courses",
    description:
      "B.Tech branches, postgraduate degrees, course duration, specializations, and academic structure.",
  },
  {
    id: "fees",
    name: "Fees",
    description:
      "Tuition fees, hostel and mess charges, scholarships, fee waivers, and payment guidelines.",
  },
  {
    id: "internships",
    name: "Internships",
    description:
      "Internship opportunities, industry connections, Practice School / training, and preparation tips.",
  },
  {
    id: "placements",
    name: "Placements",
    description:
      "Placement process, recruitment training, verified recruiters, package statistics, and career services.",
  },
];

const DOMAIN_KEYWORDS: Record<string, Record<string, number>> = {
  admissions: {
    admission: 4,
    admissions: 4,
    addmission: 4,
    admisson: 4,
    admision: 4,
    admisions: 4,
    admit: 3,
    join: 4,
    apply: 3,
    application: 3,
    eligible: 4,
    eligibility: 4,
    qualify: 3,
    qualification: 3,
    entrance: 4,
    exam: 3,
    exams: 3,
    eapcet: 4,
    eamcet: 4,
    jee: 4,
    josaa: 4,
    kleee: 4,
    vsat: 4,
    "v-sat": 4,
    gat: 4,
    seee: 4,
    mitsucet: 4,
    counselling: 4,
    counseling: 4,
    document: 4,
    documents: 4,
    cutoff: 3,
    rank: 2,
    seat: 2,
    lateral: 3,
    ecet: 3,
    process: 1,
  },
  courses: {
    course: 4,
    courses: 4,
    cours: 4,
    corse: 4,
    cource: 4,
    cources: 4,
    branch: 4,
    branches: 4,
    btech: 3,
    "b.tech": 3,
    mtech: 3,
    "m.tech": 3,
    degree: 3,
    degrees: 3,
    program: 3,
    programs: 3,
    specialization: 4,
    specializations: 4,
    stream: 3,
    streams: 3,
    duration: 3,
    curriculum: 3,
    syllabus: 3,
    minor: 3,
    honours: 3,
    ece: 2,
    eee: 2,
    mechanical: 2,
    civil: 2,
    biotech: 2,
    department: 2,
    departments: 2,
  },
  fees: {
    fee: 4,
    fees: 4,
    tuition: 4,
    tution: 4,
    tuton: 4,
    cost: 4,
    costs: 4,
    expense: 3,
    expenses: 3,
    hostel: 4,
    mess: 4,
    accommodation: 3,
    scholarship: 4,
    scholarships: 4,
    waiver: 4,
    concession: 4,
    concessions: 4,
    reimbursement: 4,
    payment: 3,
    pay: 2,
    loan: 3,
    vidya: 3,
    jnanabhumi: 3,
    remission: 4,
    semester: 1,
  },
  internships: {
    internship: 7,
    internships: 7,
    intenship: 7,
    intenships: 7,
    intership: 7,
    interships: 7,
    internshp: 7,
    intern: 5,
    interns: 5,
    practice: 3,
    training: 3,
    industrial: 3,
    skill: 3,
    skills: 3,
    prepare: 3,
    preparation: 3,
    workshop: 2,
    bootcamp: 3,
    summer: 3,
    eduskills: 4,
    aicte: 3,
    research: 2,
    project: 2,
  },
  placements: {
    placement: 7,
    placements: 7,
    placment: 7,
    placments: 7,
    placemnt: 7,
    placemnts: 7,
    placed: 5,
    package: 4,
    packages: 4,
    salary: 4,
    ctc: 4,
    lpa: 4,
    average: 3,
    median: 3,
    highest: 3,
    company: 3,
    companies: 4,
    recruiter: 4,
    recruiters: 4,
    job: 3,
    jobs: 3,
    hire: 3,
    hiring: 3,
    career: 3,
    drive: 3,
    drives: 3,
    offer: 3,
    offers: 3,
    cdc: 3,
  },
};

const SUBTOPIC_PATTERNS: Record<string, RegExp> = {
  documents: /\b(document|documents|certificate|certificates|paperwork|tc|transfer)\b/i,
  eligibility: /\b(eligib|criteria|qualification|percentage|marks|10\+2|intermediate)\b/i,
  exams: /\b(exam|exams|entrance|test|kleee|eapcet|eamcet|jee|josaa|vsat|gat|seee|mitsucet)\b/i,
  counselling: /\b(counsel|allotment|web options|slot)\b/i,
  process: /\b(process|steps|step|apply|application|join|how to|how do i get|procedure|rounds|drive)\b/i,
  tuition: /\b(tuition|tution|annual fee|semester fee|per year|per semester|btech fee|b\.tech fee|course fee)\b/i,
  other_fees: /\b(other fee|registration fee|exam fee|caution deposit)\b/i,
  payment: /\b(payment|pay|installment|emi|online payment)\b/i,
  scholarships: /\b(scholarship|scholarships|waiver|concession|reimbursement|remission|financial aid|vidya|jnanabhumi)\b/i,
  hostel: /\b(hostel|mess|accommodation|room|stay|boarding)\b/i,
  branches: /\b(branch|branches|btech|b\.tech|stream|streams|department|departments)\b/i,
  specializations: /\b(specialization|specializations|minor|honours|elective|electives)\b/i,
  duration: /\b(duration|how many years|semesters)\b/i,
  other_courses: /\b(mtech|m\.tech|mba|mca|phd|postgraduate|other courses|other programs)\b/i,
  structure: /\b(structure|curriculum|credits|syllabus|ffcs|cbcs)\b/i,
  opportunities: /\b(opportunit|internship|internships|intenship|intenships|intership|interships|internshp|intern|interns)\b/i,
  industry: /\b(industry|mou|tie-up|partner|partners|connections)\b/i,
  training: /\b(training|skill|skills|workshop|bootcamp|eduskills|certification)\b/i,
  recruiters: /\b(recruiter|recruiters|company|companies|visit|hiring)\b/i,
  packages: /\b(package|packages|salary|ctc|lpa|average|median|highest|stat|statistics|rate)\b/i,
  career: /\b(career|cdc|cell|support|services|guidance)\b/i,
  prepare: /\b(prepare|preparation|tips|ready|readiness)\b/i,
  website: /\b(website|portal|url|link|official site)\b/i,
  location: /\b(location|located|where is|where are|city|address|district)\b/i,
  established: /\b(established|founded|started|which year)\b/i,
  accreditation: /\b(accreditation|naac|nba|aicte|ugc|approved)\b/i,
  all_details: /\b(complete|full|entire|detailed|breakdown|everything|all details)\b/i,
  cse_focus: /\b(cse|computer science|software|coding|ai|data science|it)\b/i,
  simple: /\b(simple|simply|easy|short|brief|beginner|plain words|simple words|summarize|summary)\b/i,
};

function loadKnowledgeBase() {
  const colleges: CollegeProfile[] = JSON.parse(
    fs.readFileSync(path.join(DATA_DIR, "colleges.json"), "utf-8")
  );
  const information: Record<string, Record<string, DomainPayload>> = JSON.parse(
    fs.readFileSync(path.join(DATA_DIR, "college_information.json"), "utf-8")
  );
  const faqs: Record<string, FaqItem[]> = JSON.parse(
    fs.readFileSync(path.join(DATA_DIR, "college_faqs.json"), "utf-8")
  );
  return { colleges, information, faqs };
}

function detectDomain(
  question: string,
  history: ChatMessage[]
): { domain: string; usedFollowUp: boolean } {
  const tokens = question.toLowerCase().match(/[a-z0-9.+&-]+/g) || [];
  const scores: Record<string, number> = {
    admissions: 0,
    courses: 0,
    fees: 0,
    internships: 0,
    placements: 0,
  };

  for (const tok of tokens) {
    for (const [domain, kwMap] of Object.entries(DOMAIN_KEYWORDS)) {
      if (kwMap[tok]) {
        scores[domain] += kwMap[tok];
      }
    }
  }

  const qLower = question.toLowerCase();
  if (qLower.includes("practice school") || qLower.includes("training program")) {
    scores.internships += 6;
  }
  if (qLower.includes("how much") || qLower.includes("cost") || qLower.includes("how expensive")) {
    scores.fees += 4;
  }
  if (
    qLower.includes("how can i join") ||
    qLower.includes("how do i get") ||
    qLower.includes("how to get into")
  ) {
    scores.admissions += 5;
  }
  if (
    qLower.includes("what can i study") ||
    qLower.includes("degrees") ||
    qLower.includes("academic programs")
  ) {
    scores.courses += 5;
  }

  let bestDomain = "overview";
  let bestScore = 0;
  for (const [domain, score] of Object.entries(scores)) {
    if (score > bestScore) {
      bestScore = score;
      bestDomain = domain;
    }
  }

  if (bestScore > 0) {
    return { domain: bestDomain, usedFollowUp: false };
  }

  for (let i = history.length - 1; i >= 0; i--) {
    const item = history[i];
    if (item.domain && DOMAIN_KEYWORDS[item.domain]) {
      return { domain: item.domain, usedFollowUp: true };
    }
    const content = String(item.content || item.message || "").toLowerCase();
    for (const [domain, kwMap] of Object.entries(DOMAIN_KEYWORDS)) {
      if (Object.keys(kwMap).some((kw) => content.includes(kw))) {
        return { domain, usedFollowUp: true };
      }
    }
  }

  return { domain: "overview", usedFollowUp: false };
}

function formatList(items: unknown, limit?: number): string {
  if (!Array.isArray(items)) return String(items || "");
  const subset = limit ? items.slice(0, limit) : items;
  return subset.map((item) => `- ${String(item)}`).join("\n");
}

function selectRequestedDomainPayload(
  domain: string,
  domainData: DomainPayload | undefined,
  subtopics: string[]
): Record<string, unknown> {
  if (!domainData) return {};
  if (domain === "admissions") {
    const picked: Record<string, unknown> = {};
    if (subtopics.includes("eligibility")) picked.eligibility_criteria = domainData.eligibility_criteria;
    if (subtopics.includes("exams")) picked.entrance_exams = domainData.entrance_exams;
    if (subtopics.includes("process")) picked.admission_process_steps = domainData.admission_process_steps;
    if (subtopics.includes("counselling")) picked.counselling_process = domainData.counselling_process;
    if (subtopics.includes("documents")) picked.required_documents = domainData.required_documents;
    if (Object.keys(picked).length === 0) {
      picked.eligibility_criteria = domainData.eligibility_criteria;
      picked.entrance_exams = domainData.entrance_exams;
      picked.admission_process_steps = domainData.admission_process_steps;
      picked.counselling_process = domainData.counselling_process;
      picked.required_documents = domainData.required_documents;
    }
    picked.academic_year = domainData.academic_year;
    return picked;
  } else if (domain === "courses") {
    const picked: Record<string, unknown> = {};
    if (subtopics.includes("duration")) picked.course_duration = domainData.course_duration;
    if (subtopics.includes("branches")) picked.btech_branches = domainData.btech_branches;
    if (subtopics.includes("specializations")) picked.specializations = domainData.specializations;
    if (subtopics.includes("other_courses")) picked.other_major_courses = domainData.other_major_courses;
    if (subtopics.includes("structure")) picked.academic_structure = domainData.academic_structure;
    if (Object.keys(picked).length === 0) {
      picked.course_duration = domainData.course_duration;
      picked.btech_branches = domainData.btech_branches;
      picked.specializations = domainData.specializations;
      picked.other_major_courses = domainData.other_major_courses;
      picked.academic_structure = domainData.academic_structure;
    }
    picked.academic_year = domainData.academic_year;
    return picked;
  } else if (domain === "fees") {
    const picked: Record<string, unknown> = {};
    if (subtopics.includes("tuition")) picked.tuition_fees = domainData.tuition_fees;
    if (subtopics.includes("other_fees")) picked.other_fee_components = domainData.other_fee_components;
    if (subtopics.includes("hostel")) picked.hostel_and_mess_fees = domainData.hostel_and_mess_fees;
    if (subtopics.includes("scholarships")) picked.scholarships_and_concessions = domainData.scholarships_and_concessions;
    if (subtopics.includes("payment")) picked.payment_information = domainData.payment_information;
    if (Object.keys(picked).length === 0) {
      picked.tuition_fees = domainData.tuition_fees;
      picked.other_fee_components = domainData.other_fee_components;
      picked.hostel_and_mess_fees = domainData.hostel_and_mess_fees;
      picked.scholarships_and_concessions = domainData.scholarships_and_concessions;
      picked.payment_information = domainData.payment_information;
    }
    picked.academic_year = domainData.academic_year;
    return picked;
  } else if (domain === "internships") {
    const picked: Record<string, unknown> = {};
    if (subtopics.includes("opportunities")) picked.internship_opportunities = domainData.internship_opportunities;
    if (subtopics.includes("process")) picked.internship_process = domainData.internship_process;
    if (subtopics.includes("industry")) picked.industry_connections = domainData.industry_connections;
    if (subtopics.includes("training")) picked.training_and_skill_development = domainData.training_and_skill_development;
    if (subtopics.includes("prepare")) picked.preparation_tips = domainData.preparation_tips;
    if (Object.keys(picked).length === 0) {
      picked.internship_opportunities = domainData.internship_opportunities;
      picked.internship_process = domainData.internship_process;
      picked.industry_connections = domainData.industry_connections;
      picked.training_and_skill_development = domainData.training_and_skill_development;
      picked.preparation_tips = domainData.preparation_tips;
    }
    picked.academic_year = domainData.academic_year;
    return picked;
  } else if (domain === "placements") {
    const picked: Record<string, unknown> = {};
    if (subtopics.includes("packages")) picked.placement_statistics = domainData.placement_statistics;
    if (subtopics.includes("recruiters")) picked.verified_recruiters = domainData.verified_recruiters;
    if (subtopics.includes("process")) picked.placement_process = domainData.placement_process;
    if (subtopics.includes("training")) picked.placement_training = domainData.placement_training;
    if (subtopics.includes("career")) picked.career_development_services = domainData.career_development_services;
    if (Object.keys(picked).length === 0) {
      picked.placement_statistics = domainData.placement_statistics;
      picked.verified_recruiters = domainData.verified_recruiters;
      picked.placement_process = domainData.placement_process;
      picked.placement_training = domainData.placement_training;
      picked.career_development_services = domainData.career_development_services;
    }
    picked.academic_year = domainData.academic_year;
    return picked;
  }
  return domainData;
}

function buildKnowledgeBaseAnswer(
  college: CollegeProfile,
  domain: string,
  domainData: DomainPayload | undefined,
  subtopics: string[]
): string {
  const shortName = college.short_name;
  const isSimple = subtopics.includes("simple");

  if (domain === "overview" || !domainData) {
    if (subtopics.includes("website")) return `${shortName}: ${college.official_website}`;
    if (subtopics.includes("location")) return `${college.name} is located in ${college.location}.`;
    if (subtopics.includes("established")) return `${college.name} was established in ${college.established}.`;
    if (subtopics.includes("accreditation")) return `${college.name}: ${college.accreditation}.`;
    return [
      `**${college.name}** (${college.location})`,
      college.overview,
    ].join("\n\n");
  }

  const academicYear = domainData.academic_year || "2024-25 / 2025-26 Reference";

  if (domain === "admissions") {
    if (isSimple) {
      return [
        `Here is the **${shortName}** admission process explained simply (${academicYear}):`,
        "",
        `- **Who can apply:** ${String(domainData.eligibility_criteria)}`,
        `- **Which exam to take:** ${Array.isArray(domainData.entrance_exams) ? domainData.entrance_exams.slice(0, 3).join(", ") : String(domainData.entrance_exams)}`,
        `- **How admission happens:** ${String(domainData.counselling_process)}`,
        `- **Key documents to keep ready:** ${Array.isArray(domainData.required_documents) ? domainData.required_documents.slice(0, 5).join(", ") : String(domainData.required_documents)}`,
      ].join("\n");
    }

    const sections = [`### ${shortName} — Admissions (${academicYear})`];
    const hasAdmissionSubtopic =
      subtopics.includes("documents") ||
      subtopics.includes("eligibility") ||
      subtopics.includes("exams") ||
      subtopics.includes("process") ||
      subtopics.includes("counselling");

    if (hasAdmissionSubtopic) {
      if (subtopics.includes("eligibility")) {
        sections.push(`**Eligibility Criteria:**\n${String(domainData.eligibility_criteria)}`);
      }
      if (subtopics.includes("exams")) {
        sections.push(`**Accepted Entrance Exams:**\n${formatList(domainData.entrance_exams)}`);
      }
      if (subtopics.includes("process")) {
        sections.push(`**Admission Process:**\n${formatList(domainData.admission_process_steps)}`);
      }
      if (subtopics.includes("counselling")) {
        sections.push(`**Counselling & Seat Allotment:**\n${String(domainData.counselling_process)}`);
      }
      if (subtopics.includes("documents")) {
        sections.push(`**Required Documents:**\n${formatList(domainData.required_documents)}`);
      }
    } else {
      sections.push(`**Eligibility Criteria:**\n${String(domainData.eligibility_criteria)}`);
      sections.push(`**Accepted Entrance Exams:**\n${formatList(domainData.entrance_exams)}`);
      sections.push(`**Admission Process:**\n${formatList(domainData.admission_process_steps)}`);
      sections.push(`**Counselling Process:**\n${String(domainData.counselling_process)}`);
      sections.push(`**Required Documents:**\n${formatList(domainData.required_documents)}`);
    }
    return sections.join("\n\n");
  }

  if (domain === "courses") {
    if (isSimple) {
      return [
        `**${shortName} Courses in Simple Terms (${academicYear}):**`,
        "",
        `- **B.Tech Duration:** ${String(domainData.course_duration)}`,
        `- **Popular B.Tech Branches:** ${Array.isArray(domainData.btech_branches) ? domainData.btech_branches.slice(0, 6).join(", ") : String(domainData.btech_branches)}`,
        `- **Specializations & Flexibility:** ${String(domainData.specializations)}`,
        `- **Other Programs:** ${Array.isArray(domainData.other_major_courses) ? String(domainData.other_major_courses[0]) : String(domainData.other_major_courses)}`,
      ].join("\n");
    }

    const sections = [`### ${shortName} — Courses (${academicYear})`];
    const hasCourseSubtopic =
      subtopics.includes("branches") ||
      subtopics.includes("specializations") ||
      subtopics.includes("duration") ||
      subtopics.includes("other_courses") ||
      subtopics.includes("structure");

    if (hasCourseSubtopic) {
      if (subtopics.includes("duration")) {
        sections.push(`**Course Duration:** ${String(domainData.course_duration)}`);
      }
      if (subtopics.includes("branches")) {
        sections.push(`**B.Tech Branches Offered:**\n${formatList(domainData.btech_branches)}`);
      }
      if (subtopics.includes("specializations")) {
        sections.push(`**Specializations & Electives:**\n${String(domainData.specializations)}`);
      }
      if (subtopics.includes("other_courses")) {
        sections.push(`**Other Major Academic Programs:**\n${formatList(domainData.other_major_courses)}`);
      }
      if (subtopics.includes("structure")) {
        sections.push(`**Academic Structure:** ${String(domainData.academic_structure)}`);
      }
    } else {
      sections.push(`**Course Duration:** ${String(domainData.course_duration)}`);
      sections.push(`**B.Tech Branches Offered:**\n${formatList(domainData.btech_branches)}`);
      sections.push(`**Specializations & Electives:**\n${String(domainData.specializations)}`);
      sections.push(`**Other Major Academic Programs:**\n${formatList(domainData.other_major_courses)}`);
      sections.push(`**Academic Structure:** ${String(domainData.academic_structure)}`);
    }
    return sections.join("\n\n");
  }

  if (domain === "fees") {
    if (isSimple) {
      return [
        `**${shortName} Fees & Scholarships in Simple Words (${academicYear}):**`,
        "",
        `- **Tuition Fees:** ${String(domainData.tuition_fees)}`,
        `- **Hostel & Mess:** ${String(domainData.hostel_and_mess_fees)}`,
        `- **Scholarships / Waivers:** ${String(domainData.scholarships_and_concessions)}`,
      ].join("\n");
    }

    const sections = [`### ${shortName} — Fees (${academicYear})`];
    const hasFeeSubtopic =
      subtopics.includes("tuition") ||
      subtopics.includes("other_fees") ||
      subtopics.includes("payment") ||
      subtopics.includes("scholarships") ||
      subtopics.includes("hostel");

    if (hasFeeSubtopic) {
      if (subtopics.includes("tuition")) {
        sections.push(`**Tuition Fees:**\n${String(domainData.tuition_fees)}`);
      }
      if (subtopics.includes("other_fees")) {
        sections.push(`**Other Fee Components:**\n${String(domainData.other_fee_components)}`);
      }
      if (subtopics.includes("hostel")) {
        sections.push(`**Hostel & Mess Fees:**\n${String(domainData.hostel_and_mess_fees)}`);
      }
      if (subtopics.includes("scholarships")) {
        sections.push(`**Scholarships & Fee Concessions:**\n${String(domainData.scholarships_and_concessions)}`);
      }
      if (subtopics.includes("payment")) {
        sections.push(`**Payment Information:**\n${String(domainData.payment_information)}`);
      }
    } else {
      sections.push(`**Tuition Fees:**\n${String(domainData.tuition_fees)}`);
      sections.push(`**Other Fee Components:**\n${String(domainData.other_fee_components)}`);
      sections.push(`**Hostel & Mess Fees:**\n${String(domainData.hostel_and_mess_fees)}`);
      sections.push(`**Scholarships & Fee Concessions:**\n${String(domainData.scholarships_and_concessions)}`);
      sections.push(`**Payment Information:**\n${String(domainData.payment_information)}`);
    }
    return sections.join("\n\n");
  }

  if (domain === "internships") {
    if (isSimple) {
      return [
        `**${shortName} Internships Explained Simply (${academicYear}):**`,
        "",
        `- **Available Opportunities:** ${String(domainData.internship_opportunities)}`,
        `- **How It Works:** ${String(domainData.internship_process)}`,
        `- **How to Prepare:** ${String(domainData.preparation_tips)}`,
      ].join("\n");
    }

    const sections = [`### ${shortName} — Internships (${academicYear})`];
    const hasSpecificInternSub =
      subtopics.includes("opportunities") ||
      subtopics.includes("process") ||
      subtopics.includes("industry") ||
      subtopics.includes("training") ||
      subtopics.includes("prepare");

    if (hasSpecificInternSub) {
      if (subtopics.includes("opportunities")) {
        sections.push(
          `**Internship Opportunities${subtopics.includes("cse_focus") ? " (including CSE & Tech)" : ""}:**\n${String(domainData.internship_opportunities)}`
        );
      }
      if (subtopics.includes("process")) {
        sections.push(`**Internship Process:**\n${String(domainData.internship_process)}`);
      }
      if (subtopics.includes("industry")) {
        sections.push(`**Industry Connections:**\n${String(domainData.industry_connections)}`);
      }
      if (subtopics.includes("training")) {
        sections.push(`**Training & Skill Development:**\n${String(domainData.training_and_skill_development)}`);
      }
      if (subtopics.includes("prepare")) {
        sections.push(`**How Students Should Prepare:**\n${String(domainData.preparation_tips)}`);
      }
    } else {
      sections.push(
        `**Internship Opportunities${subtopics.includes("cse_focus") ? " (including CSE & Tech)" : ""}:**\n${String(domainData.internship_opportunities)}`
      );
      sections.push(`**Internship Process:**\n${String(domainData.internship_process)}`);
      sections.push(`**Industry Connections:**\n${String(domainData.industry_connections)}`);
      sections.push(`**Training & Skill Development:**\n${String(domainData.training_and_skill_development)}`);
      sections.push(`**Preparation Guidance:**\n${String(domainData.preparation_tips)}`);
    }
    return sections.join("\n\n");
  }

  if (domain === "placements") {
    if (isSimple) {
      return [
        `**${shortName} Placements Explained Simply (${academicYear}):**`,
        "",
        `- **Package Overview:** ${String(domainData.placement_statistics)}`,
        `- **Verified Recruiters:** ${Array.isArray(domainData.verified_recruiters) ? domainData.verified_recruiters.slice(0, 6).join(", ") : String(domainData.verified_recruiters)}`,
        `- **Training & Support:** ${String(domainData.placement_training)}`,
      ].join("\n");
    }

    const sections = [`### ${shortName} — Placements (${academicYear})`];
    const hasPlacementSubtopic =
      subtopics.includes("recruiters") ||
      subtopics.includes("packages") ||
      subtopics.includes("process") ||
      subtopics.includes("training") ||
      subtopics.includes("career");

    if (hasPlacementSubtopic) {
      if (subtopics.includes("packages")) {
        sections.push(`**Placement Statistics & Packages:**\n${String(domainData.placement_statistics)}`);
      }
      if (subtopics.includes("recruiters")) {
        sections.push(`**Verified Recruiting Companies:**\n${formatList(domainData.verified_recruiters)}`);
      }
      if (subtopics.includes("process")) {
        sections.push(`**Placement Process:**\n${String(domainData.placement_process)}`);
      }
      if (subtopics.includes("training")) {
        sections.push(`**Placement Training:**\n${String(domainData.placement_training)}`);
      }
      if (subtopics.includes("career")) {
        sections.push(`**Career Development Services:**\n${String(domainData.career_development_services)}`);
      }
    } else {
      sections.push(`**Placement Statistics & Packages:**\n${String(domainData.placement_statistics)}`);
      sections.push(`**Verified Recruiting Companies:**\n${formatList(domainData.verified_recruiters)}`);
      sections.push(`**Placement Process:**\n${String(domainData.placement_process)}`);
      sections.push(`**Placement Training:**\n${String(domainData.placement_training)}`);
      sections.push(`**Career Development Services:**\n${String(domainData.career_development_services)}`);
    }
    return sections.join("\n\n");
  }

  return domainData.summary;
}

async function tryGeminiAnswer(
  college: CollegeProfile,
  domain: string,
  domainData: DomainPayload | undefined,
  subtopics: string[],
  question: string,
  history: ChatMessage[]
): Promise<string | null> {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });

    const recentHistory = history
      .slice(-6)
      .map((m) => `${m.role.toUpperCase()}: ${m.content || m.message || ""}`)
      .join("\n");

    const filteredData = selectRequestedDomainPayload(domain, domainData, subtopics);

    const prompt = [
      `You are CollegeMate Assistant answering a student's question strictly about ${college.name} (${college.short_name}).`,
      "Rules:",
      "1. Answer ONLY what the user specifically asked for. Do NOT include any extra sections, notes, or details that were not asked.",
      "2. Use ONLY the verified college data provided below. Never mix information from any other college.",
      "3. Never invent fees, placement packages, recruiters, cutoffs, or courses not present in the context.",
      "4. Never reply with 'visit the official website' as a substitute for answering—explain the requested details directly.",
      "5. Write concisely and clearly.",
      "",
      `Verified Requested Context:\n${JSON.stringify({ college_name: college.name, domain, details: filteredData }, null, 2)}`,
      "",
      `Recent Conversation:\n${recentHistory || "None"}`,
      "",
      `Student Question: ${question}`,
    ].join("\n");

    const response = await Promise.race([
      ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
        },
      }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 8000)),
    ]);

    return response && response.text ? response.text.trim() : null;
  } catch {
    return null;
  }
}

function listProjectFiles(dir: string, root: string): Array<{ path: string; bytes: number }> {
  const results: Array<{ path: string; bytes: number }> = [];
  if (!fs.existsSync(dir)) return results;

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "__pycache__" || entry.name === ".venv" || entry.name.endsWith(".pyc")) {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listProjectFiles(full, root));
    } else {
      const stat = fs.statSync(full);
      results.push({
        path: path.relative(root, full).replace(/\\/g, "/"),
        bytes: stat.size,
      });
    }
  }
  return results.sort((a, b) => a.path.localeCompare(b.path));
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (_req, res) => {
    const kb = loadKnowledgeBase();
    res.json({
      status: "ok",
      service: "CollegeMate Assistant Backend",
      colleges_loaded: kb.colleges.length,
      domains_per_college: DOMAINS.length,
      gemini_configured: Boolean(
        process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== "MY_GEMINI_API_KEY"
      ),
      zip_ready: fs.existsSync(ZIP_PATH),
    });
  });

  app.get("/api/colleges", (_req, res) => {
    const kb = loadKnowledgeBase();
    res.json({ colleges: kb.colleges, count: kb.colleges.length });
  });

  app.get("/api/domains", (_req, res) => {
    res.json({ domains: DOMAINS, count: DOMAINS.length });
  });

  app.get("/api/college-info/:college_id", (req, res) => {
    const kb = loadKnowledgeBase();
    const college = kb.colleges.find((c) => c.id === req.params.college_id);
    if (!college) {
      res.status(404).json({ error: `College '${req.params.college_id}' not found.` });
      return;
    }
    res.json({
      college,
      domains: kb.information[college.id] || {},
      faqs: kb.faqs[college.id] || [],
    });
  });

  app.get("/api/all-college-info", (_req, res) => {
    const kb = loadKnowledgeBase();
    const items = kb.colleges.map((college) => ({
      college,
      domains: kb.information[college.id] || {},
      faqs: kb.faqs[college.id] || [],
    }));
    res.json({ colleges: items, count: items.length });
  });

  app.post("/api/chat", async (req, res) => {
    const collegeId = String(req.body?.college_id || "all").trim();
    const question = String(req.body?.question || req.body?.message || "").trim();
    const history: ChatMessage[] = Array.isArray(req.body?.conversation_history)
      ? req.body.conversation_history
      : [];

    if (!question) {
      res.status(400).json({ error: "question is required." });
      return;
    }

    const kb = loadKnowledgeBase();
    const { domain, usedFollowUp } = detectDomain(question, history);
    const subtopics = Object.entries(SUBTOPIC_PATTERNS)
      .filter(([, pattern]) => pattern.test(question))
      .map(([key]) => key);

    const qLower = question.toLowerCase();
    const aliasMap: Record<string, string[]> = {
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
    };

    const findMentioned = (text: string): CollegeProfile[] => {
      const lower = text.toLowerCase();
      return kb.colleges.filter((col) => {
        const aliases = aliasMap[col.id] || [col.short_name.toLowerCase().split("(")[0].trim()];
        return aliases.some((alias) =>
          new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(lower)
        );
      });
    };

    const mentionedColleges = findMentioned(question);

    const explicitAllQuery =
      /\b(all\s+(10\s+)?colleges|every\s+college|all\s+universities|across\s+colleges|which\s+colleges|what\s+(are\s+)?(the\s+)?colleges|college\s+names|names\s+of\s+(the\s+)?colleges|list\s+(of\s+)?colleges|compare\s+all|compare\s+colleges|list\s+all\s+colleges)\b/i.test(
        qLower
      );

    let historyCollege: CollegeProfile | undefined;
    if (collegeId === "all" && mentionedColleges.length === 0 && !explicitAllQuery) {
      for (let i = history.length - 1; i >= 0; i--) {
        const hItem = history[i];
        if (hItem.college_id && hItem.college_id !== "all") {
          const foundById = kb.colleges.find((c) => c.id === hItem.college_id);
          if (foundById) {
            historyCollege = foundById;
            break;
          }
        }
        const hText = String(hItem.content || hItem.message || "");
        const hMentioned = findMentioned(hText);
        if (hMentioned.length === 1) {
          historyCollege = hMentioned[0];
          break;
        }
      }
    }

    // Case 1: Explicitly comparing 2+ colleges OR asking across all colleges
    if (mentionedColleges.length >= 2 || (explicitAllQuery && mentionedColleges.length !== 1)) {
      const targetColleges = mentionedColleges.length >= 2 ? mentionedColleges : kb.colleges;

      if (domain === "overview") {
        let overviewLines: string[];
        if (subtopics.includes("location")) {
          overviewLines = [
            "### Locations",
            ...targetColleges.map((col) => `- ${col.name}: ${col.location}`),
          ];
        } else if (subtopics.includes("website")) {
          overviewLines = [
            "### Websites",
            ...targetColleges.map((col) => `- ${col.name}: ${col.official_website}`),
          ];
        } else if (subtopics.includes("established")) {
          overviewLines = [
            "### Established Years",
            ...targetColleges.map((col) => `- ${col.name}: ${col.established}`),
          ];
        } else if (subtopics.includes("accreditation")) {
          overviewLines = [
            "### Accreditation",
            ...targetColleges.map((col) => `- ${col.name}: ${col.accreditation}`),
          ];
        } else {
          overviewLines = [
            "### Colleges",
            ...targetColleges.map((col) => `- ${col.name}`),
          ];
        }
        const label =
          targetColleges.length === kb.colleges.length
            ? "All Colleges"
            : targetColleges.map((c) => c.short_name).join(", ");

        res.json({
          college_id:
            targetColleges.length === kb.colleges.length ? "all" : targetColleges[0].id,
          college_name: label,
          short_name: label,
          domain,
          answer: overviewLines.join("\n"),
          sources: [],
          used_follow_up_context: usedFollowUp,
          mode: "knowledge-base-multi",
          suggested_follow_ups: [],
          suggested_switch_college: null,
        });
        return;
      }

      const domainTitle = domain.charAt(0).toUpperCase() + domain.slice(1);
      const sections: string[] = [
        `### ${domainTitle} Across ${
          targetColleges.length === kb.colleges.length
            ? "All Colleges"
            : `${targetColleges.length} Colleges`
        }`,
      ];

      for (const col of targetColleges) {
        const data = kb.information[col.id]?.[domain] || ({} as DomainPayload);
        const year = data.academic_year || "2024-25 / 2025-26 Reference";
        let detail = "";

        if (domain === "admissions") {
          const exams = Array.isArray(data.entrance_exams)
            ? data.entrance_exams.slice(0, 3).join(", ")
            : "";
          const parts: string[] = [];
          const hasAdmSub =
            subtopics.includes("eligibility") ||
            subtopics.includes("exams") ||
            subtopics.includes("process") ||
            subtopics.includes("counselling") ||
            subtopics.includes("documents");
          if (!hasAdmSub || subtopics.includes("eligibility")) {
            parts.push(`- **Eligibility:** ${String(data.eligibility_criteria || "")}`);
          }
          if (!hasAdmSub || subtopics.includes("exams")) {
            parts.push(`- **Exams:** ${exams}`);
          }
          if (subtopics.includes("process")) {
            const steps = Array.isArray(data.admission_process_steps)
              ? data.admission_process_steps.join("; ")
              : "";
            parts.push(`- **Admission Process:** ${steps}`);
          }
          if (subtopics.includes("counselling")) {
            parts.push(`- **Counselling:** ${String(data.counselling_process || "")}`);
          }
          if (subtopics.includes("documents")) {
            const docs = Array.isArray(data.required_documents) ? data.required_documents.join(", ") : "";
            parts.push(`- **Required Documents:** ${docs}`);
          }
          detail = parts.join("\n");
        } else if (domain === "courses") {
          const branches = Array.isArray(data.btech_branches)
            ? data.btech_branches.slice(0, 6).join(", ")
            : "";
          const parts: string[] = [];
          const hasCourseSub =
            subtopics.includes("duration") ||
            subtopics.includes("branches") ||
            subtopics.includes("specializations") ||
            subtopics.includes("other_courses") ||
            subtopics.includes("structure");
          if (subtopics.includes("duration")) {
            parts.push(`- **Duration:** ${String(data.course_duration || "")}`);
          }
          if (!hasCourseSub || subtopics.includes("branches")) {
            parts.push(`- **B.Tech Branches:** ${branches}`);
          }
          if (subtopics.includes("specializations")) {
            parts.push(`- **Specializations:** ${String(data.specializations || "")}`);
          }
          if (!hasCourseSub || subtopics.includes("other_courses")) {
            const other = Array.isArray(data.other_major_courses) ? data.other_major_courses.join("; ") : "";
            parts.push(`- **Other Programs:** ${other}`);
          }
          if (subtopics.includes("structure")) {
            parts.push(`- **Academic Structure:** ${String(data.academic_structure || "")}`);
          }
          detail = parts.join("\n");
        } else if (domain === "fees") {
          const parts: string[] = [];
          const hasFeeSub =
            subtopics.includes("tuition") ||
            subtopics.includes("other_fees") ||
            subtopics.includes("scholarships") ||
            subtopics.includes("hostel") ||
            subtopics.includes("payment");
          if (!hasFeeSub || subtopics.includes("tuition")) {
            parts.push(`- **Tuition:** ${String(data.tuition_fees || "")}`);
          }
          if (subtopics.includes("other_fees")) {
            parts.push(`- **Other Fees:** ${String(data.other_fee_components || "")}`);
          }
          if (subtopics.includes("hostel")) {
            parts.push(`- **Hostel & Mess:** ${String(data.hostel_and_mess_fees || "")}`);
          }
          if (subtopics.includes("scholarships")) {
            parts.push(`- **Scholarships:** ${String(data.scholarships_and_concessions || "")}`);
          }
          if (subtopics.includes("payment")) {
            parts.push(`- **Payment Info:** ${String(data.payment_information || "")}`);
          }
          detail = parts.join("\n");
        } else if (domain === "internships") {
          const parts: string[] = [];
          const hasIntSub =
            subtopics.includes("opportunities") ||
            subtopics.includes("process") ||
            subtopics.includes("industry") ||
            subtopics.includes("training") ||
            subtopics.includes("prepare");
          if (!hasIntSub || subtopics.includes("opportunities")) {
            parts.push(`- **Opportunities:** ${String(data.internship_opportunities || "")}`);
          }
          if (subtopics.includes("process")) {
            parts.push(`- **Process:** ${String(data.internship_process || "")}`);
          }
          if (subtopics.includes("industry")) {
            parts.push(`- **Industry Connections:** ${String(data.industry_connections || "")}`);
          }
          if (subtopics.includes("training")) {
            parts.push(`- **Training & Skills:** ${String(data.training_and_skill_development || "")}`);
          }
          if (subtopics.includes("prepare")) {
            parts.push(`- **Preparation:** ${String(data.preparation_tips || "")}`);
          }
          detail = parts.join("\n");
        } else if (domain === "placements") {
          const recruiters = Array.isArray(data.verified_recruiters)
            ? data.verified_recruiters.slice(0, 6).join(", ")
            : "";
          const hasPlSub =
            subtopics.includes("packages") ||
            subtopics.includes("recruiters") ||
            subtopics.includes("process") ||
            subtopics.includes("training") ||
            subtopics.includes("career");
          const parts: string[] = [];
          if (!hasPlSub || subtopics.includes("packages")) {
            parts.push(`- **Packages & Stats:** ${String(data.placement_statistics || "")}`);
          }
          if (!hasPlSub || subtopics.includes("recruiters")) {
            parts.push(`- **Verified Recruiters:** ${recruiters}`);
          }
          if (subtopics.includes("process")) {
            parts.push(`- **Placement Process:** ${String(data.placement_process || "")}`);
          }
          if (subtopics.includes("training")) {
            parts.push(`- **Placement Training:** ${String(data.placement_training || "")}`);
          }
          if (subtopics.includes("career")) {
            parts.push(`- **Career Services:** ${String(data.career_development_services || "")}`);
          }
          detail = parts.join("\n");
        }
        sections.push(`**${col.short_name}** (${year})\n${detail}`);
      }

      const label =
        targetColleges.length === kb.colleges.length
          ? "All Colleges"
          : targetColleges.map((c) => c.short_name).join(", ");

      res.json({
        college_id:
          targetColleges.length === kb.colleges.length ? "all" : targetColleges[0].id,
        college_name: label,
        short_name: label,
        domain,
        answer: sections.join("\n\n"),
        sources: targetColleges.slice(0, 3).map((c) => ({
          label: `${c.short_name} Official Portal`,
          url: c.official_website,
          academic_year: "2024-25 / 2025-26 Reference",
        })),
        used_follow_up_context: usedFollowUp,
        mode: "knowledge-base-multi",
        suggested_follow_ups: [
          "Compare fees across all colleges",
          "Compare placements across all colleges",
          "Which colleges accept AP EAPCET?",
        ],
        suggested_switch_college: null,
      });
      return;
    }

    // Case 2: Exactly 1 college named, in follow-up history, or selected in dropdown
    const targetCollege =
      mentionedColleges.length === 1
        ? mentionedColleges[0]
        : historyCollege || kb.colleges.find((c) => c.id === collegeId);

    if (!targetCollege) {
      if (collegeId === "all") {
        res.json({
          college_id: "all",
          college_name: "Select a College",
          short_name: "CollegeMate",
          domain: "overview",
          answer:
            "Please select a college from the dropdown or mention the college name in your question.",
          sources: [],
          used_follow_up_context: false,
          mode: "knowledge-base",
          suggested_follow_ups: [],
          suggested_switch_college: null,
        });
        return;
      }
      res.status(404).json({ error: `Unknown college_id: ${collegeId}` });
      return;
    }

    const collegeDomains = kb.information[targetCollege.id] || {};
    const domainData = domain === "overview" ? undefined : collegeDomains[domain];

    const geminiText = await tryGeminiAnswer(
      targetCollege,
      domain,
      domainData,
      subtopics,
      question,
      history
    );
    const answer =
      geminiText || buildKnowledgeBaseAnswer(targetCollege, domain, domainData, subtopics);

    res.json({
      college_id: targetCollege.id,
      college_name: targetCollege.name,
      short_name: targetCollege.short_name,
      domain,
      answer,
      sources: [
        {
          label: `${targetCollege.short_name} Official Portal`,
          url: domainData?.source_url || targetCollege.official_website,
          academic_year: domainData?.academic_year || "2024-25 / 2025-26 Reference",
        },
      ],
      used_follow_up_context: usedFollowUp,
      mode: geminiText ? "gemini-grounded" : "knowledge-base",
      suggested_follow_ups: (kb.faqs[targetCollege.id] || [])
        .slice(0, 3)
        .map((f) => f.question),
      suggested_switch_college:
        targetCollege.id !== collegeId
          ? {
              id: targetCollege.id,
              name: targetCollege.name,
              short_name: targetCollege.short_name,
            }
          : null,
    });
  });

  app.get("/api/project-files", (_req, res) => {
    const files = listProjectFiles(PROJECT_DIR, PROJECT_DIR);
    res.json({
      root: "CollegeMate",
      file_count: files.length,
      zip_bytes: fs.existsSync(ZIP_PATH) ? fs.statSync(ZIP_PATH).size : 0,
      files,
    });
  });

  app.get("/api/download-zip", (_req, res) => {
    if (!fs.existsSync(ZIP_PATH)) {
      res.status(404).json({ error: "CollegeMate.zip archive was not found." });
      return;
    }
    res.download(ZIP_PATH, "CollegeMate.zip");
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`CollegeMate Assistant running on http://localhost:${PORT}`);
  });
}

startServer();
