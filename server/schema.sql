
-- schema.sql (Elsa)
-- Database for Users, Jobs, Resumes, and Keywords

PRAGMA foreign_keys = ON;

-- Users
-- Each user has their information tied to their account
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT    NOT NULL,
  email         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT    NOT NULL, -- Stores hash password ONLY
  account_type  TEXT    NOT NULL CHECK (account_type IN ('jobseeker', 'recruiter')),
  created_at    TEXT    NOT NULL DEFAULT (datetime('now')),
  company_name  TEXT -- Adila (US-17): recruiter's company, unused for jobseekers
);

-- Resumes
-- Each user is tied to their resumes
-- The following information is stored for each
CREATE TABLE IF NOT EXISTS resumes (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  original_name TEXT    NOT NULL, -- Original name of file
  stored_name   TEXT    NOT NULL UNIQUE, -- New Name of file
  size          INTEGER NOT NULL,
  resume_text   TEXT, -- Adila (US-26): text inside the file, for the keyword filter (NULL = not read yet)
  is_default    INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
  uploaded_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_resumes_user ON resumes(user_id);

-- Jobs
-- for each job card
CREATE TABLE IF NOT EXISTS jobs (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  title        TEXT    NOT NULL,
  company      TEXT    NOT NULL,
  location     TEXT    NOT NULL,
  type         TEXT, -- Chosen type
  category     TEXT, -- Field of work (Technology, Design, ...)
  salary       TEXT, -- Shown as typed ("$55,000 - $65,000", "$25/hour")
  salary_min   INTEGER, -- Yearly, worked out from salary (used by the salary filter)
  salary_max   INTEGER, -- Yearly, worked out from salary (used by the salary filter)
  description  TEXT,
  deadline     TEXT, -- Elsa - last day to apply for notifications
  posted_at    TEXT    NOT NULL DEFAULT (date('now')), -- Year-Month-Day
  recruiter_id INTEGER REFERENCES users(id) ON DELETE SET NULL, -- SAVES RECRUITER ID!!!
  status       TEXT    NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')) -- Adila, job status
);

-- Job Skills
-- The skill tags for each job card
CREATE TABLE IF NOT EXISTS job_skills (
  job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  skill  TEXT    NOT NULL,
  PRIMARY KEY (job_id, skill)
);

-- Applications
-- Each application is tied to a job and a user
CREATE TABLE IF NOT EXISTS applications (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id      INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE, -- job posting
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, -- the job seeker
  resume_name TEXT    NOT NULL, -- Orginial name of resume file
  resume_file TEXT    NOT NULL, -- Resume for Recruiter
  status      TEXT    NOT NULL DEFAULT 'Applied'
              CHECK (status IN ('Applied', 'Under Review', 'Interview', 'Offered', 'Rejected')),
  applied_at  TEXT    NOT NULL DEFAULT (date('now')), -- year month day
  UNIQUE (job_id, user_id) -- Only apply once toa job
);

-- Application status history (Tara, US-20) - one row each time a recruiter changes
-- an application's status, so job seekers can see what happened and when.
-- The first "Applied" step is not stored here: it is the application's applied_at.
CREATE TABLE IF NOT EXISTS application_status_history (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  application_id INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  status         TEXT    NOT NULL,
  changed_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) -- UTC
);
CREATE INDEX IF NOT EXISTS idx_status_history_app ON application_status_history(application_id);

-- Profiles (Donya)
-- One profile per user. Email is NOT stored here: it lives in users,
-- so it can't get out of sync. Location is saved as "City, Province".
CREATE TABLE IF NOT EXISTS profiles (
  user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  full_name  TEXT    NOT NULL DEFAULT '',
  location   TEXT    NOT NULL DEFAULT '',
  phone      TEXT    NOT NULL DEFAULT '',
  linkedin   TEXT    NOT NULL DEFAULT '',
  visibility TEXT    NOT NULL DEFAULT 'employers'
             CHECK (visibility IN ('employers', 'applied', 'hidden')),
  description TEXT   NOT NULL DEFAULT '', -- Adila (US-23): "About me", up to 500 characters
  photo_file TEXT -- Adila (US-24): name of the profile picture file in server/uploads (NULL = no picture)
);

-- Saved jobs
-- job seekers bookmark a job with the Save button on its page.
-- Used to send "deadline coming up" reminders.
CREATE TABLE IF NOT EXISTS saved_jobs (
  user_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_id   INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  saved_at TEXT    NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, job_id) -- can only save the same job once
);

-- Notifications
-- one row per notification shown on the Notifications tab.
-- Job seekers: status_update, interview, deadline
-- Recruiters:  new_applicant, expiring
CREATE TABLE IF NOT EXISTS notifications (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, -- who receives it
  type       TEXT    NOT NULL CHECK (type IN ('status_update', 'interview', 'deadline', 'new_applicant', 'expiring')),
  message    TEXT    NOT NULL,
  job_id     INTEGER REFERENCES jobs(id) ON DELETE CASCADE,
  is_read    INTEGER NOT NULL DEFAULT 0, -- 0 = new, 1 = seen
  created_at TEXT    NOT NULL DEFAULT (datetime('now')) -- Year-Month-Day Hour:min:sec
);

-- Invitations (Adila, US-25)
-- a recruiter invites a job seeker to interview for one of their jobs.
-- The job seeker answers from the Notifications tab (pending -> accepted / declined).
CREATE TABLE IF NOT EXISTS invitations (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id       INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, -- the invited job seeker
  recruiter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status       TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at   TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE (job_id, user_id) -- invited only once per job
);

-- Job preferences
-- Answers from the preference quiz, used for AI job recommendations
-- One row per job seeker, each list is saved as JSON
CREATE TABLE IF NOT EXISTS job_preferences (
  user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  titles     TEXT    NOT NULL DEFAULT '[]', -- Preferred job titles
  locations  TEXT    NOT NULL DEFAULT '[]', -- Cities or remote work
  job_types  TEXT    NOT NULL DEFAULT '[]', -- full time, intern... etc
  updated_at TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- Revoked login tokens (US-02)
-- Stores token IDs, not the actual JWTs, so logged-out sessions
-- cannot continue using their tokens.
CREATE TABLE IF NOT EXISTS revoked_tokens (
  token_id   TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);
