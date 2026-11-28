import json
import os
import sys


def parse_txt(file_path):
    with open(file_path, 'r', encoding='utf-8', errors='replace') as f:
        return f.read()


def parse_pdf(file_path):
    from pypdf import PdfReader
    reader = PdfReader(file_path)
    pages = []
    for page in reader.pages:
        text = page.extract_text() or ''
        if text.strip():
            pages.append(text.strip())
    return '\n\n'.join(pages)


def parse_docx(file_path):
    from docx import Document
    doc = Document(file_path)
    parts = []
    for para in doc.paragraphs:
        if para.text and para.text.strip():
            parts.append(para.text.strip())
    for table in doc.tables:
        for row in table.rows:
            cells = [c.text.strip() for c in row.cells if c.text and c.text.strip()]
            if cells:
                parts.append(' | '.join(cells))
    return '\n'.join(parts)


def main():
    if len(sys.argv) < 2:
        sys.stdout.write(json.dumps({'ok': False, 'error': 'Missing file path'}))
        return

    file_path = sys.argv[1]
    if not os.path.isfile(file_path):
        sys.stdout.write(json.dumps({'ok': False, 'error': f'File not found: {file_path}'}))
        return

    ext = os.path.splitext(file_path)[1].lower()
    try:
        if ext == '.pdf':
            text = parse_pdf(file_path)
        elif ext == '.docx':
            text = parse_docx(file_path)
        elif ext in ('.txt', '.md'):
            text = parse_txt(file_path)
        else:
            sys.stdout.write(json.dumps({'ok': False, 'error': f'Unsupported file type: {ext}'}))
            return

        cleaned = '\n'.join(line.rstrip() for line in text.splitlines()).strip()
        sys.stdout.write(json.dumps({'ok': True, 'text': cleaned}, ensure_ascii=False))
    except Exception as err:
        sys.stdout.write(json.dumps({'ok': False, 'error': str(err)}))


if __name__ == '__main__':
    main()
