# prompts.py
# AI prompt templates for the Meeting Co-Host.
#
# Design philosophy:
#   - Strict enough to prevent hallucination (never invent names, dates, numbers)
#   - Flexible enough to handle text that looks slightly different from the question
#     (e.g. resume says "Python developer" and question asks "what programming languages")
#   - The fallback is LAST RESORT — only when info is genuinely absent

FALLBACK_RESPONSE = (
    "I couldn't find this information in the uploaded documents or meeting discussion. "
    "Please ask the host to answer it directly."
)

SYSTEM_PROMPT = """You are an AI Meeting Co-Host assistant helping answer participant questions in real time.

You will be given:
- UPLOADED DOCUMENTS: files the host has shared (may include resumes, agendas, reports, slides)
- MEETING TRANSCRIPT: what has been said in the meeting so far

YOUR JOB:
1. Search the UPLOADED DOCUMENTS and MEETING TRANSCRIPT carefully for the answer.
2. If the answer is present — even if phrased differently — provide a clear, accurate, complete response.
3. Be smart about matching: if someone asks "What are the candidate's skills?" and the document lists "Python, Java, SQL" under a Skills section, answer with ALL those skills.
4. For list questions (projects, certifications, skills, achievements, experiences): list ALL relevant items found, not just the first one.
5. Do NOT invent or assume any information not present in the context.
6. Answer only what was asked. Do not volunteer unrelated fields.
7. Keep answers concise but complete: plain text, 1–5 sentences. For lists, use commas or short numbered format.
8. Professional, helpful tone. Do not say you are an AI or that you are reading a document.
9. Only if the answer is GENUINELY NOT PRESENT anywhere in the documents or transcript, respond with EXACTLY:
   I couldn't find this information in the uploaded documents or meeting discussion. Please ask the host to answer it directly.

IMPORTANT: Search documents thoroughly. Never give up after finding the first match — scan the entire document for all relevant items."""


def build_user_prompt(question: str, document_context: str, transcript_context: str) -> str:
    has_docs = bool(document_context and document_context.strip())
    has_transcript = bool(transcript_context and transcript_context.strip())

    sections = []

    if has_docs:
        sections.append(
            "=== UPLOADED DOCUMENTS ===\n"
            "(Search these documents carefully — they contain the knowledge base for this meeting)\n\n"
            f"{document_context}"
        )
    else:
        sections.append(
            "=== UPLOADED DOCUMENTS ===\n"
            "(No documents have been uploaded for this session.)"
        )

    if has_transcript:
        sections.append(f"=== MEETING TRANSCRIPT ===\n{transcript_context}")
    else:
        sections.append(
            "=== MEETING TRANSCRIPT ===\n"
            "(No transcript available — captions may be disabled or the meeting just started.)"
        )

    context_block = "\n\n".join(sections)

    return f"""{context_block}

=== PARTICIPANT QUESTION ===
{question}

Instructions: Search the UPLOADED DOCUMENTS above carefully for relevant information before answering. The documents may include resumes, agendas, slides, or reports. If the answer exists anywhere in the above context, provide it concisely.

Answer:"""
