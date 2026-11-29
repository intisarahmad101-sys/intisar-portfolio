from app.chunking import chunk_text
from app.retrieval import BM25, HashingEmbedder, HybridIndex


def build():
    idx = HybridIndex(HashingEmbedder(512))
    idx.add(chunk_text("billing", "Invoices are emailed on the first day of each month. Late payments incur a 2% fee."))
    idx.add(chunk_text("support", "Support is open weekdays from 9 to 5. Urgent tickets are answered within one hour."))
    idx.add(chunk_text("security", "Passwords must be rotated every 90 days and two-factor login is mandatory."))
    return idx


def test_relevant_document_ranks_first():
    hits = build().search("when are invoices emailed and is there a late fee?", k=2)
    assert hits[0][0].doc_id == "billing"


def test_embeddings_are_normalised_and_deterministic():
    e = HashingEmbedder(256)
    a, b = e.embed(["hello world", "hello world"])
    assert abs(float((a * a).sum()) - 1.0) < 1e-5 and (a == b).all()


def test_bm25_ignores_unknown_terms():
    bm = BM25()
    bm.add("alpha beta")
    assert bm.scores("zeta")[0] == 0


def test_empty_index_returns_nothing():
    assert HybridIndex().search("anything") == []
