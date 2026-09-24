CareerConnect
SOEN 341 – Software Process | Team Project | Fall 2026
Project Description
CareerConnect is a web-based platform designed to help job seekers manage their job search activities. The system allows users to create profiles, upload and manage resumes, search for job opportunities, track submitted applications, and follow the progress of their application process. The platform centralizes job-search activities and helps users stay organized throughout their career development journey.

Primary Users: Job Seekers and Recruiters

Identified Problem
Job seekers often struggle to keep track of the many job applications they submit across different platforms — losing track of application statuses, deadlines, and follow-ups. Recruiters, on the other hand, lack a streamlined way to post jobs and manage incoming applications. There is no single, centralized tool that serves both sides of the hiring process in an organized, user-friendly way.
Proposed Solution

CareerConnect addresses this by providing:
A unified dashboard where job seekers can track every application's status (Applied, Interview, Offered, Rejected) in one place.
Resume upload and profile management so users don't need to re-enter information for each application.

Job posting and applicant management tools for recruiters.
Search and filtering so job seekers can quickly find relevant postings.
Notifications/reminders so deadlines aren't missed.
AI-assisted features (e.g., resume feedback / job-matching suggestions) to give users a competitive edge.

Proposed Features
User registration, authentication, and profile management
Resume upload and management
Job posting management (recruiters)
Job search and filtering
Job application submission
Application status tracking (Applied, Interview, Offered, Rejected)
Application history dashboard
Notifications and reminders for deadlines
Saved jobs / favourites
AI-assisted resume feedback / job-matching suggestions
Site Structure
Page
Description
Redirects To
Introduction
Landing page with imagery, mission summary, and login/sign-up bar.
Login, Sign-up
Login
Sign in with username/email and password; forgot-password option; back button.
Introduction, Sign-up, Main
Sign-up
Create an account with email, password + confirmation, and account type (Recruiter or Applicant).
Introduction, Login, Main
Main
Differs by role — Recruiters see applications to their postings; Applicants see a tracker of jobs applied to. Top bar has search, profile, history, and sign-out.
Profile, Search, History Dashboard, Introduction
Profile
Public personal information and resume.
—
Search
Search bar and modal for job listings or candidate skills.
—
Search Results
Displays filtered/keyword results for selection.
—
Application Modal
Submit an application to a job posting.
—
Job Posting Modal
Recruiter tool to create/edit a job posting.
—
History Dashboard
Summary of user activity: applications, interacted postings, viewed resumes.
—

Team Members
Name
Student ID
Email
Tara Mardasi
40229710
t_mardas@live.concordia.ca
Amreen Ashraf
40320541
a_amreen@live.concordia.ca
Donya Yahyapoor
40302611
d_yahyap@live.concordia.ca
Elsa Lauzon
40300684
la_el@live.concordia.ca
Adila Bugra
40319763
a_bugr@live.concordia.ca

Team Process
Weekly meetings: Mondays, 2:00 PM – 3:00 PM
Group task ownership:
Task
Owner
Details
GitHub Setup & Initialization
Tara
Creates repository, adds members, sets up starting folder separation.
README File
Donya
Project description, problems & solutions, features, instructions, team members.
Sprint Planning
Amreen
Excel sheet with backlog, priorities, risks, effort estimation, team capacity.
Team Process Definition
Adila
Defines workflow: branching, code review, definitions of "ready" and "done."
Meeting Minutes
Elsa
Tracks meeting agendas, attendance, decisions, and action items.

Individual responsibilities (each member):
Maintain a personal AI Usage Log
Contribute to generating 10 user stories
Present a code demonstration of two basic features (User Login and User Profile Management or Resume Upload)
Contribute to writing/tagging user stories and task breakdowns as GitHub issues
Technologies
Frontend: [e.g., React]
Backend: [e.g., Node.js / Express]
Database: [e.g., MongoDB / PostgreSQL]
AI/ML: [e.g., OpenAI API]
Version Control: Git & GitHub
Project Management: GitHub Projects / Issues
Codebase Layout
public/
├── css/
│   └── styles.css
├── fonts/
│   └── fonts.css
├── images/
├── scripts/
└── index.html        # Main page
    ├── Sign in
    ├── Register
    ├── Job seeker or recruiter?
    ├── Job seeker Profile
    └── Recruiter Profile
Setup Instructions
Clone the repository:
git clone <your-repo-url>
cd careerconnect

Install dependencies:
# Backend
cd backend
npm install

# Frontend
cd ../frontend
npm install

Configure environment variables:
Create a .env file based on .env.example
Add database connection string, API keys (including any AI API key), etc.
Run the application:
# Backend
npm run dev

# Frontend
npm start

Open http://localhost:3000 in your browser.
GitHub Repository
https://github.com/taramard/CareerConnect
