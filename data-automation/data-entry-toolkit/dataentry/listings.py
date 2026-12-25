"""Job 3: business or product listings from web pages into a spreadsheet.

The parser is driven by a small spec of CSS selectors, so a new directory site means a
new spec, not new code. It follows "next page" links, keeps going when a listing is
missing a field (and records which field), drops listings repeated across pages, and
normalizes ratings, review counts, phone numbers and price levels.

Two ways to fetch pages:

* ``LocalFetcher`` reads saved HTML files (used by the tests and the samples).
* ``PoliteFetcher`` fetches a live site the polite way: it reads robots.txt and refuses
  disallowed pages, waits between requests, identifies itself with a clear User-Agent,
  and stops at a page limit. Only use it on sites whose terms allow it.
"""

from __future__ import annotations

import re
import time
import urllib.robotparser
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Protocol
from urllib.parse import urljoin, urlparse

import phonenumbers
from bs4 import BeautifulSoup, Tag

from .excel import REVIEW_FILL, new_workbook, write_qa_sheet, write_summary_sheet, write_table
from .parsing import collapse_spaces
from .qa import QAReport
from .tableio import write_csv


@dataclass(frozen=True)
class FieldSpec:
    selector: str
    attr: str | None = None  # read an attribute instead of the text


@dataclass(frozen=True)
class ListingSpec:
    item: str
    fields: dict[str, FieldSpec]
    next_page: str | None = None
    id_attr: str | None = None


DEFAULT_SPEC = ListingSpec(
    item="article.listing",
    fields={
        "name": FieldSpec(".listing-name"),
        "category": FieldSpec(".category"),
        "rating": FieldSpec(".stars"),
        "reviews": FieldSpec(".review-count"),
        "price_level": FieldSpec(".price-level"),
        "phone": FieldSpec("a.phone"),
        "address": FieldSpec("address"),
        "website": FieldSpec("a.website", attr="href"),
    },
    next_page="a[rel=next]",
    id_attr="data-id",
)

OUT_FIELDS = [
    "name",
    "category",
    "rating",
    "reviews",
    "price_level",
    "phone",
    "address",
    "website",
    "source_page",
]
OUT_HEADERS = [
    "Business name",
    "Category",
    "Rating",
    "Reviews",
    "Price level (1-4)",
    "Phone (E.164)",
    "Address",
    "Website",
    "Source page",
]
REQUIRED = ("name",)
EXPECTED = ("phone", "address", "website", "rating")


class Fetcher(Protocol):
    def get(self, url: str) -> str: ...


class LocalFetcher:
    """Reads saved HTML files; relative 'next page' links resolve next to the current file."""

    def get(self, url: str) -> str:
        path = Path(urlparse(url).path) if url.startswith("file:") else Path(url)
        return path.read_text(encoding="utf-8")


class RobotsDisallowed(RuntimeError):
    pass


