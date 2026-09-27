# CareerConnect

**SOEN 341 – Software Process | Team Project | Fall 2026**

## Project Description

CareerConnect is a web-based platform designed to help job seekers manage and organize their job search activities. The system allows users to create profiles, upload and manage resumes, search for job opportunities, submit applications, and track the progress of their applications.

The platform centralizes job-search activities in one place, helping users stay organized throughout their career development journey. CareerConnect also provides tools for recruiters to create job postings and manage applications from potential candidates.

**Primary Users:** Job Seekers and Recruiters

---

## Identified Problem

Job seekers often struggle to keep track of the many job applications they submit across different platforms. This can result in losing track of application statuses, deadlines, follow-ups, and application history.

Recruiters, on the other hand, need to manage job postings and applications from potential candidates, which can become difficult when using multiple platforms and tools.

CareerConnect aims to address these challenges by providing a centralized and user-friendly platform that supports both job seekers and recruiters throughout the hiring process.

---

## Proposed Solution

CareerConnect provides a centralized platform that allows job seekers and recruiters to manage their respective activities throughout the hiring process.

The platform will provide:

- A unified dashboard where job seekers can track their application statuses, such as **Applied, Interview, Offered, and Rejected**.
- Resume upload and profile management so users can maintain their information in one place.
- Job posting and applicant management tools for recruiters.
- Search and filtering functionality to help job seekers find relevant job opportunities.
- Notifications and reminders to help users keep track of application deadlines and updates.
- AI-assisted features, such as resume feedback and job-matching suggestions, to support users during their job search.

---

## Proposed Features

- User registration and authentication
- User profile management
- Resume upload and management
- Job posting management for recruiters
- Job search and filtering
- Job application submission
- Application status tracking:
  - Applied
  - Interview
  - Offered
  - Rejected
- Application history dashboard
- Notifications and reminders for deadlines
- Saved jobs / favourites
- AI-assisted resume feedback
- AI-assisted job-matching suggestions

---

## Team Members

| Name | Student ID | Email |
|---|---:|---|
| Tara Mardasi | 40229710 | t_mardas@live.concordia.ca |
| Amreen Ashraf | 40320541 | a_amreen@live.concordia.ca |
| Donya Yahyapoor | 40302611 | d_yahyap@live.concordia.ca |
| Elsa Lauzon | 40300684 | la_el@live.concordia.ca |
| Adila Bugra | 40319763 | a_bugr@live.concordia.ca |

---

## Technologies

- **HTML5** – Structure and content of the web pages
- **CSS3** – Styling, layout, and visual design
- **JavaScript** – Interactivity and client-side functionality
- **Git & GitHub** – Version control and collaboration

---

## Setup Instructions

### 1. Clone the Repository

```bash
git clone <your-repo-url>
cd careerconnect
```

### 2. Install Dependencies

```bash
cd server
npm install
```
*(only needed if `node_modules` isn't there yet)*

### 3. Project Structure

```text
CareerConnect/
├── public/
│   ├── css/
│   │   └── styles.css
│   ├── fonts/
│   │   └── fonts.css
│   ├── images/
│   ├── scripts/
│   └── index.html
```

### 4. Run the Application

This project runs across **two terminals**:

**Terminal 1:**
```bash
npm start
```

**Terminal 2** (separate terminal window/tab):
```bash
npm run start:resume
```

Then open your browser and go to:

```
http://localhost:3000
```

---

## GitHub Repository

[CareerConnect GitHub Repository](https://github.com/taramard/CareerConnect)