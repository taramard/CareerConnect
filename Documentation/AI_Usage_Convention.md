# AI Usage Log Format

AI usage is recorded in `.txt` files. For **every AI-assisted activity**, add one entry in the format below.

One entry per task or interaction. If one chat produced two unrelated results, write two entries.

## Entry fields

| Field | What to write |
| --- | --- |
| **Task ID/Title** | A short description of the task. Use the GitHub issue, for example `[US-03] Build archive and restore endpoints`. |
| **Purpose of AI Use** | Why you used AI: brainstorming, requirements analysis, coding, debugging, testing, documentation or review. |
| **Chat Link or Prompt/Response** | A link to the conversation, or the full prompt and the full AI response. |
| **AI-Suggested Content** | A short summary of what the AI proposed or generated. |
| **Validation** | How you checked the output: manual review, testing, peer review, static analysis, CI/CD checks, or comparison with requirements. Say what you found. |
| **Decision** | One of: **Accepted**, **Modified before use**, **Rejected**. |
| **Reflection** | What you learned, and whether the AI help was useful. |
| **Responsible Person** | The team member who did the interaction and completed the task. |

## Entry template

Copy this into your `.txt` file for each new entry:

```text
================================================
Task ID/Title:
Purpose of AI Use:
Chat Link or Prompt/Response:
AI-Suggested Content:
Validation:
Decision: Accepted / Modified before use / Rejected
Reflection:
Responsible Person:
================================================
```

If you pick **Modified before use** or **Rejected**, add one line to the Decision saying what you changed or why you rejected it.

## Example

```text
================================================
Task ID/Title: [US-03] Build archive and restore endpoints
Purpose of AI Use: Coding. I needed a first version of the archive and restore routes.
Chat Link or Prompt/Response: https://example.com/share/abc123
AI-Suggested Content: Two routes, PATCH /postings/:id/archive and
  PATCH /postings/:id/restore, that change the posting status and check
  that the logged-in user owns the posting. No tests.
Validation: Manual review and unit tests. The owner check compared a
  string to a number, so another recruiter could archive the posting.
  I fixed it and added a test. CI passed.
Decision: Modified before use. Fixed the owner check and added a 404
  response for missing postings.
Reflection: Saved time on the structure, but the permission bug shows
  AI code must be tested. Next time I will ask for tests in the same prompt.
Responsible Person: Member A
================================================
```

## Rules

1. Log every use of AI, even if you rejected the output.
2. Write the entry the same day.
3. Do not edit the prompt or response afterwards.
4. Validation must say what you did and what you found, not just "looked fine".
5. Do not paste passwords, API keys or personal data.
6. The responsible person must be able to explain the output and the decision.