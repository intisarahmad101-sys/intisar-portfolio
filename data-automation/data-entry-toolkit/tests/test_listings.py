from __future__ import annotations

from pathlib import Path

import pytest
from openpyxl import load_workbook

from dataentry import listings
from dataentry.listings import LocalFetcher, PoliteFetcher, RobotsDisallowed, parse_page, scrape


def _start(samples_in: Path) -> str:
    return str(samples_in / "listings" / "page-1.html")


def test_parse_page_fields_and_next_link(samples_in: Path):
    items, nxt = parse_page((samples_in / "listings" / "page-1.html").read_text(encoding="utf-8"))
    assert nxt == "page-2.html"
    first = items[0].data
    assert first["name"] == "Harbor Lights Plumbing"
    assert first["rating"] == 4.8 and first["reviews"] == 212 and first["price_level"] == 2
    assert first["phone"] == "+15035550141"
    assert first["website"] == "https://harborlights.example.com"


def test_missing_fields_are_recorded_not_guessed(samples_in: Path):
    items, _ = parse_page((samples_in / "listings" / "page-1.html").read_text(encoding="utf-8"))
    pioneer = next(i for i in items if i.data["name"] == "Pioneer Drain & Sewer")
    assert pioneer.missing == ["phone", "website"]
    assert pioneer.data["phone"] is None and pioneer.data["website"] is None


def test_follows_pagination_and_drops_repeats(samples_in: Path):
    res = scrape(_start(samples_in), LocalFetcher())
    assert [p for p, _ in res.pages] == ["page-1.html", "page-2.html", "page-3.html"]
    assert res.raw_count == 13 and len(res.listings) == 12
    assert res.duplicates == [("Bridgeport Handyman Co.", "page-2.html")]


def test_max_pages_limit(samples_in: Path):
    res = scrape(_start(samples_in), LocalFetcher(), max_pages=1)
    assert len(res.pages) == 1 and len(res.listings) == 5


def test_custom_spec_without_ids():
    html = """<ul><li class="p"><b>Blue Mug</b><i>$12.00</i></li><li class="p"><b>Red Mug</b></li>
              <li class="p"><b>Blue Mug</b><i>$12.00</i></li></ul>"""
    spec = listings.ListingSpec(
        item="li.p", fields={"name": listings.FieldSpec("b"), "price_level": listings.FieldSpec("i")}
    )
    items, nxt = parse_page(html, spec)
    assert nxt is None
    assert [i.key for i in items] == ["blue mug|", "red mug|", "blue mug|"]


class _Resp:
    def __init__(self, text: str, status: int = 200):
        self.text = text
        self.status_code = status

    def raise_for_status(self) -> None:
        if self.status_code >= 400:
            raise RuntimeError(self.status_code)


class _Session:
    def __init__(self, pages: dict[str, _Resp]):
        self.pages = pages
        self.headers: dict[str, str] = {}
        self.calls: list[str] = []

    def get(self, url: str, timeout: float = 0) -> _Resp:
        self.calls.append(url)
        return self.pages.get(url, _Resp("", 404))


def test_polite_fetcher_respects_robots_and_sets_user_agent():
    session = _Session(
        {
            "https://dir.example/robots.txt": _Resp("User-agent: *\nDisallow: /private/\n"),
            "https://dir.example/list": _Resp("<html></html>"),
        }
    )
    f = PoliteFetcher(user_agent="TestBot/1.0", session=session, sleep=lambda s: None)
    assert session.headers["User-Agent"] == "TestBot/1.0"
    assert f.get("https://dir.example/list") == "<html></html>"
    with pytest.raises(RobotsDisallowed):
        f.get("https://dir.example/private/page")
    assert "https://dir.example/private/page" not in session.calls


def test_polite_fetcher_waits_between_requests_and_uses_crawl_delay():
    session = _Session(
        {
            "https://dir.example/robots.txt": _Resp("User-agent: *\nCrawl-delay: 5\n"),
            "https://dir.example/a": _Resp("a"),
            "https://dir.example/b": _Resp("b"),
        }
    )
    now = [100.0]
    slept: list[float] = []
    f = PoliteFetcher(session=session, min_delay=2.0, sleep=slept.append, clock=lambda: now[0])
    f.get("https://dir.example/a")
    now[0] += 1.0
    f.get("https://dir.example/b")
    assert slept == [4.0]


def test_polite_fetcher_without_robots_file_is_allowed():
    session = _Session({"https://open.example/x": _Resp("ok")})
    f = PoliteFetcher(session=session, sleep=lambda s: None)
    assert f.get("https://open.example/x") == "ok"


def test_outputs(tmp_path: Path, samples_in: Path):
    res, report = listings.run(_start(samples_in), tmp_path / "l.xlsx", tmp_path / "l.csv")
    wb = load_workbook(tmp_path / "l.xlsx")
    assert wb.sheetnames == ["Summary", "Listings", "Missing fields", "Pages", "QA"]
    assert wb["Listings"].max_row == 13
    assert wb["Missing fields"].max_row - 1 == report.flagged == 5
    assert (
        (tmp_path / "l.csv").read_text(encoding="utf-8").splitlines()[0].startswith("Business name,Category")
    )
    assert report.all_checks_passed and report.fixed == 11
