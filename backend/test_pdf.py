from pdf_handler import extract_pdf_text

with open("sample.pdf", "rb") as f:
    text = extract_pdf_text(f.read())

print(text)