// seed.js
// Fills the jobs database with sample listings so the job search has something to find.
// Run from the server folder:   node seed.js
// Safe to run again: jobs that already exist (same title + company) are UPDATED with
// the latest category, salary and description instead of being added twice.

const { db, createJob, parseSalary } = require('./db');

const sampleJobs = [
  { title: 'Junior Web Developer', 
    company: 'Maple Digital', 
    location: 'Montréal, QC', 
    type: 'Full-time', 
    category: 'Technology',
    salary: '$55,000 - $65,000', 
    postedAt: '2026-09-30', 
    skills: ['javascript', 'html', 'css', 'react'],
    description: 'Build and maintain client websites with a small, friendly team. Great first role for recent graduates.\n\nWhat you\'ll do:\n- Turn designs into responsive pages\n- Fix bugs and improve page speed\n- Review code with senior teammates\n\nWhat we\'re looking for:\n- A diploma or degree in computer science or a related field\n- Comfort with HTML, CSS and JavaScript\n- Good communication and a willingness to learn'
  },
  { title: 'Software Engineering Intern', 
    company: 'Nordik Systems', 
    location: 'Montréal, QC', 
    type: 'Internship', 
    category: 'Technology',
    salary: '$25/hour', 
    postedAt: '2026-10-01', 
    skills: ['python', 'git', 'sql'],
    description: 'Work alongside senior engineers on backend services. Winter and summer co-op terms available.\n\nWhat you\'ll do:\n- Write and test small features\n- Learn the team\'s tools and workflow\n- Present your work at the end of the term\n\nWhat we\'re looking for:\n- Currently enrolled in a computer science or software program\n- Basic Python knowledge\n- Curiosity and clear communication'
  },
  { title: 'Data Analyst', 
    company: 'Laurentian Bank Tech', 
    location: 'Montréal, QC', 
    type: 'Full-time', 
    category: 'Data & Analytics',
    salary: '$70,000 - $85,000', 
    postedAt: '2026-09-25', 
    skills: ['sql', 'excel', 'python', 'tableau'],
    description: 'Analyze customer data, build dashboards, and present insights to business teams.\n\nWhat you\'ll do:\n- Clean and combine data from several sources\n- Build weekly dashboards for managers\n- Explain trends in plain language\n\nWhat we\'re looking for:\n- Strong SQL and spreadsheet skills\n- Experience with a charting tool such as Tableau\n- Attention to detail'
  },
  { title: 'Full Stack Developer', 
    company: 'Fleuve Labs', 
    location: 'Québec, QC', 
    type: 'Full-time', 
    category: 'Technology',
    salary: '$80,000 - $100,000', 
    postedAt: '2026-10-02', 
    skills: ['node', 'express', 'react', 'mongodb'],
    description: 'Own features from database to user interface in a fast-moving product team.\n\nWhat you\'ll do:\n- Plan and build APIs and screens\n- Write automated tests\n- Help plan each release\n\nWhat we\'re looking for:\n- 2+ years building web applications\n- Experience with Node and a modern front-end library\n- An ownership mindset' 
  },
  { title: 'UX/UI Designer', 
    company: 'Pixel & Pine', 
    location: 'Montréal, QC', 
    type: 'Contract', 
    category: 'Design',
    salary: '$45/hour', 
    postedAt: '2026-09-28', 
    skills: ['figma', 'prototyping', 'user research'],
    description: 'Design clean, accessible interfaces for web and mobile apps.\n\nWhat you\'ll do:\n- Run short research sessions with users\n- Create wireframes and clickable prototypes\n- Work closely with the build team to ship polished screens\n\nWhat we\'re looking for:\n- A portfolio with 3+ projects\n- Strong Figma skills\n- Understanding of accessibility basics'
  },
  { title: 'Cybersecurity Analyst', 
    company: 'Bouclier Inc.', 
    location: 'Ottawa, ON', 
    type: 'Full-time', 
    category: 'Technology',
    salary: '$85,000 - $105,000', 
    postedAt: '2026-09-20', 
    skills: ['security', 'networking', 'siem', 'linux'],
    description: 'Monitor systems for threats, investigate incidents, and improve security practices.\n\nWhat you\'ll do:\n- Watch alerts and respond to incidents\n- Run regular vulnerability scans\n- Write short reports for management\n\nWhat we\'re looking for:\n- A security-focused diploma or degree, or equivalent experience\n- Knowledge of networks and Linux\n- Calm under pressure'
  },
  { title: 'Customer Support Representative', 
    company: 'Cloudnine Software', 
    location: 'Remote, Canada', 
    type: 'Full-time', 
    category: 'Customer Service',
    salary: '$48,000 - $55,000', 
    postedAt: '2026-10-03', 
    skills: ['communication', 'english', 'french', 'zendesk'],
    description: 'Help customers solve problems by email and chat. Bilingual candidates preferred.\n\nWhat you\'ll do:\n- Answer questions and fix account issues\n- Record common problems for the product team\n- Keep response times low\n\nWhat we\'re looking for:\n- Fluent English and French\n- Friendly, clear writing\n- Patience with customers'
  },
  { title: 'DevOps Engineer', 
    company: 'Aurora Cloud', 
    location: 'Montréal, QC', 
    type: 'Full-time', 
    category: 'Technology',
    salary: '$95,000 - $120,000', postedAt: '2026-09-27', skills: ['aws', 'docker', 'kubernetes', 'linux', 'ci/cd'],
    description: 'Automate deployments and keep our cloud infrastructure reliable and secure.\n\nWhat you\'ll do:\n- Maintain build and release pipelines\n- Monitor servers and respond to outages\n- Improve cost and performance\n\nWhat we\'re looking for:\n- Experience with AWS and containers\n- Scripting skills in Linux\n- On-call availability one week in six'
  },
  { title: 'Marketing Coordinator', 
    company: 'Bonjour Brands', 
    location: 'Toronto, ON', 
    type: 'Part-time', 
    category: 'Marketing',
    salary: '$24/hour', 
    postedAt: '2026-09-29', 
    skills: ['social media', 'seo', 'canva', 'writing'],
    description: 'Plan and publish social media content and help run email campaigns.\n\nWhat you\'ll do:\n- Write posts and schedule them\n- Track results and report weekly\n- Support events and launches\n\nWhat we\'re looking for:\n- Strong writing skills in English; French is an asset\n- Familiarity with social platforms\n- Eagerness to learn'
  },
  { title: 'Machine Learning Engineer', 
    company: 'Neuronix', 
    location: 'Montréal, QC', 
    type: 'Full-time', 
    category: 'Data & Analytics',
    salary: '$110,000 - $140,000', 
    postedAt: '2026-10-04', 
    skills: ['python', 'pytorch', 'machine learning', 'sql'],
    description: 'Train, evaluate, and deploy machine learning models for production products.\n\nWhat you\'ll do:\n- Prepare training data and run experiments\n- Package models for production\n- Monitor accuracy over time\n\nWhat we\'re looking for:\n- Strong Python skills\n- Experience with PyTorch\n- A graduate degree or equivalent experience'
  },
  { title: 'Mobile App Developer', 
    company: 'Tuque Studios', 
    location: 'Montréal, QC', 
    type: 'Full-time', category: 'Technology',
    salary: '$75,000 - $95,000', 
    postedAt: '2026-09-22', 
    skills: ['swift', 'kotlin', 'react native', 'git'],
    description: 'Create polished iOS and Android apps used by thousands of people.\n\nWhat you\'ll do:\n- Build new screens and features\n- Fix crashes and improve speed\n- Release updates through the app stores\n\nWhat we\'re looking for:\n- Experience with Swift or Kotlin\n- A published app or portfolio\n- Care for detail'
  },
  { title: 'QA Tester', 
    company: 'Maple Digital', 
    location: 'Laval, QC', 
    type: 'Contract', 
    category: 'Technology',
    salary: '$35/hour', 
    postedAt: '2026-10-01', 
    skills: ['testing', 'selenium', 'javascript', 'bug tracking'],
    description: 'Test new features, write test cases, and report bugs before each release.\n\nWhat you\'ll do:\n- Run manual and automated tests\n- Log clear, repeatable bug reports\n- Check fixes before launch\n\nWhat we\'re looking for:\n- Experience with Selenium or a similar tool\n- Basic JavaScript\n- Careful, methodical work'
  }
];

const findJob = db.prepare('SELECT id FROM jobs WHERE title = ? AND company = ?');
const updateJob = db.prepare(
  'UPDATE jobs SET category = ?, salary = ?, salary_min = ?, salary_max = ?, description = ? WHERE id = ?'
);

let added = 0;
let updated = 0;
sampleJobs.forEach(job => {
  const existing = findJob.get(job.title, job.company);
  if (existing) {
    const { min, max } = parseSalary(job.salary);
    updateJob.run(job.category, job.salary, min, max, job.description, existing.id);
    updated++;
  } else {
    createJob(job);
    added++;
  }
});

console.log(`Sample jobs: ${added} added, ${updated} updated.`);