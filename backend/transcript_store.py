meeting_transcript = ""


def add_transcript(text: str):
    global meeting_transcript

    if text.strip():
        meeting_transcript += text.strip() + "\n"


def get_transcript():
    return meeting_transcript


def clear_transcript():
    global meeting_transcript
    meeting_transcript = ""