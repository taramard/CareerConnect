# Sprint 4 – Static Analysis and Maintenance Report

Section 5.3 of the Sprint 4 description: use a static analysis tool, integrate it into the CI/CD pipeline, document and fix the issues it finds, and link the commits to the analysis reports.

## 1. Tool

| | |
|---|---|
| Tool | [ESLint](https://eslint.org/) 10 (installed as a dev dependency in `server/package.json`) |
| Files analysed | Backend: `server/**/*.js` (Node.js). Frontend: `public/**/*.js` (browser). Tests are included. |
| Excluded | `node_modules`, `server/uploads`, `server/resume-api` (Python), database files, `Sprint_Deliverables` |
| Configuration | `eslint.config.js` (project root) |
| Run locally | `npm run lint` in the `server` folder |
| Run in CI | Step "Static analysis (ESLint)" in `.github/workflows/ci.yml`. The step fails the pipeline on **errors**; warnings are shown without failing. The report is also saved as the `eslint-report` artifact of each run. |

### What the rules look for

| Category | Rules (examples) | Level |
|---|---|---|
| Bugs | `no-undef`, `no-redeclare`, `no-dupe-keys`, `no-unreachable`, `no-const-assign`, `use-isnan` | error |
| Vulnerabilities | `no-eval`, `no-implied-eval`, `no-new-func`, `no-script-url` | error |
| Code smells / maintainability | `no-unused-vars`, `no-shadow`, `no-empty`, `eqeqeq`, `no-var`, `prefer-const` | warning |

## 2. Results

| Run | Result | File |
|---|---|---|
| Before the fixes | 7 problems (0 errors, 7 warnings) | `Sprint_4_Static_Analysis_Before.txt` |
| After the fixes | 0 problems | `Sprint_4_Static_Analysis_After.txt` |

No bug or vulnerability was reported: all 7 findings were code smells (unused variables and shadowed names).

## 3. Issues found and how they were handled

| # | File | Line | Rule | Issue | Decision | Commit |
|---|---|---|---|---|---|---|
| 1 | `public/scripts/candidate-profile.js` | 116 | `no-shadow` | `response` in the Word preview hides the `response` declared on line 56. | **Fixed.** Renamed to `previewResponse`. The behaviour is the same, but the code is clearer. | `667997b` |
| 2 | `public/scripts/profile.js` | 12 | `no-unused-vars` | `phoneEl` is read from the page but never used. | **Fixed.** Removed the unused line. | `dbc2a87` |
| 3 | `public/scripts/signup.js` | 21 | `no-unused-vars` | `usernamePattern` is declared but never applied. | **Fixed.** Removed it. The field is a full name, so a letters-and-digits pattern would wrongly refuse names with spaces. Signup was tested with a name containing a space. | `f01e777` |
| 4 | `server/resume_b.js` | 17 | `no-unused-vars` | `getUserById` is imported but never used. | **Fixed.** Removed from the import. | `14d1f32` |
| 5 | `server/resume_b.js` | 207 | `no-unused-vars` | `next` is never used in the Multer error handler. | **Justified exception.** Express only treats a function as an error handler when it has 4 parameters, so `next` must stay. Documented with an `eslint-disable-next-line` comment and an explanation. | `14d1f32` |
| 6 | `server/tests/candidates.test.js` | 35 | `no-shadow` | The parameter `path` of the `api` helper hides the `path` module. | **Fixed.** Renamed to `urlPath`. | `55e618c` |
| 7 | `server/tests/notifications.test.js` | 97 | `no-shadow` | The `find` callback parameter `n` hides the variable `n` being declared. | **Fixed.** Renamed to `item`. | `55e618c` |

## 4. Verification

- `npm test` in `server/`: 228 tests, 228 pass, 0 fail (after the fixes).
- `npm run lint`: 0 problems.
- Manual check: account creation with a full name that contains a space still works.
- CI run with the ESLint step: https://github.com/taramard/CareerConnect/actions/runs/45937595650
- PR: #334

## 5. Use of AI

The ESLint configuration and the interpretation of the first report were prepared with the help of an AI assistant (Claude). Every change was reviewed, tested and committed by Adila (see the AI log).

## 6. Maintenance notes

- New code is checked by ESLint on every push and pull request. Fix new errors before merging.
- If a rule must be turned off for one line, add an `eslint-disable-next-line` comment that explains why (see issue 5).