pdf_context = ""
transcript_context = ""


def add_pdf_context(text):
    global pdf_context
    pdf_context = text


def add_transcript_context(text):
    global transcript_context
    transcript_context += "\n" + text


def get_context():
    return {
        "pdf": pdf_context,
        "transcript": transcript_context
    }


def clear_context():
    global pdf_context, transcript_context
    pdf_context = ""
    transcript_context = ""