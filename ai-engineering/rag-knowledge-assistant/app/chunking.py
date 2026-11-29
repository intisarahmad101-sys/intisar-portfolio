"""Split documents into overlapping, sentence-aware chunks."""
from __future__ import annotations

import re
from dataclasses import dataclass, field

_SENTENCE_END = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9\"'(])")


@dataclass(frozen=True)
class Chunk:
    doc_id: str
    index: int
    text: str
    meta: dict = field(default_factory=dict, compare=False)

    @property
    def id(self) -> str:
        return f"{self.doc_id}#{self.index}"


def split_sentences(text: str) -> list[str]:
    text = re.sub(r"[ \t]+", " ", text.replace("\r", ""))
    out: list[str] = []
    for para in re.split(r"\n\s*\n", text):
        para = " ".join(para.split())
        if para:
            out.extend(s.strip() for s in _SENTENCE_END.split(para) if s.strip())
    return out


def chunk_text(doc_id: str, text: str, max_words: int = 120, overlap_words: int = 30, meta: dict | None = None) -> list[Chunk]:
    """Pack whole sentences into chunks of at most ``max_words`` words.

    Consecutive chunks share roughly ``overlap_words`` words so an answer that
    straddles a boundary is still retrievable. A single sentence longer than
    ``max_words`` is hard-split on word boundaries.
    """
    if max_words <= 0 or not 0 <= overlap_words < max_words:
        raise ValueError("need max_words > 0 and 0 <= overlap_words < max_words")
    words_per_sentence: list[list[str]] = []
    for s in split_sentences(text):
        w = s.split()
        while len(w) > max_words:
            words_per_sentence.append(w[:max_words])
            w = w[max_words - overlap_words:]
        words_per_sentence.append(w)

    chunks: list[Chunk] = []
    cur: list[list[str]] = []
    count = 0
    for sent in words_per_sentence:
        if cur and count + len(sent) > max_words:
            chunks.append(Chunk(doc_id, len(chunks), " ".join(" ".join(x) for x in cur), meta or {}))
            # carry the tail sentences into the next chunk for overlap
            keep: list[list[str]] = []
            kept = 0
            for prev in reversed(cur):
                if kept + len(prev) > overlap_words:
                    break
                keep.insert(0, prev)
                kept += len(prev)
            cur, count = keep, kept
        cur.append(sent)
        count += len(sent)
    if cur:
        chunks.append(Chunk(doc_id, len(chunks), " ".join(" ".join(x) for x in cur), meta or {}))
    return chunks
