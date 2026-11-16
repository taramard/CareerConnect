import pdfplumber
from docx import Document

def extract_pdf(file_stream):
    text = ""
    try:
        with pdfplumber.open(file_stream) as pdf:
            for page in pdf.pages:
                text += (page.extract_text() or "") + "\n"
    except Exception:
        raise ValueError("Couldn't read that PDF. Is the file damaged?")
    return text

def extract_docx(file_stream):
    try:
        doc = Document(file_stream)
    except Exception:
        raise ValueError("Couldn't open that Word file. Is it a real .docx?")
    parts = [p.text for p in doc.paragraphs]
    # many resumes use tables for layout, so grab those too
    for table in doc.tables:
        for row in table.rows:
            for cell in row.cells:
                parts.append(cell.text)
    return "\n".join(parts)

def extract_resume_text(file_stream, filename, max_chars=12000):
    name = filename.lower()
    if name.endswith(".pdf"):
        text = extract_pdf(file_stream)
    elif name.endswith(".docx"):
        text = extract_docx(file_stream)
    else:
        raise ValueError("Please upload a PDF or Word (.docx) file.")

    text = text.strip()
    if not text:
        raise ValueError("No text found. The file might be a scanned image or empty.")
    return text[:max_chars]