# RAG Knowledge Assistant

Ask questions about your company's documents and get answers that cite the exact passage they came from.

Upload `.txt`, `.md` or `.pdf` files; the service chunks them, indexes them for both keyword and semantic search, and answers with numbered citations. It runs fully offline by default and can use OpenAI, Azure OpenAI, Anthropic or a local model through Ollama.

```mermaid
flowchart LR
  U[Upload .pdf/.md/.txt] --> C[Sentence-aware chunking<br/>120 words, 30 overlap]
  C --> E[Embeddings]
  C --> K[BM25 keyword index]
  E --> V[(pgvector / in-memory)]
  Q[Question] --> H{Hybrid search}
  V --> H
  K --> H
  H -->|Reciprocal rank fusion| T[Top-k chunks]
  T --> G[LLM with citation prompt<br/>or extractive fallback]
  G --> A[Answer + sources]
```

## What it shows

| Area | Implementation |
|---|---|
| Chunking | Sentence-aware packing with word overlap; hard split for very long sentences (`app/chunking.py`) |
| Retrieval | BM25 + dense vectors merged with reciprocal rank fusion (`app/retrieval.py`) |
| Storage | In-memory for tests; PostgreSQL + pgvector with an HNSW index and full-text GIN index, hybrid ranking in one SQL query (`app/store_pg.py`) |
| Generation | Provider-agnostic: OpenAI-compatible APIs, Anthropic Messages API, or a no-model extractive answer (`app/llm.py`) |
| API | FastAPI with validation, file type and size checks, clear error messages (`app/main.py`) |
| Ops | Non-root Docker image with health check; Compose stack with pgvector and Ollama |

## Run it

```bash
pip install -r requirements-dev.txt
pytest -q                      # 12 tests
uvicorn app.main:app --reload  # http://localhost:8000/docs
```

```bash
curl -F file=@handbook.pdf localhost:8000/ingest
curl -s localhost:8000/ask -H 'content-type: application/json' \
     -d '{"question":"How much is the diagnostic fee?"}'
```

Full stack with a local model:

```bash
docker compose up -d && docker compose exec ollama ollama pull llama3.1:8b
```

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `LLM_PROVIDER` | `extractive` | `openai` (any OpenAI-compatible endpoint), `anthropic`, or `extractive` |
| `LLM_BASE_URL` | `https://api.openai.com/v1` | Point at Ollama (`http://ollama:11434/v1`), vLLM or Azure OpenAI |
| `LLM_MODEL` | `gpt-4o-mini` | Model name for the chosen provider |
| `LLM_API_KEY` | empty | API key, if the provider needs one |

The two files in `sample_docs/` are sample content used by the tests.