class PoliteFetcher:
    """Live fetching with robots.txt, a delay between requests and an honest User-Agent."""

    def __init__(
        self,
        user_agent: str = "DataEntryToolkit/1.0 (listing export; contact via project page)",
        min_delay: float = 2.0,
        timeout: float = 20.0,
        session: Any | None = None,
        sleep: Callable[[float], None] = time.sleep,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        if session is None:
            import requests

            session = requests.Session()
        self.session = session
        self.session.headers.update({"User-Agent": user_agent})
        self.user_agent = user_agent
        self.min_delay = min_delay
        self.timeout = timeout
        self._sleep = sleep
        self._clock = clock
        self._last: float | None = None
        self._robots: dict[str, urllib.robotparser.RobotFileParser] = {}

    def _robots_for(self, url: str) -> urllib.robotparser.RobotFileParser:
        parts = urlparse(url)
        root = f"{parts.scheme}://{parts.netloc}"
        if root not in self._robots:
            rp = urllib.robotparser.RobotFileParser()
            resp = self.session.get(f"{root}/robots.txt", timeout=self.timeout)
            if resp.status_code >= 400:
                rp.parse([])  # no robots.txt: everything allowed
            else:
                rp.parse(resp.text.splitlines())
            self._robots[root] = rp
        return self._robots[root]

    def allowed(self, url: str) -> bool:
        return self._robots_for(url).can_fetch(self.user_agent, url)

    def crawl_delay(self, url: str) -> float:
        delay = self._robots_for(url).crawl_delay(self.user_agent)
        return max(self.min_delay, float(delay or 0))

    def get(self, url: str) -> str:
        if not self.allowed(url):
            raise RobotsDisallowed(f"robots.txt disallows {url}")
        wait = self.crawl_delay(url)
        if self._last is not None:
            elapsed = self._clock() - self._last
            if elapsed < wait:
                self._sleep(wait - elapsed)
        resp = self.session.get(url, timeout=self.timeout)
        self._last = self._clock()
        resp.raise_for_status()
        return str(resp.text)


@dataclass
class Listing:
    data: dict[str, Any]
    missing: list[str] = field(default_factory=list)
    key: str = ""
    fixes: int = 0  # phone numbers reformatted to E.164


@dataclass
class ScrapeResult:
    listings: list[Listing]
    pages: list[tuple[str, int]]  # (url, listings found on the page)
    duplicates: list[tuple[str, str]]  # (name, page where it repeated)
    raw_count: int


def _text(node: Tag, fs: FieldSpec) -> str | None:
    found = node.select_one(fs.selector)
    if found is None:
        return None
    if fs.attr:
        val = found.get(fs.attr)
        val = " ".join(val) if isinstance(val, list) else val
        if not val or val == "#":
            return None
        return collapse_spaces(val) or None
    return collapse_spaces(found.get_text(" ")) or None


def normalize(raw: dict[str, str | None], region: str = "US") -> dict[str, Any]:
    out: dict[str, Any] = dict(raw)
    rating = raw.get("rating")
    try:
        out["rating"] = round(float(rating), 1) if rating else None
    except ValueError:
        out["rating"] = None
    reviews = raw.get("reviews")
    m = re.search(r"[\d,]+", reviews or "")
    out["reviews"] = int(m.group(0).replace(",", "")) if m else None
    price = raw.get("price_level")
    out["price_level"] = len(price.strip()) if price and set(price.strip()) <= {"$", "£", "€"} else None
    phone = raw.get("phone")
    if phone:
        try:
            num = phonenumbers.parse(phone, region)
            out["phone"] = (
                phonenumbers.format_number(num, phonenumbers.PhoneNumberFormat.E164)
                if phonenumbers.is_valid_number(num)
                else phone
            )
        except phonenumbers.NumberParseException:
            out["phone"] = phone
    return out


def parse_page(html: str, spec: ListingSpec = DEFAULT_SPEC) -> tuple[list[Listing], str | None]:
    soup = BeautifulSoup(html, "html.parser")
    items = []
    for node in soup.select(spec.item):
        raw = {name: _text(node, fs) for name, fs in spec.fields.items()}
        data = normalize(raw)
        fixes = int(bool(raw.get("phone")) and data.get("phone") != raw.get("phone"))
        missing = [f for f in (*REQUIRED, *EXPECTED) if data.get(f) in (None, "")]
        key_attr = node.get(spec.id_attr) if spec.id_attr else None
        key = str(key_attr) if key_attr else f"{(data.get('name') or '').lower()}|{data.get('phone') or ''}"
        items.append(Listing(data=data, missing=missing, key=key, fixes=fixes))
    nxt = None
    if spec.next_page and (link := soup.select_one(spec.next_page)) is not None:
        href = link.get("href")
        nxt = str(href) if href else None
    return items, nxt


def scrape(
    start: str, fetcher: Fetcher, spec: ListingSpec = DEFAULT_SPEC, max_pages: int = 50
) -> ScrapeResult:
    url: str | None = start
    seen_urls: set[str] = set()
    seen_keys: set[str] = set()
    listings: list[Listing] = []
    pages: list[tuple[str, int]] = []
    duplicates: list[tuple[str, str]] = []
    raw_count = 0
    while url and url not in seen_urls and len(pages) < max_pages:
        seen_urls.add(url)
        items, nxt = parse_page(fetcher.get(url), spec)
        page_name = Path(urlparse(url).path).name or url
        pages.append((page_name, len(items)))
        raw_count += len(items)
        for item in items:
            if item.key in seen_keys:
                duplicates.append((str(item.data.get("name")), page_name))
                continue
            seen_keys.add(item.key)
            item.data["source_page"] = page_name
            listings.append(item)
        url = urljoin(url, nxt) if nxt else None
    return ScrapeResult(listings, pages, duplicates, raw_count)


def write_outputs(result: ScrapeResult, out_xlsx: Path, out_csv: Path, report: QAReport) -> None:
    rows = [[item.data.get(f) for f in OUT_FIELDS] for item in result.listings]
    write_csv(out_csv, OUT_HEADERS, rows)
    wb, summary = new_workbook()
    write_summary_sheet(
        summary,
        "Web listings to spreadsheet",
        report,
        [
            ("Listings", "One row per business; blank cells were not shown on the page (highlighted)"),
            ("Missing fields", "Which listings had no phone, address, website or rating"),
            ("Pages", "Every page visited and how many listings it had"),
            ("QA", "Checks run on the output"),
        ],
    )
    ws = wb.create_sheet("Listings")
    write_table(
        ws,
        OUT_HEADERS,
        rows,
        number_formats={"Rating": "0.0", "Reviews": "#,##0"},
        widths={"Business name": 30, "Address": 36, "Website": 36, "Category": 18},
        center=("Rating", "Reviews", "Price level (1-4)", "Source page"),
    )
    for r, item in enumerate(result.listings, start=2):
        for f in item.missing:
            ws.cell(row=r, column=OUT_FIELDS.index(f) + 1).fill = REVIEW_FILL
    miss = wb.create_sheet("Missing fields")
    write_table(
        miss,
        ["Business name", "Missing", "Source page"],
        [
            [i.data.get("name"), ", ".join(i.missing), i.data.get("source_page")]
            for i in result.listings
            if i.missing
        ],
        widths={"Business name": 30, "Missing": 30},
    )
    pages = wb.create_sheet("Pages")
    write_table(
        pages, ["Page", "Listings found"], [list(p) for p in result.pages], center=("Listings found",)
    )
    write_qa_sheet(wb.create_sheet("QA"), report)
    out_xlsx.parent.mkdir(parents=True, exist_ok=True)
    wb.save(out_xlsx)


def run(
    start: str,
    out_xlsx: Path,
    out_csv: Path,
    fetcher: Fetcher | None = None,
    spec: ListingSpec = DEFAULT_SPEC,
    max_pages: int = 50,
) -> tuple[ScrapeResult, QAReport]:
    result = scrape(start, fetcher or LocalFetcher(), spec, max_pages)
    report = QAReport(job="Web listings to spreadsheet", source=start)
    report.rows_in = result.raw_count
    report.rows_out = len(result.listings)
    report.fixed = sum(i.fixes for i in result.listings)
    report.flagged = sum(1 for i in result.listings if i.missing)
    report.check(
        "Followed pagination to the last page",
        len(result.pages) >= 1 and len(result.pages) < max_pages,
        f"{len(result.pages)} pages: " + ", ".join(f"{p} ({n})" for p, n in result.pages),
    )
    report.check(
        "Every listing has a name",
        all(i.data.get("name") for i in result.listings),
        f"{len(result.listings)} listings",
    )
    report.check(
        "Listings repeated across pages removed",
        result.raw_count == len(result.listings) + len(result.duplicates),
        f"{len(result.duplicates)} repeated: " + ", ".join(n for n, _ in result.duplicates)
        if result.duplicates
        else "none",
    )
    keys = [i.key for i in result.listings]
    report.check("No duplicate rows in the output", len(keys) == len(set(keys)), f"{len(keys)} unique")
    ratings_ok = all(i.data["rating"] is None or 0 <= i.data["rating"] <= 5 for i in result.listings)
    report.check("Ratings are between 0 and 5", ratings_ok)
    report.notes.append(
        f"{report.flagged} listings are missing at least one field; the page did not show it, "
        "so the cell is left blank and highlighted rather than guessed."
    )
    report.outputs += [out_xlsx.name, out_csv.name]
    write_outputs(result, out_xlsx, out_csv, report)
    return result, report
