from flask import Flask, request, jsonify
from flask_cors import CORS
from extract import extract_resume_text
from feedback import get_feedback

app = Flask(__name__)
CORS(app, origins=["http://localhost:3000"])
app.config["MAX_CONTENT_LENGTH"] = 5 * 1024 * 1024  # 5MB max upload

@app.route("/api/resume-feedback", methods=["POST"])
def resume_feedback():
    file = request.files.get("resume")
    if not file or not file.filename.lower().endswith((".pdf", ".docx")):
        return jsonify({"error": "Please upload a PDF or Word (.docx) file."}), 400

    try:
        text = extract_resume_text(file.stream, file.filename)
        result = get_feedback(text, request.form.get("job_title"))
        return jsonify(result)
    except ValueError as e:
        return jsonify({"error": str(e)}), 422
    except Exception as e:
        print(e)
        return jsonify({"error": "Something went wrong. Try again."}), 500

if __name__ == "__main__":
    app.run(debug=False, port=5001)