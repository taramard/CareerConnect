// dbtool.js - quick helper for testing job search
// Usage:
//   node dbtool.js list        show all jobs and their status
//   node dbtool.js seed        add 3 test jobs (run once)
//   node dbtool.js close 3     close job with id 3
//   node dbtool.js reopen 3    reopen job with id 3
const { db } = require('./db');
const [cmd, id] = process.argv.slice(2);

if (cmd === 'list') {
  console.table(db.prepare(
    'SELECT id, title, company, location, type, salary, status FROM jobs'
  ).all());
} else if (cmd === 'seed') {
  const add = db.prepare(`INSERT INTO jobs (title, company, location, type, salary, description)
                          VALUES (?, ?, ?, ?, ?, ?)`);
  add.run('Python Developer', 'Acme', 'Montréal, QC', 'full-time', '60000-80000', 'Backend work with Django');
  add.run('Marketing Intern', 'Globex', 'Toronto, ON', 'internship', '20000-25000', 'Social media campaigns');
  add.run('Data Analyst', 'Initech', 'Montréal, QC', 'full-time', '55000-70000', 'Reports and dashboards');
  console.log('Added 3 jobs.');
} else if (cmd === 'close' && id) {
  db.prepare("UPDATE jobs SET status = 'closed' WHERE id = ?").run(id);
  console.log(`Job ${id} closed.`);
} else if (cmd === 'reopen' && id) {
  db.prepare("UPDATE jobs SET status = 'open' WHERE id = ?").run(id);
  console.log(`Job ${id} reopened.`);
} else {
  console.log('Usage: node dbtool.js list | seed | close <id> | reopen <id>');
}