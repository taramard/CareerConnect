// db.js (ELSA)
// Creates SQLlite database (DOWNLOAD IT)
// Open the database by selecting schema.sql in SQLlite
// Should be automatically created (If error LET ME KNOW!!)

const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

// Adila - tests set DB_FILE=':memory:' so they never touch the real database.
const DB_FILE = process.env.DB_FILE || path.join(__dirname, 'careerconnect.db');

const SCHEMA_FILE = path.join(__dirname, 'schema.sql');

// Opens/Creates the file
const db = new Database(DB_FILE);
db.pragma('journal_mode = WAL'); 
db.pragma('busy_timeout = 5000'); 
db.pragma('foreign_keys = ON');

// Creates tables if they don't exist yet
db.exec(fs.readFileSync(SCHEMA_FILE, 'utf8'));

// CATEGORY: databases created before the category filter don't have this column yet.
// This adds it without touching any existing users, resumes or jobs.
const jobColumns = db.prepare('PRAGMA table_info(jobs)').all().map(col => col.name);
if (!jobColumns.includes('category')) {
  db.exec('ALTER TABLE jobs ADD COLUMN category TEXT');
}

// Adila - STATUS: databases created before closing postings was added
// don't have this column yet. Defaults every existing job to 'open'.
if (!jobColumns.includes('status')) {
  db.exec("ALTER TABLE jobs ADD COLUMN status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed'))");
}

// Tara - SALARY: databases created before the salary filter don't have these columns yet.
// salary is the text shown on the job card, salary_min/salary_max are yearly numbers for filtering.
if (!jobColumns.includes('salary')) {
  db.exec('ALTER TABLE jobs ADD COLUMN salary TEXT');
}
if (!jobColumns.includes('salary_min')) {
  db.exec('ALTER TABLE jobs ADD COLUMN salary_min INTEGER');
}
if (!jobColumns.includes('salary_max')) {
  db.exec('ALTER TABLE jobs ADD COLUMN salary_max INTEGER');
}

// Elsa - DEADLINE: optional last day to apply 
// Databases created before deadlines existed don't have this column yet
if (!jobColumns.includes('deadline')) {
  db.exec('ALTER TABLE jobs ADD COLUMN deadline TEXT');
}

// Adila - COMPANY_NAME: databases created before the recruiter profile
// page existed don't have this column yet (US-17).
const userColumns = db.prepare('PRAGMA table_info(users)').all().map(col => col.name);
if (!userColumns.includes('company_name')) {
  db.exec('ALTER TABLE users ADD COLUMN company_name TEXT');
}

// Adila - DESCRIPTION: databases created before the "About me" box
// existed don't have this column yet (US-23).
const profileColumns = db.prepare('PRAGMA table_info(profiles)').all().map(col => col.name);
if (!profileColumns.includes('description')) {
  db.exec("ALTER TABLE profiles ADD COLUMN description TEXT NOT NULL DEFAULT ''");
}

// Adila - RESUME_TEXT: databases created before the resume keyword filter
// don't have this column yet (US-26). NULL = text not read yet.
const resumeColumns = db.prepare('PRAGMA table_info(resumes)').all().map(col => col.name);
if (!resumeColumns.includes('resume_text')) {
  db.exec('ALTER TABLE resumes ADD COLUMN resume_text TEXT');
}

// Adila - PHOTO_FILE: databases created before profile pictures existed
// don't have this column yet (US-24). NULL = no picture.
if (!profileColumns.includes('photo_file')) {
  db.exec('ALTER TABLE profiles ADD COLUMN photo_file TEXT');
}

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_jobs_status   ON jobs(status);
  CREATE INDEX IF NOT EXISTS idx_jobs_location ON jobs(location);
  CREATE INDEX IF NOT EXISTS idx_jobs_type     ON jobs(type);
  CREATE INDEX IF NOT EXISTS idx_jobs_posted   ON jobs(posted_at);
