# User Story and Acceptance Test Conventions

Every user story and acceptance test in CareerConnect is written in this format, so that GitHub issues, the board, the code and the reports all use the same names.

Sprint and feature are **not** part of the ID. They are tracked with GitHub labels, so a story keeps the same ID even if it moves to another sprint.

## Contents

1. [Naming convention](#1-naming-convention)
2. [User story format](#2-user-story-format)
3. [Acceptance test format](#3-acceptance-test-format)
4. [Complete example](#4-complete-example)
5. [Checklists](#5-checklists)

---

## 1. Naming convention

### Summary

| Item | Format | Example |
| --- | --- | --- |
| User story ID | `US-<number>` | `US-03` |
| Acceptance test ID | `AT-<story number>.<test number>` | `AT-03.1` |
| Story issue title | `[US-<number>] <short imperative title>` | `[US-03] Archive and restore a job posting` |
| Sub-issue title (task) | `[US-<number>.<task number>] <short imperative task>` | `[US-03] Build archive and restore endpoints` |
| Sub-issue title (acceptance test) | `[US-<number>] AT-<story number>.<test number> <short name>` | `[US-03] AT-03.1 Archive moves posting to the Archived list` |
| Branch | `feature/US-<number>-<short-description>` | `feature/US-03-archive-posting` |
| Bug fix branch | `fix/US-<number>-<short-description>` | `fix/US-03-archive-button` |
| Commit message | `US-<number>: <what changed>` | `US-03: add archive and restore for postings` |
| Acceptance test file | `AT-<story number>.<test number>.<ext>` | `AT-03.1.spec.js` |
| Unit test file | `<module>.test.<ext>` | `postings.test.js` |

### 1.1 User story ID

- Format: `US-<number>`, two digits (`US-01`), then three when needed (`US-118`).
- Numbers are given in order of creation and are **never reused**, even if a story is deleted or moved to another sprint.

### 1.2 Acceptance test ID

- Format: `AT-<story number>.<test number>`.
- `AT-03.1` is the first test of story `US-03`, `AT-03.2` the second, and so on.
- Every story has at least one acceptance test (`.1`). Add `.2`, `.3`, ... for error cases and edge cases.
- Test numbers start at 1 for each story and are never reused.
- Each acceptance test is also created as its own sub-issue (see 1.4 and section 3).

### 1.3 GitHub issue title (user story)

```text
[US-03] Archive and restore a job posting
```

### 1.4 GitHub sub-issue title (task of a story)

Each task of a story is a **sub-issue** of the story's issue. The prefix keeps the sub-issue linked to its story when it appears alone on the board or in search results.

```text
[US-03.1] Add archived status to the postings table
[US-03.2] Build archive and restore endpoints
[US-03.3] Build Archived list page
[US-03.4] Write unit tests for archive logic
```

Each acceptance test is also its own sub-issue, titled with the test ID and a short name:

```text
[US-03] AT-03.1 Archive moves posting to the Archived list
[US-03] AT-03.2 Restore makes posting searchable again
[US-03] AT-03.3 Non-owner cannot archive a posting
```

### 1.5 GitHub labels

Sprint and feature live in labels, not in IDs.

| Label type | Values |
| --- | --- |
| Sprint | `sprint-1`, `sprint-2`, `sprint-3`, ... |
| Type | `user-story`, `task`, `acceptance-test`, `bug`, `process` |
| Priority | `must`, `should`, `could` (MoSCoW) |
| Status | `blocked` (when waiting on another issue) |

Which labels go where:

| Issue | Labels |
| --- | --- |
| Story issue | one sprint label, `user-story`, one feature label, one priority label |
| Sub-issue (task) | one sprint label and `task` (feature and priority are inherited from the story) |
| Sub-issue (acceptance test) | one sprint label and `acceptance-test` (feature and priority are inherited from the story) |

### 1.6 Branch names

- One branch per story: `feature/US-<number>-<short-description>`.
- Sub-issues are worked on the story's branch, or on short sub-branches that merge into it.

### 1.7 Commit messages and pull requests

```text
US-03: add archive and restore for postings
US-03: add archived status (#42)
```

- A commit can reference the sub-issue it finishes, as in `(#42)`.
- The pull request description must contain `Closes #<story issue number>`.

### 1.8 Test file names

- Unit tests: `<module>.test.<ext>`, for example `postings.test.js`.
- Acceptance tests: `AT-<story number>.<test number>.<ext>`, for example `AT-03.1.spec.js`.
- Each test has its acceptance test ID in its name or in a comment.

---

## 2. User story format

Use this template for every story. It is also the body of the GitHub issue. Sprint, feature and priority are set with labels, and tasks and acceptance tests are sub-issues, so none of these is repeated in the body.

```text
ID:         US-<number>
Title:      <short imperative title>
Owner:      <team member, GitHub username>
Depends on: <story IDs or "none">

STORY
As a <role>,
I want <goal>,
so that <benefit>.

ACCEPTANCE CRITERIA
- <testable condition 1>
- <testable condition 2>
```

### 2.1 Rules for the story sentence

- `<role>` is one of: job seeker, recruiter, admin, visitor, or "the system" (only for technical stories).
- `<goal>` describes what the user does, not how it is built.
  - Good: "I want to archive a posting"
  - Bad: "I want a database column called archived"
- `<benefit>` is required. If you cannot write it, the story is probably not needed.
- **One story = one goal.** If the sentence has "and" between two different actions, split it into two stories.

### 2.2 Size rules

- A story must fit in one sprint, and ideally take 2 to 3 days of work for one person.
- Estimates use the Fibonacci scale: 1, 2, 3, 5, 8.
- A story above 8 points must be split before the sprint starts.

### 2.3 Priority (MoSCoW, set with a label)

| Label | Meaning |
| --- | --- |
| `must` | Required for the feature to work or for grading |
| `should` | Important, but the product still works without it |
| `could` | Nice to have, first to be cut if time runs short |

### 2.4 Sub-issues (tasks)

Every story is split into tasks, and each task is a GitHub sub-issue of the story issue.

Standard sub-issues to create for each story (remove the ones that do not apply):

- Design / data model change
- Backend implementation
- Frontend implementation
- Unit tests (run automatically in CI)
- Code review and merge
- Update contribution log and AI usage log

Acceptance tests are not in this list: each one is its own sub-issue (see section 3).

Rules:

- One person is assigned to each sub-issue.
- A sub-issue is small: half a day to one day of work.
- Close a sub-issue when its work is merged or finished.
- The story is closed only when all its sub-issues are closed and the Definition of Done (section 5) is met.
- Sub-issues have **no points**. Only the story has points.

---

## 3. Acceptance test format

Use Given / When / Then, one behavior per test:

```text
AT-<story number>.<test number>
Given <the starting state: who is logged in, what data exists>,
when  <one action the user performs>,
then  <the observable result>.
```

Each acceptance test is its own GitHub sub-issue of the story, with the label `acceptance-test`. Use the title `[US-<number>] AT-<number>.<test number> <short name>` and this body:

```markdown
**Acceptance test:** AT-<story number>.<test number>
**Story:** #<story issue number>

Given <context>,
when <action>,
then <result>.

## Done when
- [ ] Test is written and automated
- [ ] Test passes in CI
- [ ] Result recorded in the pull request
```

### 3.1 Rules

- Test **one behavior** only. Two behaviors means two tests.
- Give concrete data: "Given a recruiter with 3 postings", not "Given a recruiter with some postings".
- The "then" must be something you can see or measure (a message, a list, a status, a count, an error), not "it works".
- Write at least one test for the normal path and one for the failure path (invalid input, no permission, empty list).
- Do not describe buttons or code. Describe what the user sees and gets.

### 3.2 Kinds of tests to think about for each story

| Kind | Example |
| --- | --- |
| Normal path | The feature works as expected |
| Invalid input | Required field empty, wrong format |
| Permission | A user without access is denied |
| Empty or edge case | No data, maximum length, duplicates |

Not every story needs all four. Number the tests in the order you write them: `AT-03.1`, `AT-03.2`, ...

### 3.3 Pass / fail record

Record each run in the pull request or test report:

| Test | Result | Date | Tested by | Note |
| --- | --- | --- | --- | --- |
| AT-03.1 | PASS | 2026-11-12 | Member A | |
| AT-03.2 | FAIL | 2026-11-12 | Member A | Title not validated |

---

## 4. Complete example

### Story issue

**Title:** `[US-03] Archive and restore a job posting`
**Labels:** `sprint-3`, `user-story`, `F1-recruiter`, `must`

```text
ID:         US-03
Points:     2
Owner:      Member A (@github-username)
Depends on: US-01

STORY
As a recruiter,
I want to archive and restore my job postings,
so that closed jobs stop appearing to job seekers without being lost.

ACCEPTANCE CRITERIA
- An archived posting does not appear in the public search.
- An archived posting appears in the recruiter's Archived list.
- Restoring an archived posting makes it active again.
- Only the recruiter who owns a posting can archive it.
```

### Sub-issues of `[US-03]`

Each sub-issue has the labels `task` and `sprint-3`, and one assignee.

1. `[US-03.1] Add archived status to the postings table`
2. `[US-03.2] Build archive and restore endpoints with owner check`
3. `[US-03.3] Build archive / restore buttons and Archived list`
4. `[US-03.4] Write unit tests for status change and permission check`
5. `[US-03.5] Review and merge pull request`
6. `[US-03.6] Update contribution log and AI usage log`

### Acceptance test sub-issues of `[US-03]`

Each has the labels `acceptance-test` and `sprint-3`, and one assignee.

1. `[US-03] AT-03.1 Archive moves posting to the Archived list`: Given a recruiter with 3 active postings, when they archive one, then the dashboard shows 2 active and 1 archived, and the archived posting no longer appears in the public search.
2. `[US-03] AT-03.2 Restore makes posting searchable again`: Given an archived posting, when the recruiter restores it, then it appears again in the public search with status active.
3. `[US-03] AT-03.3 Non-owner cannot archive a posting`: Given a job seeker or another recruiter, when they try to archive this posting, then access is denied and the posting stays unchanged.

### Git

```text
Branch:       feature/US-03-archive-posting
Commit:       US-03: add archive and restore for postings
Pull request: Closes #<story issue number>
```

---

## 5. Checklists

### Before a story enters the sprint

- [ ] ID follows the naming convention (`US-<number>`)
- [ ] Story sentence has role, goal and benefit
- [ ] Story has one goal and fits in one sprint
- [ ] Points are estimated by the team (maximum 8)
- [ ] At least one acceptance test sub-issue (`AT-<number>.1`), with concrete data
- [ ] Owner and dependencies are filled in
- [ ] GitHub issue created with the right title and labels (sprint, `user-story`, feature, priority)
- [ ] Sub-issues created and assigned (tasks and acceptance tests)

### Definition of Done (before a story is closed)

- [ ] All sub-issues (tasks and acceptance tests) are closed
- [ ] Code merged to `main` through a reviewed pull request
- [ ] Unit tests pass in CI
- [ ] Every acceptance test passes and is recorded
- [ ] No known critical bugs
- [ ] Story issue closed by the pull request (`Closes #<number>`)
- [ ] Contribution log and AI usage log updated