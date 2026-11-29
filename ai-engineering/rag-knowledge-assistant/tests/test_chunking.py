import pytest

from app.chunking import chunk_text, split_sentences


def test_sentences_split_on_terminal_punctuation():
    assert split_sentences("One. Two! Three?\n\nFour.") == ["One.", "Two!", "Three?", "Four."]


def test_chunks_respect_max_words_and_overlap():
    text = " ".join(f"Sentence number {i} has five words." for i in range(40))
    chunks = chunk_text("doc", text, max_words=30, overlap_words=10)
    assert len(chunks) > 1
    assert all(len(c.text.split()) <= 30 for c in chunks)
    # consecutive chunks share text
    assert chunks[0].text.split()[-6:] == chunks[1].text.split()[:6]


def test_long_sentence_is_hard_split():
    chunks = chunk_text("doc", "word " * 250, max_words=100, overlap_words=20)
    assert all(len(c.text.split()) <= 100 for c in chunks)


def test_invalid_settings_raise():
    with pytest.raises(ValueError):
        chunk_text("doc", "x", max_words=10, overlap_words=10)
