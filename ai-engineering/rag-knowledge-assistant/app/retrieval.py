"""Hybrid retrieval: BM25 keyword scores + dense vectors, merged with reciprocal rank fusion."""
from __future__ import annotations

import hashlib
import math
import re
from collections import Counter
from typing import Protocol

import numpy as np

from .chunking import Chunk

_TOKEN = re.compile(r"[a-z0-9]+")
STOP = frozenset("a an and are as at be by for from has have how i in is it its of on or that the this to was were what when where which who why will with you your".split())


def tokenize(text: str) -> list[str]:
    return [t for t in _TOKEN.findall(text.lower()) if t not in STOP]


class Embedder(Protocol):
    dim: int

    def embed(self, texts: list[str]) -> np.ndarray: ...


class HashingEmbedder:
    """Offline embedder: signed feature hashing of unigrams and bigrams, L2-normalised.

    Good enough for tests and air-gapped demos; swap in SentenceTransformerEmbedder
    for semantic quality.
    """

    def __init__(self, dim: int = 1024):
        self.dim = dim

    def _vec(self, text: str) -> np.ndarray:
        v = np.zeros(self.dim, dtype=np.float32)
        toks = tokenize(text)
        feats = toks + [f"{a}_{b}" for a, b in zip(toks, toks[1:])]
        for f in feats:
            h = int.from_bytes(hashlib.blake2b(f.encode(), digest_size=8).digest(), "little")
            v[h % self.dim] += 1.0 if (h >> 63) & 1 else -1.0
        n = np.linalg.norm(v)
        return v / n if n else v

    def embed(self, texts: list[str]) -> np.ndarray:
        return np.vstack([self._vec(t) for t in texts]) if texts else np.zeros((0, self.dim), np.float32)


class SentenceTransformerEmbedder:
    def __init__(self, model: str = "sentence-transformers/all-MiniLM-L6-v2"):
        from sentence_transformers import SentenceTransformer  # optional dependency

        self._m = SentenceTransformer(model)
        self.dim = self._m.get_sentence_embedding_dimension()

    def embed(self, texts: list[str]) -> np.ndarray:
        return np.asarray(self._m.encode(texts, normalize_embeddings=True), dtype=np.float32)


class BM25:
    def __init__(self, k1: float = 1.5, b: float = 0.75):
        self.k1, self.b = k1, b
        self.docs: list[Counter] = []
        self.lens: list[int] = []
        self.df: Counter = Counter()

    def add(self, text: str) -> None:
        toks = tokenize(text)
        c = Counter(toks)
        self.docs.append(c)
        self.lens.append(len(toks))
        self.df.update(c.keys())

    def scores(self, query: str) -> np.ndarray:
        n = len(self.docs)
        out = np.zeros(n, dtype=np.float32)
        if not n:
            return out
        avg = sum(self.lens) / n or 1.0
        for term in set(tokenize(query)):
            df = self.df.get(term)
            if not df:
                continue
            idf = math.log(1 + (n - df + 0.5) / (df + 0.5))
            for i, d in enumerate(self.docs):
                tf = d.get(term, 0)
                if tf:
                    out[i] += idf * tf * (self.k1 + 1) / (tf + self.k1 * (1 - self.b + self.b * self.lens[i] / avg))
        return out


class HybridIndex:
    """In-memory index. The same interface is implemented on PostgreSQL/pgvector in store_pg.py."""

    def __init__(self, embedder: Embedder | None = None, rrf_k: int = 60):
        self.embedder = embedder or HashingEmbedder()
        self.rrf_k = rrf_k
        self.chunks: list[Chunk] = []
        self.vectors = np.zeros((0, self.embedder.dim), dtype=np.float32)
        self.bm25 = BM25()

    def add(self, chunks: list[Chunk]) -> int:
        if not chunks:
            return 0
        self.vectors = np.vstack([self.vectors, self.embedder.embed([c.text for c in chunks])])
        for c in chunks:
            self.chunks.append(c)
            self.bm25.add(c.text)
        return len(chunks)

    def search(self, query: str, k: int = 4) -> list[tuple[Chunk, float]]:
        if not self.chunks:
            return []
        dense = self.vectors @ self.embedder.embed([query])[0]
        sparse = self.bm25.scores(query)
        fused = np.zeros(len(self.chunks), dtype=np.float32)
        for scores in (dense, sparse):
            for rank, idx in enumerate(np.argsort(-scores)):
                if scores[idx] > 0:
                    fused[idx] += 1.0 / (self.rrf_k + rank + 1)
        order = [i for i in np.argsort(-fused) if fused[i] > 0][:k]
        return [(self.chunks[i], float(fused[i])) for i in order]
