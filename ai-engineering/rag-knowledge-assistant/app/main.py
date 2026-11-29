"""FastAPI service: upload documents, ask questions, get cited answers."""
from __future__ import annotations

import io
import os
import time
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, UploadFile
from pydantic import BaseModel, Field

from .chunking import chunk_text
from .llm import Generator
from .retrieval import HashingEmbedder, HybridIndex

MAX_BYTES = 10 * 1024 * 1024
ALLOWED = {".txt", ".md", ".pdf"}

index = HybridIndex(HashingEmbedder())
generator = Generator()


def load_samples() -> None:
    folder = Path(os.getenv("SAMPLE_DOCS", Path(__file__).parent.parent / "sample_docs"))
    if folder.is_dir() and not index.chunks:
        for p in sorted(folder.glob("*.md")):
            index.add(chunk_text(p.name, p.read_text(encoding="utf-8")))


@asynccontextmanager
async def lifespan(_: FastAPI):
    load_samples()
    yield


app = FastAPI(title="RAG Knowledge Assistant", version="1.0.0", lifespan=lifespan)


class AskIn(BaseModel):
    question: str = Field(min_length=3, max_length=2000)
    top_k: int = Field(default=4, ge=1, le=12)


class Source(BaseModel):
    id: str
    doc: str
    score: float
    preview: str


class AskOut(BaseModel):
    answer: str
    sources: list[Source]
    latency_ms: int


def read_text(name: str, data: bytes) -> str:
    ext = Path(name).suffix.lower()
    if ext not in ALLOWED:
        raise HTTPException(415, f"Unsupported file type {ext or '(none)'}. Upload .txt, .md or .pdf.")
    if ext == ".pdf":
        from pypdf import PdfReader

        return "\n\n".join((p.extract_text() or "") for p in PdfReader(io.BytesIO(data)).pages)
    return data.decode("utf-8", errors="replace")


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "chunks": len(index.chunks), "llm": generator.provider}


@app.post("/ingest")
async def ingest(file: UploadFile = File(...)) -> dict:
    data = await file.read()
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "File is larger than 10 MB. Split it and upload the parts.")
    text = read_text(file.filename or "upload.txt", data)
    if not text.strip():
        raise HTTPException(422, "No text found in the file. Scanned PDFs need OCR first.")
    chunks = chunk_text(file.filename or "upload", text, meta={"filename": file.filename})
    return {"doc": file.filename, "chunks_added": index.add(chunks), "total_chunks": len(index.chunks)}


@app.post("/ask", response_model=AskOut)
def ask(body: AskIn) -> AskOut:
    t0 = time.perf_counter()
    hits = index.search(body.question, k=body.top_k)
    answer = generator.answer(body.question, hits)
    return AskOut(
        answer=answer,
        sources=[Source(id=c.id, doc=c.doc_id, score=round(s, 4), preview=c.text[:200]) for c, s in hits],
        latency_ms=int((time.perf_counter() - t0) * 1000),
    )
