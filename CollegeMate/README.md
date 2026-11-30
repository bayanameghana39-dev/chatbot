# CollegeMate Assistant

CollegeMate Assistant is a full-stack academic counseling web application and intelligent college information chatbot covering **10 engineering universities/colleges across 5 domains (50 college-specific knowledge sections)**:

- **Admissions** (eligibility, entrance exams, counselling, application steps, required documents)
- **Courses** (B.Tech branches, postgraduate degrees, specializations, duration, curriculum)
- **Fees** (tuition fees, hostel & mess fees, scholarships, fee waivers, payment info)
- **Internships** (internship programs, Practice School / CDC, industry partners, preparation tips)
- **Placements** (placement process, training, verified recruiters, median/highest package statistics)

## Included Colleges (10)

1. Koneru Lakshmaiah Education Foundation (KL University)
2. Indian Institute of Technology Tirupati (IIT Tirupati)
3. Vignan's Foundation for Science, Technology and Research
4. Andhra University College of Engineering
5. GITAM (Deemed to be University)
6. Jawaharlal Nehru Technological University Kakinada (JNTUK)
7. Jawaharlal Nehru Technological University Anantapur (JNTUA)
8. Velagapudi Ramakrishna Siddhartha Engineering College (VRSEC)
9. GMR Institute of Technology (GMRIT)
10. Madanapalle Institute of Technology & Science (MITS)

## Project Structure

```
CollegeMate/
├── frontend/
│   ├── index.html          # Student-friendly web interface
│   ├── style.css           # Light academic styling
│   └── app.js              # Connected frontend API & chat client
├── backend/
│   ├── app.py              # Python Flask API server & static host
│   ├── chatbot.py          # Intent/domain detection, follow-up & answer engine
│   ├── knowledge_base.py   # College-isolated repository layer
│   ├── database.py         # SQLite schema, seeding & parameterized queries
│   ├── requirements.txt    # Python dependencies
│   └── .env.example        # Environment variable template
├── data/
│   ├── colleges.json       # College profiles (10 colleges)
│   ├── college_information.json  # 50 detailed college-domain sections
│   └── college_faqs.json   # College-specific FAQs & suggested questions
├── tests/
│   └── test_api.py         # Automated knowledge base, chatbot & API tests
├── run.bat                 # Windows one-click launcher
├── README.md
└── .gitignore
```

## Quick Start (Windows)

Double-click `run.bat` or run it from Command Prompt:

```bat
run.bat
```

It automatically creates a virtual environment, installs `backend/requirements.txt`, seeds `backend/collegemate.db`, starts the Flask server at `http://127.0.0.1:5000`, and opens the app in your browser.

## Manual Setup (Linux / macOS / Windows)

```bash
cd CollegeMate
python3 -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r backend/requirements.txt
cp backend/.env.example backend/.env
python3 backend/database.py
python3 backend/app.py
```

Open `http://127.0.0.1:5000`.

### Optional Gemini LLM Mode

Add your `GEMINI_API_KEY` inside `backend/.env` to enable natural-language rephrasing via `gemini-4-hydrogen` strictly grounded in the selected college's knowledge base. If `GEMINI_API_KEY` is omitted, CollegeMate answers directly using its built-in SQLite Knowledge Base engine.

## API Endpoints

- `GET /api/health`
- `GET /api/colleges`
- `GET /api/domains`
- `GET /api/college-info/<college_id>`
- `POST /api/chat` (`{ "college_id": "...", "question": "...", "conversation_history": [...] }`)

## Running Automated Tests

```bash
python3 -m unittest discover -s tests -v
```
