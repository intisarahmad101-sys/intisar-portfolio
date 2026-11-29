"""PostgreSQL + pgvector persistence for chunks (production path).

Hybrid search in SQL: cosine distance on the vector column fused with
PostgreSQL full-text rank, using reciprocal rank fusion in one query.
"""
from __future__ import annotations

import json

from .chunking import Chunk
from .retrieval import Embedder

SCHEMA = """
CREATE EXTENSION IF NOT EXISTS vector;
CREATE TABLE IF NOT EXISTS chunks (
    id         text PRIMARY KEY,
    doc_id     text NOT NULL,
    idx        int  NOT NULL,
    body       text NOT NULL,
    meta       jsonb NOT NULL DEFAULT '{}',
    embedding  vector(%(dim)s) NOT NULL,
    tsv        tsvector GENERATED ALWAYS AS (to_tsvector('english', body)) STORED
);
CREATE INDEX IF NOT EXISTS chunks_embedding_hnsw ON chunks USING hnsw (embedding vector_cosine_ops);
CREATE INDEX IF NOT EXISTS chunks_tsv_gin ON chunks USING gin (tsv);
"""

HYBRID_SQL = """
WITH dense AS (
    SELECT id, row_number() OVER (ORDER BY embedding <=> %(q)s::vector) AS r
    FROM chunks ORDER BY embedding <=> %(q)s::vector LIMIT %(pool)s
), sparse AS (
    SELECT id, row_number() OVER (ORDER BY ts_rank_cd(tsv, plainto_tsquery('english', %(text)s)) DESC) AS r
    FROM chunks WHERE tsv @@ plainto_tsquery('english', %(text)s) LIMIT %(pool)s
)
SELECT c.id, c.doc_id, c.idx, c.body, c.meta,
       COALESCE(1.0/(60+d.r), 0) + COALESCE(1.0/(60+s.r), 0) AS score
FROM chunks c
LEFT JOIN dense d ON d.id = c.id
LEFT JOIN sparse s ON s.id = c.id
WHERE d.id IS NOT NULL OR s.id IS NOT NULL
ORDER BY score DESC LIMIT %(k)s;
"""


class PgVectorStore:
    def __init__(self, dsn: str, embedder: Embedder):
        import psycopg  # optional dependency, installed in the Docker image

        self.conn = psycopg.connect(dsn, autocommit=True)
        self.embedder = embedder
        self.conn.execute(SCHEMA % {"dim": embedder.dim})

    @staticmethod
    def _lit(vec) -> str:
        return "[" + ",".join(f"{x:.6f}" for x in vec) + "]"

    def add(self, chunks: list[Chunk]) -> int:
        vecs = self.embedder.embed([c.text for c in chunks])
        with self.conn.cursor() as cur:
            cur.executemany(
                "INSERT INTO chunks (id, doc_id, idx, body, meta, embedding) VALUES (%s,%s,%s,%s,%s,%s::vector) "
                "ON CONFLICT (id) DO UPDATE SET body = EXCLUDED.body, embedding = EXCLUDED.embedding",
                [(c.id, c.doc_id, c.index, c.text, json.dumps(c.meta), self._lit(v)) for c, v in zip(chunks, vecs)],
            )
        return len(chunks)

    def search(self, query: str, k: int = 4) -> list[tuple[Chunk, float]]:
        q = self._lit(self.embedder.embed([query])[0])
        rows = self.conn.execute(HYBRID_SQL, {"q": q, "text": query, "k": k, "pool": max(20, k * 5)}).fetchall()
        return [(Chunk(r[1], r[2], r[3], r[4]), float(r[5])) for r in rows]
