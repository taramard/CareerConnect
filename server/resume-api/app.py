import os
from flask import Flask, request, jsonify
from flask_cors import CORS
from werkzeug.exceptions import RequestEntityTooLarge
from extract import extract_resume_text
from feedback import get_feedback
from recommend import get_recommendations

app = Flask(__name__)
CORS(app, origins=["http://localhost:3000"])
app.config["MAX_CONTENT_LENGTH"] = 5 * 1024 * 1024  # 5MB max upload

@app.errorhandler(RequestEntityTooLarge)
def handle_file_too_large(e):
    return jsonify({"error": "File exceeds the 5 MB upload limit."}), 413

AI_ERROR_MESSAGE = "We couldn't generate feedback right now. Please try again."


def run_feedback(text, job_title):
    # MOCK_AI is only used by the tests, so they never call Groq.
    #   MOCK_AI=ok   -> returns canned feedback
    #   MOCK_AI=fail -> simulates the AI service being down
    # When it is not set, the real Groq call runs.
    mock = os.environ.get("MOCK_AI")
    if mock == "ok":
        return {
            "score": 7,
            "strengths": ["Clear summary at the top of the resume."],
            "weaknesses": ["No measurable results listed for past roles."],
            "suggestions": ["Change 'worked on features' to 'built 5 features used by 2,000 users'."],
            "missing_sections": ["Certifications"],
        }
    if mock == "fail":
        raise RuntimeError("simulated AI failure")
    return get_feedback(text, job_title)


@app.route("/api/resume-feedback", methods=["POST"])
def resume_feedback():
    file = request.files.get("resume")
    if not file or not file.filename.lower().endswith((".pdf", ".docx")):
        return jsonify({"error": "Please upload a PDF or Word (.docx) file."}), 400

    # Step 1: read the file. Any failure here means the file is bad (422), not a server crash.
    try:
        text = extract_resume_text(file.stream, file.filename)
    except ValueError as e:
        return jsonify({"error": str(e)}), 422
    except Exception as e:
        print(e)
        return jsonify({"error": "We couldn't read that file. Please upload a valid PDF or Word (.docx) file."}), 422

    # Step 2: ask the AI. Any failure here shows the friendly message, no technical details.
    try:
        return jsonify(run_feedback(text, request.form.get("job_title")))
    except Exception as e:
        print(e)
        return jsonify({"error": AI_ERROR_MESSAGE}), 502
        
# Elsa AI job recommendations ----------------------------------------------------------------------------------
RECOMMEND_ERROR_MESSAGE = "We couldn't load your recommendations right now. Please try again."

# Only for Testing
def run_recommendations(preferences, resume_text, jobs):

    # For testing only
    mock = os.environ.get("MOCK_AI") 
    if mock == "ok":
        return {"recommendations": [
            {"job_id": job["id"], "match_score": score, "reason": "Matches your preferred role."}
            for job, score in zip(jobs, [9, 8, 7]) 
        ]}
    if mock == "fail":
        raise RuntimeError("simulated AI failure")
    return get_recommendations(preferences, resume_text, jobs)

# To be called by the Node server (recommmendations.js)
@app.route("/api/job-recommendations", methods=["POST"])
def job_recommendations():
    data = request.get_json(silent=True) or {}
    jobs = data.get("jobs")

    # Step 1: needs jobs, and preferences or a resume
    if not isinstance(jobs, list) or not jobs:
        return jsonify({"error": "No jobs to recommend."}), 400
    if not data.get("preferences") and not data.get("resume_text"):
        return jsonify({"error": "Preferences or a resume are needed."}), 400

    #Donya - Step 2: ask the AI in reccomend.py
    jobs = jobs[:50]
    try:
        result = run_recommendations(data.get("preferences"), data.get("resume_text"), jobs)
    except Exception as e:
        print(e)
        return jsonify({"error": RECOMMEND_ERROR_MESSAGE}), 502

    # Step 3: keep only jobs that really exist (the AI can make up ids)
    valid_ids = {str(j.get("id")) for j in jobs}
    recs = result.get("recommendations") or []
    result["recommendations"] = [r for r in recs if str(r.get("job_id")) in valid_ids]
    return jsonify(result)
# ------------------------------------------------------------------------------------------------------------------------------------------

if __name__ == "__main__":
    app.run(debug=False, port=int(os.environ.get("PORT", 5001)))
