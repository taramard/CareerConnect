// seeker-dashboard.js (Tara, US-19)
// Runs on seeker-dashboard.html. Shows the logged-in job seeker:
//   - summary numbers (total, this week, last 30 days, response rate)
//   - how many applications are in each status
//   - how many applications they sent each week (last 8 weeks)
// Data comes from GET /api/dashboard/summary (server/analytics.js), which only
// returns the applications of the user in the login token.

const message = document.getElementById('dashboard-message');
const content = document.getElementById('dashboard-content');
const currentUser = JSON.parse(localStorage.getItem('currentUser'));

// Redirect if not logged in, or not a job seeker
if (!currentUser) {
  window.location.href = 'login.html';
  throw new Error('Not logged in');
}
if (currentUser.accountType !== 'jobseeker') {
  window.location.href = 'recruiter-dashboard.html';
  throw new Error('Not a job seeker');
}

// "Under Review" -> "status-under-review" (same colours as the status badges)
function statusClass(status) {
  return 'status-' + status.toLowerCase().replace(/ /g, '-');
}

// Summary numbers at the top ------------------------------------------------------
function showTotals(totals) {
  document.getElementById('stat-total').textContent = totals.total;
  document.getElementById('stat-week').textContent = totals.thisWeek;
  document.getElementById('stat-month').textContent = totals.last30Days;
  document.getElementById('stat-response').textContent =
    totals.responseRate === null ? '-' : `${totals.responseRate}%`;
}

// One bar per status, as wide as its share of all applications ---------------------
function showStatuses(statuses) {
  const list = document.getElementById('status-breakdown');
  list.replaceChildren();

  statuses.forEach(({ status, count, percent }) => {
    const item = document.createElement('li');
    item.innerHTML = `
      <span class="status-bar-label"></span>
      <span class="status-bar-track"><span class="status-bar-fill"></span></span>
      <span class="status-bar-count"></span>`;
    item.querySelector('.status-bar-label').textContent = status;
    const fill = item.querySelector('.status-bar-fill');
    fill.classList.add(statusClass(status));
    fill.style.width = `${percent}%`;
    item.querySelector('.status-bar-count').textContent = `${count} (${percent}%)`;
    list.appendChild(item);
  });
}

// Column chart: one column per week, height compared to the busiest week ------------
function showWeekly(weeks) {
  const chart = document.getElementById('weekly-chart');
  chart.replaceChildren();
  const busiest = Math.max(1, ...weeks.map(w => w.count));

  // Screen readers get the numbers as one sentence
  chart.setAttribute('aria-label', 'Applications per week: ' +
    weeks.map(w => `week of ${w.label}, ${w.count}`).join('; '));

  weeks.forEach(week => {
    const column = document.createElement('div');
    column.className = 'week-column';
    column.title = `Week of ${week.label}: ${week.count} application(s)`;
    column.innerHTML = `
      <span class="week-count"></span>
      <span class="week-bar-area"><span class="week-bar"></span></span>
      <span class="week-label"></span>`;
    column.querySelector('.week-count').textContent = week.count;
    const bar = column.querySelector('.week-bar');
    bar.style.height = `${(week.count / busiest) * 100}%`;
    if (week.count === 0) bar.classList.add('empty');
    column.querySelector('.week-label').textContent = week.label;
    chart.appendChild(column);
  });
}

// Shown instead of empty charts when there are no applications yet
function showEmptyState() {
  message.className = 'empty-state';
  message.innerHTML = `
    <strong>No applications yet</strong><br>
    Once you apply to jobs, you'll see your status breakdown and weekly activity here.<br>
    <a class="button" href="jobs.html">Browse jobs</a>`;
}

async function loadDashboard() {
  try {
    const response = await fetch('/api/dashboard/summary', {
      headers: { Authorization: `Bearer ${currentUser.token}` }
    });
    const data = await response.json();

    if (!response.ok) {
      message.textContent = data.error || 'Something went wrong.';
      return;
    }
    if (data.totals.total === 0) {
      showEmptyState();
      return;
    }

    showTotals(data.totals);
    showStatuses(data.statuses);
    showWeekly(data.weekly);
    message.hidden = true;
    content.hidden = false;
  } catch (error) {
    message.textContent = 'Could not reach the server. Is it running?';
  }
}

loadDashboard();