`);//added indexes for jobs table to improve search performance

// Turns salary text into yearly numbers for the salary filter.
// Anything without a number: min: null, max: null 
const HOURS_PER_YEAR = 2080;
// Hourly pay: "hour"/"hourly", or h, hr, hrs on their own ("$25/h", "25$/hr", "25 hrs").
// "h" next to other letters ("health") does not count.
const HOURLY_PATTERN = /hour|(?:^|[^a-z])h(?:rs?)?\b/i;
function parseSalary(text) {
  const numbers = (String(text || '').match(/\d[\d,]*(\.\d+)?/g) || [])
    .map(n => Number(n.replace(/,/g, '')));
  if (numbers.length === 0) return { min: null, max: null };

  const perYear = HOURLY_PATTERN.test(text) ? HOURS_PER_YEAR : 1;
  const yearly = numbers.map(n => Math.round(n * perYear));
  return { min: Math.min(...yearly), max: Math.max(...yearly) };
}

// Works out salary_min/salary_max again for every job with salary text, so jobs saved before
// the salary filter existed, or before parseSalary understood a format ("25$/h"), are correct.
const setSalaryRange = db.prepare('UPDATE jobs SET salary_min = ?, salary_max = ? WHERE id = ?');
for (const row of db.prepare('SELECT id, salary, salary_min, salary_max FROM jobs WHERE salary IS NOT NULL').all()) {
  const { min, max } = parseSalary(row.salary);
  if (min !== row.salary_min || max !== row.salary_max) setSalaryRange.run(min, max, row.id);
}

/*
 *  USERS ------------------------------------------------------
 */

// Information is tied to each account (including password)
const userQueries = {
  insert: db.prepare(`
    INSERT INTO users (username, email, password_hash, account_type, company_name)
    VALUES (@username, @email, @passwordHash, @accountType, @companyName)`),
  byEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
  byId: db.prepare('SELECT * FROM users WHERE id = ?'),
  setCompany: db.prepare('UPDATE users SET company_name = ? WHERE id = ?'),
  setUsername: db.prepare('UPDATE users SET username = ? WHERE id = ?')
};

// Public version of user data with no password
// Used for front end information (profile page)
function toPublicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    accountType: row.account_type,
    createdAt: row.created_at,
    companyName: row.company_name // Adila (US-17)
  };
}

// Creates new user during sign up
function createUser({ username, email, passwordHash, accountType, companyName = null }) {
  return userQueries.insert.run({
    username,
    email,
    passwordHash,
    accountType,
    companyName
  }).lastInsertRowid;
}

// Get user information for login
const getUserByEmail = (email) => userQueries.byEmail.get(email);
const getUserById = (id) => userQueries.byId.get(id);

// Adila - saves a recruiter's company name (US-17, 17.3)
function setCompanyName(userId, companyName) {
  userQueries.setCompany.run(companyName || null, userId);
  return getUserById(userId);
}

// saves a recruiter's username (US-17)
function setUsername(userId, username) {
  userQueries.setUsername.run(username, userId);
  return getUserById(userId);
}

/*
*  RESUMES --------------------------------------------------------
*/

// Each user has their resumes attached to their account
// Each resume is stored in a table 
// Each resume information is stored in a row
const resumeQueries = {
  listForUser: db.prepare('SELECT * FROM resumes WHERE user_id = ? ORDER BY uploaded_at, id'),
  countForUser: db.prepare('SELECT COUNT(*) AS n FROM resumes WHERE user_id = ?'),
  getOne: db.prepare('SELECT * FROM resumes WHERE id = ? AND user_id = ?'),
  insert: db.prepare(`
    INSERT INTO resumes (user_id, original_name, stored_name, size, is_default)
    VALUES (@userId, @originalName, @storedName, @size, @isDefault)`),
  rename: db.prepare('UPDATE resumes SET original_name = ? WHERE id = ? AND user_id = ?'),
  clearDefault: db.prepare('UPDATE resumes SET is_default = 0 WHERE user_id = ?'),
  setDefault: db.prepare('UPDATE resumes SET is_default = 1 WHERE id = ? AND user_id = ?'),
  remove: db.prepare('DELETE FROM resumes WHERE id = ? AND user_id = ?')
};

// Converts the resume row from the DB to an OBJ for front
function toResume(row) {
  if (!row) return null;
  return {
    id: row.id,
    originalName: row.original_name,
    storedName: row.stored_name,
    size: row.size,
    isDefault: row.is_default === 1,
    uploadedAt: row.uploaded_at
  };
}

// Returns array of resumes for the user
function listResumes(userId) {
  return resumeQueries.listForUser.all(userId).map(toResume);
} // Default is empty

// Returns a single resume for the user
function getResume(userId, resumeId) {
  return toResume(resumeQueries.getOne.get(resumeId, userId));
} // Default is null

// First resume uploaded becomes the default
const addResume = db.transaction((userId, { originalName, storedName, size }) => {
  const isFirst = resumeQueries.countForUser.get(userId).n === 0;
  const id = resumeQueries.insert.run({ 
    userId, originalName, storedName, size, isDefault: isFirst ? 1 : 0
  }).lastInsertRowid;
  return getResume(userId, id);
});

// Renames resume for display (not original file name)
function renameResume(userId, resumeId, newName) {
  resumeQueries.rename.run(newName, resumeId, userId);
  return getResume(userId, resumeId);
}

// Setting default resume from others
const setDefaultResume = db.transaction((userId, resumeId) => {
  resumeQueries.clearDefault.run(userId);
  resumeQueries.setDefault.run(resumeId, userId);
  return getResume(userId, resumeId);
});

// Deletes resume from database (file is not deleted)
function deleteResume(userId, resumeId) {
  resumeQueries.remove.run(resumeId, userId);
}

/*
*  JOBS --------------------------------------------------------
*/

// Job listings are stored in a table
// Each job has a seperate table for its skill tags
const jobQueries = {
  all: db.prepare('SELECT * FROM jobs'),
  byId: db.prepare('SELECT * FROM jobs WHERE id = ?'),
  allSkills: db.prepare('SELECT job_id, skill FROM job_skills ORDER BY rowid'),
  skillsFor: db.prepare('SELECT skill FROM job_skills WHERE job_id = ? ORDER BY rowid'),
  insert: db.prepare(`
    INSERT INTO jobs (title, company, location, type, category, salary, salary_min, salary_max, description, posted_at, recruiter_id, deadline)
    VALUES (@title, @company, @location, @type, @category, @salary, @salaryMin, @salaryMax, @description,
            COALESCE(@postedAt, date('now')), @recruiterId, @deadline)`),
  insertSkill: db.prepare('INSERT OR IGNORE INTO job_skills (job_id, skill) VALUES (?, ?)'),
  update: db.prepare(`
    UPDATE jobs SET title=@title, company=@company, location=@location,
    type=@type, category=@category, salary=@salary, salary_min=@salaryMin, salary_max=@salaryMax,
    description=@description, deadline=@deadline WHERE id=@id`),
  deleteSkills: db.prepare('DELETE FROM job_skills WHERE job_id = ?'),
  // Adila - jobs created by one specific recruiter, newest first (used by the recruiter dashboard)
  byRecruiter: db.prepare('SELECT * FROM jobs WHERE recruiter_id = ? ORDER BY posted_at DESC, id DESC'),
  closeJob: db.prepare("UPDATE jobs SET status = 'closed' WHERE id = ?"),
};

// Converts jobs in DB to an OBJ for the front end
// Skills are included in the OBJ
function toJob(row, skills) {
  return {
    id: row.id,
    title: row.title,
    company: row.company,
    location: row.location,
    type: row.type,
    category: row.category,
    salary: row.salary,
    salaryMin: row.salary_min,
    salaryMax: row.salary_max,
    description: row.description,
    postedAt: row.posted_at,
    recruiterId: row.recruiter_id,
    status: row.status, // Adila - so the frontend can tell open from closed (US-05, 5.5)
    deadline: row.deadline, // Elsa - last day to apply for notifications 
    skills
  };
}

// Returns all the jobs in the DB
// Skills are included
function getAllJobs() {
  const skillsByJob = new Map();
  for (const { job_id, skill } of jobQueries.allSkills.all()) {
    if (!skillsByJob.has(job_id)) skillsByJob.set(job_id, []);
    skillsByJob.get(job_id).push(skill);
  }
  return jobQueries.all.all().map(row => toJob(row, skillsByJob.get(row.id) || []));
}

// Returns a job by its ID, for searching
function getJobById(id) {
  const row = jobQueries.byId.get(id);
  if (!row) return null;
  return toJob(row, jobQueries.skillsFor.all(id).map(r => r.skill));
}

// Adila - returns only the jobs posted by one recruiter (used by the recruiter dashboard, US-16)
function getJobsByRecruiter(recruiterId) {
  return jobQueries.byRecruiter.all(recruiterId).map(row => toJob(row, jobQueries.skillsFor.all(row.id).map(r => r.skill)));
}

// Creates a new job listing in the DB
// NOTE: can be modified if the job.js changes <---- FOR AMREEN
const createJob = db.transaction((job) => {
  const salaryRange = parseSalary(job.salary);
  const id = jobQueries.insert.run({
    title: job.title,
    company: job.company,
    location: job.location,
    type: job.type ?? null,
    category: job.category ?? null,
    salary: job.salary ?? null,
    salaryMin: salaryRange.min,
    salaryMax: salaryRange.max,
    description: job.description ?? null,
    postedAt: job.postedAt ?? null,
    recruiterId: job.recruiterId ?? null,
    deadline: job.deadline || null // Elsa - last day to apply, notifications
  }).lastInsertRowid;
  for (const skill of job.skills || []) {
    jobQueries.insertSkill.run(id, String(skill).trim());
  }
  return getJobById(id);
});

// Adila - updates an existing job posting. Ownership is checked in the
// route (jobSearch.js) before this is ever called (US-05, 5.2b).
const updateJob = db.transaction((id, job) => {
  const salaryRange = parseSalary(job.salary);
  jobQueries.update.run({
    id,
    title: job.title,
    company: job.company,
    location: job.location,
    type: job.type ?? null,
    category: job.category ?? null,
    salary: job.salary ?? null,
    salaryMin: salaryRange.min,
    salaryMax: salaryRange.max,
    description: job.description ?? null,
    deadline: job.deadline || null // Elsa - last day to apply, notifications
  });
  if (job.skills) {
    jobQueries.deleteSkills.run(id);
    for (const skill of job.skills) {
      jobQueries.insertSkill.run(id, String(skill).trim());
    }
  }
  return getJobById(id);
});

// Adila - closes a job posting (sets status to 'closed'). Ownership is checked in the route before this is called (US-05, 5.2c).
function closeJob(id) {
  jobQueries.closeJob.run(id);
  return getJobById(id);
}

// Reopens a closed job listing (sets status back to 'open')
const reopenJobQuery = db.prepare("UPDATE jobs SET status = 'open' WHERE id = ?");
function reopenJob(id) {
  reopenJobQuery.run(id);
  return getJobById(id);
}

// IMPORTANT!!!!!
// Exports the database and functions so other files can use them
// Tara (US-12, moved here for US-20): today's date (Year-Month-Day) in the server's own time zone.
// toISOString() and SQLite's date('now') give the UTC date, which in Montreal is already
// tomorrow after 7 or 8 pm (used for job deadlines and for the date an application is sent).
function localToday() {
  const now = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

module.exports = {
  db, localToday,
  // users
  createUser, getUserByEmail, getUserById, toPublicUser, setCompanyName, setUsername,
  // resumes
  listResumes, getResume, addResume, renameResume, setDefaultResume, deleteResume,
  // jobs
  getAllJobs, getJobById, createJob, updateJob, closeJob, reopenJob, getJobsByRecruiter,
  parseSalary, HOURS_PER_YEAR
};
