# from fastapi import FastAPI, UploadFile, File, Form
# from fastapi.middleware.cors import CORSMiddleware

# from config import client
# from pdf_handler import extract_pdf_text
# from transcript_store import (
#     add_transcript,
#     get_transcript,
#     clear_transcript
# )
# from prompts import SYSTEM_PROMPT
# from context_store import add_transcript_context

# app = FastAPI(title="AI Meeting Assistant")

# app.add_middleware(
#     CORSMiddleware,
#     allow_origins=["*"],
#     allow_credentials=True,
#     allow_methods=["*"],
#     allow_headers=["*"],
# )

# pdf_context = ""


# @app.get("/")
# def home():
#     return {
#         "message": "AI Meeting Assistant Backend Running"
#     }


# @app.get("/health")
# def health():
#     return {
#         "status": "healthy"
#     }


# # @app.post("/upload_pdf")
# # async def upload_pdf(file: UploadFile = File(...)):
# #     global pdf_context

# #     pdf_bytes = await file.read()

# #     pdf_context = extract_pdf_text(pdf_bytes)

# #     return {
# #         "message": "PDF uploaded successfully",
# #         "characters": len(pdf_context)
# #     }
# @app.post("/upload_pdf")
# async def upload_pdf(file: UploadFile = File(...)):

#     content = await file.read()

#     text = extract_pdf_text(content)

#     add_pdf_context(text)

#     return {
#         "message": "PDF uploaded successfully"
#     }

# # @app.post("/add_transcript")
# # def add_live_transcript(text: str = Form(...)):
# #     add_transcript(text)

# #     return {
# #         "message": "Transcript Added"
# #     }

# @app.post("/add_transcript")
# async def add_transcript(data: dict):

#     transcript = data["text"]

#     add_transcript_context(transcript)

#     return {
#         "message":"Transcript added"
#     }

# @app.post("/clear_transcript")
# def clear():
#     clear_transcript()

#     return {
#         "message": "Transcript Cleared"
#     }


# @app.post("/ask")
# def ask(question: str = Form(...)):

#     transcript = get_transcript()

#     prompt = f"""
# {SYSTEM_PROMPT}

# ============================

# MEETING PDF

# {pdf_context}

# ============================

# LIVE TRANSCRIPT

# {transcript}

# ============================

# QUESTION

# {question}

# ============================

# Answer:
# """

#     response = client.models.generate_content(
#         model="gemini-3.6-flash",
#         contents=prompt
#     )

#     return {
#         "answer": response.text
#     }

from fastapi import FastAPI, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware

from config import client
from pdf_handler import extract_pdf_text
from prompts import SYSTEM_PROMPT

from context_store import (
    add_pdf_context,
    add_transcript_context,
    get_context,
    clear_context
)


app = FastAPI(title="AI Meeting Assistant")


app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def home():
    return {
        "message": "AI Meeting Assistant Backend Running"
    }


@app.get("/health")
def health():
    return {
        "status": "healthy"
    }


@app.get("/api/v1/health")
def api_health():
    return {
        "status": "ok",
        "version": "1.0.0",
        "uptime_seconds": 0,
        "timestamp": 0
    }



@app.post("/upload_pdf")
async def upload_pdf(file: UploadFile = File(...)):

    content = await file.read()

    text = extract_pdf_text(content)

    add_pdf_context(text)

    return {
        "message": "PDF uploaded successfully",
        "characters": len(text)
    }



@app.post("/add_transcript")
async def add_live_transcript(data: dict):

    transcript = data["text"]

    add_transcript_context(transcript)

    return {
        "message": "Transcript added"
    }



@app.post("/clear")
def clear():

    clear_context()

    return {
        "message": "Context cleared"
    }



@app.post("/ask")
def ask(question: str = Form(...)):


    context = get_context()


    prompt = f"""
{SYSTEM_PROMPT}


============================

UPLOADED DOCUMENT

{context['pdf']}


============================

MEETING TRANSCRIPT

{context['transcript']}


============================

QUESTION

{question}


============================

Answer:
"""


    response = client.models.generate_content(
        model="gemini-3.6-flash",
        contents=prompt
    )


    return {
        "answer": response.text
    }
