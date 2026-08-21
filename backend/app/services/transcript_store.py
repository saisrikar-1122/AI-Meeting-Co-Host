import asyncio
import os
import time
from datetime import datetime
from pathlib import Path
from typing import List
from dataclasses import dataclass
from app.core.config import get_settings


@dataclass
class TranscriptEntry:
    sequence_id: int
    speaker: str | None
    text: str
    timestamp: str


class InMemoryTranscriptStore:
    """
    Thread-safe in-memory transcript store with optional file persistence.

    File format (appended, never rewritten):
        [HH:MM:SS]
        Speaker: text   (or just: text if no speaker)

    One blank line separates entries for readability.
    """

    def __init__(self):
        self._entries: List[TranscriptEntry] = []
        self._lock = asyncio.Lock()
        self._sequence = 0
        self._total_chars = 0
        self._speakers: set = set()
        self._last_updated = 0.0
        self._file_path: Path | None = self._resolve_file_path()

    # ── Persistence setup ──────────────────────────────────────────────────────

    def _resolve_file_path(self) -> Path | None:
        """Return the transcript file path, creating parent dirs as needed."""
        try:
            transcript_dir = Path(os.environ.get("TRANSCRIPT_DIR", "transcripts"))
            transcript_dir.mkdir(parents=True, exist_ok=True)
            date_str = datetime.now().strftime("%Y-%m-%d_%H-%M-%S")
            return transcript_dir / f"meeting_transcript_{date_str}.txt"
        except Exception:
            return None  # graceful — file persistence is optional

    def _write_entry_to_file(self, entry: TranscriptEntry) -> None:
        """Append a single entry to the transcript file (fire-and-forget)."""
        if self._file_path is None:
            return
        try:
            speaker_prefix = f"{entry.speaker}: " if entry.speaker else ""
            line = f"[{entry.timestamp}]\n{speaker_prefix}{entry.text}\n\n"
            with open(self._file_path, "a", encoding="utf-8") as fh:
                fh.write(line)
        except Exception:
            pass  # never let file I/O break the hot path

    # ── Core API ───────────────────────────────────────────────────────────────

    async def append_chunk(self, text: str, speaker: str | None, timestamp: str) -> dict:
        async with self._lock:
            self._sequence += 1
            entry = TranscriptEntry(
                sequence_id=self._sequence,
                speaker=speaker,
                text=text,
                timestamp=timestamp,
            )
            self._entries.append(entry)
            self._total_chars += len(text)
            if speaker:
                self._speakers.add(speaker)
            self._last_updated = time.time()

            # Persist to file (synchronous write while holding lock is fine —
            # appends are O(len(chunk)) and the lock is async, so no event-loop
            # starvation occurs for typical chunk sizes < 2 KB.)
            self._write_entry_to_file(entry)

            return {
                "total_chars": self._total_chars,
                "chunk_count": len(self._entries),
            }

    async def get_context_window(self, max_chars: int | None = None) -> str:
        if max_chars is None:
            max_chars = get_settings().MAX_TRANSCRIPT_CHARS

        async with self._lock:
            parts = []
            current_chars = 0
            for entry in reversed(self._entries):
                speaker_prefix = f"{entry.speaker}: " if entry.speaker else ""
                line = f"[{entry.timestamp}] {speaker_prefix}{entry.text}\n"
                if current_chars + len(line) > max_chars and current_chars > 0:
                    break
                parts.insert(0, line)
                current_chars += len(line)

            return "".join(parts)

    async def reset(self) -> None:
        async with self._lock:
            self._entries.clear()
            self._sequence = 0
            self._total_chars = 0
            self._speakers.clear()
            self._last_updated = time.time()
            # Start a fresh file for the new session
            self._file_path = self._resolve_file_path()

    async def get_stats(self) -> dict:
        async with self._lock:
            return {
                "total_chars": self._total_chars,
                "chunk_count": len(self._entries),
                "speakers": list(self._speakers),
                "last_updated": self._last_updated,
                "file_path": str(self._file_path) if self._file_path else None,
            }

    async def get_file_path(self) -> str | None:
        """Return the current transcript file path (for download endpoints)."""
        async with self._lock:
            return str(self._file_path) if self._file_path else None


transcript_store = InMemoryTranscriptStore()
