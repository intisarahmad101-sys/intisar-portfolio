"""Build the sample input files in samples/input/.

Everything here is fictional: vendors, customers, addresses, emails (example.com/.org/.net)
and phone numbers (US 555-01xx, UK 020 7946 0xxx and AU 0491 570 xxx ranges reserved for
drama and testing). Run from the project folder:

    pip install -r requirements-dev.txt
    python scripts/make_samples.py
"""

from __future__ import annotations

import csv
from pathlib import Path

from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4, letter
from reportlab.pdfgen import canvas

ROOT = Path(__file__).resolve().parents[1]
INPUT = ROOT / "samples" / "input"

NAVY = HexColor("#1F3A5F")
GREY = HexColor("#5B6573")
LIGHT = HexColor("#E8EEF5")


def money(sym: str, v: float) -> str:
    return f"{sym}{v:,.2f}"


# --------------------------------------------------------------------------- invoices

INVOICES = [
    dict(
        file="brightline_INV-1001.pdf",
        layout="classic",
        vendor="Brightline Office Supply Co.",
        address=["1450 Market Street, Suite 300", "Springfield, IL 62701"],
        number="INV-1001",
        date="03/14/2026",
        bill_to="Calder & Finch LLP",
        sym="$",
        tax_label="Tax",
        tax_rate=8.25,
        items=[
            ("Copy paper A4, 10 reams", 4, 42.50),
            ("Gel pens, box of 12", 6, 9.75),
            ("Desk organizer, bamboo", 3, 24.00),
            ("Toner cartridge TN-760", 2, 68.90),
        ],
    ),
    dict(
        file="northgate_print_7731.pdf",
        layout="classic",
        vendor="Northgate Print & Copy",
        address=["88 Harbor Road", "Portland, OR 97205"],
        number="NPC-7731",
        date="January 21, 2026",
        bill_to="Fernhill Dental Studio",
        sym="$",
        tax_label="Tax",
        tax_rate=0.0,
        items=[
            ("Business cards, 500 pcs", 2, 38.00),
            ("Tri-fold brochures, 250 pcs", 1, 145.00),
            ("Vinyl banner 6x2 ft", 1, 89.50),
        ],
    ),
    dict(
        file="cedar_pine_20418.pdf",
        layout="modern",
        vendor="Cedar & Pine Web Studio",
        address=["402 Alder Lane", "Boulder, CO 80302"],
        number="20418",
        date="2026-02-07",
        due="2026-03-09",
        bill_to="Oakline Physiotherapy",
        sym="$",
        tax_label="Sales tax",
        tax_rate=6.0,
        items=[
            ("Landing page design", 12, 65.00),
            ("Booking form integration", 5, 70.00),
            ("Hosting setup and SSL", 1, 120.00),
        ],
    ),
    dict(
        file="harborview_HV-0392.pdf",
        layout="modern",
        vendor="Harborview Cleaning Services Ltd",
        address=["17 Wharf Street", "Bristol BS1 4RN"],
        number="HV-0392",
        date="03/04/2026",
        due="03/05/2026",
        bill_to="Maple Court Lettings",
        sym="£",
        tax_label="VAT",
        tax_rate=20.0,
        items=[
            ("End of tenancy clean, 2-bed flat", 1, 240.00),
            ("Carpet steam clean, per room", 3, 35.00),
            ("Oven deep clean", 1, 55.00),
        ],
    ),
    dict(
        file="morning_ritual_R-55821.pdf",
        layout="receipt",
        vendor="Morning Ritual Coffee Roasters",
        address=["9 Elm Arcade", "Austin, TX 78701"],
        number="R-55821",
        date="7 Jan 2026 10:42",
        sym="$",
        tax_label="Sales tax",
        tax_rate=8.25,
        items=[("Coffee beans 1kg", 2, 18.50), ("Paper filters x100", 1, 6.00), ("Oat milk 1L", 3, 3.25)],
    ),
    dict(
        file="greenleaf_GL-88213.pdf",
        layout="receipt",
        vendor="Greenleaf Grocers",
        address=["31 Mill Lane", "York YO1 7HB"],
        number="GL-88213",
        date="18 Feb 2026 16:05",
        sym="£",
        tax_label="VAT",
        tax_rate=5.0,
        items=[("Office fruit box", 2, 14.50), ("Sparkling water 12pk", 2, 6.80), ("Biscuit tin", 1, 9.99)],
    ),
    # Stated subtotal does not match the line items: must be flagged, not silently trusted.
    dict(
        file="summit_it_SIT-4410.pdf",
        layout="classic",
        vendor="Summit IT Hardware",
        address=["2200 Ridge Parkway", "Denver, CO 80205"],
        number="SIT-4410",
        date="02/26/2026",
        bill_to="Calder & Finch LLP",
        sym="$",
        tax_label="Tax",
        tax_rate=7.0,
        stated_subtotal=1250.00,
        items=[
            ("27-inch monitor", 2, 289.00),
            ("USB-C docking station", 3, 139.00),
            ("Wireless keyboard and mouse", 3, 70.00),
        ],
    ),
    # No date printed on the document.
    dict(
        file="bluewater_BWL-2290.pdf",
        layout="modern",
        vendor="Bluewater Logistics",
        address=["5 Dockside Way", "Tacoma, WA 98421"],
        number="BWL-2290",
        date=None,
        due=None,
        bill_to="Fernhill Dental Studio",
        sym="$",
        tax_label="Sales tax",
        tax_rate=0.0,
        items=[("Pallet delivery, local", 2, 95.00), ("Liftgate service", 1, 35.00)],
    ),
    # Same invoice sent twice (a resend with a different file name).
    dict(
        file="brightline_resend_march.pdf",
        layout="classic",
        vendor="Brightline Office Supply Co.",
        address=["1450 Market Street, Suite 300", "Springfield, IL 62701"],
        number="INV-1001",
        date="03/14/2026",
        bill_to="Calder & Finch LLP",
        sym="$",
        tax_label="Tax",
        tax_rate=8.25,
        items=[
            ("Copy paper A4, 10 reams", 4, 42.50),
            ("Gel pens, box of 12", 6, 9.75),
            ("Desk organizer, bamboo", 3, 24.00),
            ("Toner cartridge TN-760", 2, 68.90),
        ],
    ),
    # Receipt without a subtotal line: subtotal is derived from the items.
    dict(
        file="quickfix_QF-1177.pdf",
        layout="receipt",
        vendor="Quickfix Hardware Store",
        address=["140 Main Street", "Columbus, OH 43215"],
        number="QF-1177",
        date="March 2, 2026",
        sym="$",
        tax_label="Sales tax",
        tax_rate=7.5,
        no_subtotal=True,
        items=[
            ("Cordless drill bits set", 1, 24.99),
            ("Wall anchors, 50 pack", 2, 5.49),
            ("Extension cord 25 ft", 1, 19.95),
        ],
    ),
]


def _totals(inv: dict) -> tuple[float, float, float]:
    sub = round(sum(q * p for _, q, p in inv["items"]), 2)
    stated = inv.get("stated_subtotal", sub)
    tax = round(stated * inv["tax_rate"] / 100, 2)
    return stated, tax, round(stated + tax, 2)


def _classic(c: canvas.Canvas, inv: dict) -> None:
    w, h = letter
    sym = inv["sym"]
    c.setFillColor(NAVY)
    c.setFont("Helvetica-Bold", 18)
    c.drawString(50, h - 60, inv["vendor"])
    c.setFont("Helvetica", 9)
    c.setFillColor(GREY)
    for i, line in enumerate(inv["address"]):
        c.drawString(50, h - 78 - i * 12, line)
    c.setFillColor(NAVY)
    c.setFont("Helvetica-Bold", 22)
    c.drawRightString(w - 50, h - 120, "INVOICE")
    c.setFillColor(HexColor("#000000"))
    c.setFont("Helvetica", 10)
    c.drawString(50, h - 150, f"Invoice No: {inv['number']}")
    if inv["date"]:
        c.drawString(50, h - 165, f"Date: {inv['date']}")
    c.drawString(50, h - 190, f"Bill To: {inv['bill_to']}")
    y = h - 230
    c.setFillColor(LIGHT)
    c.rect(45, y - 5, w - 90, 18, stroke=0, fill=1)
    c.setFillColor(NAVY)
    c.setFont("Helvetica-Bold", 10)
    c.drawString(50, y, "Description")
    c.drawRightString(360, y, "Qty")
    c.drawRightString(460, y, "Unit Price")
    c.drawRightString(w - 50, y, "Amount")
    c.setFillColor(HexColor("#000000"))
    c.setFont("Helvetica", 10)
    for desc, q, p in inv["items"]:
        y -= 20
        c.drawString(50, y, desc)
        c.drawRightString(360, y, f"{q:g}")
        c.drawRightString(460, y, money(sym, p))
        c.drawRightString(w - 50, y, money(sym, q * p))
    sub, tax, total = _totals(inv)
    y -= 35
    for label, value, bold in [
        ("Subtotal", sub, False),
        (f"{inv['tax_label']} ({inv['tax_rate']:g}%)", tax, False),
        ("Total", total, True),
    ]:
        c.setFont("Helvetica-Bold" if bold else "Helvetica", 11 if bold else 10)
        c.drawRightString(460, y, label)
        c.drawRightString(w - 50, y, money(sym, value))
        y -= 18
    c.setFont("Helvetica", 8)
    c.setFillColor(GREY)
    c.drawString(50, 60, "Payment due within 30 days. Thank you for your business.")


def _modern(c: canvas.Canvas, inv: dict) -> None:
    w, h = A4
    sym = inv["sym"]
    c.setFillColor(NAVY)
    c.rect(0, h - 110, w, 110, stroke=0, fill=1)
    c.setFillColor(HexColor("#FFFFFF"))
    c.setFont("Helvetica-Bold", 20)
    c.drawString(40, h - 55, inv["vendor"])
    c.setFont("Helvetica", 9)
    c.drawString(40, h - 75, "  ·  ".join(inv["address"]))
    c.setFillColor(HexColor("#000000"))
    c.setFont("Helvetica", 10)
    c.drawRightString(w - 40, h - 140, f"Invoice # {inv['number']}")
    if inv["date"]:
        c.drawRightString(w - 40, h - 155, f"Issue date: {inv['date']}")
    if inv.get("due"):
        c.drawRightString(w - 40, h - 170, f"Due date: {inv['due']}")
    c.setFont("Helvetica-Bold", 10)
    c.drawString(40, h - 140, "Billed to")
    c.setFont("Helvetica", 10)
    c.drawString(40, h - 155, inv["bill_to"])
    y = h - 215
    c.setStrokeColor(NAVY)
    c.line(40, y - 6, w - 40, y - 6)
    c.setFont("Helvetica-Bold", 10)
    c.drawString(40, y, "Item")
    c.drawRightString(330, y, "Qty")
    c.drawRightString(440, y, "Rate")
    c.drawRightString(w - 40, y, "Line total")
    c.setFont("Helvetica", 10)
    for desc, q, p in inv["items"]:
        y -= 22
        c.drawString(40, y, desc)
        c.drawRightString(330, y, f"{q:g}")
        c.drawRightString(440, y, money(sym, p))
        c.drawRightString(w - 40, y, money(sym, q * p))
    sub, tax, total = _totals(inv)
    y -= 40
    c.line(330, y + 14, w - 40, y + 14)
    for label, value, bold in [
        ("Subtotal", sub, False),
        (f"{inv['tax_label']} ({inv['tax_rate']:g}%)", tax, False),
        ("Amount due", total, True),
    ]:
        c.setFont("Helvetica-Bold" if bold else "Helvetica", 11 if bold else 10)
        c.drawString(340, y, label)
        c.drawRightString(w - 40, y, money(sym, value))
        y -= 18


def _receipt(c: canvas.Canvas, inv: dict) -> None:
    w, h = 260, 520
    c.setPageSize((w, h))
    c.setFont("Helvetica-Bold", 13)
    c.drawCentredString(w / 2, h - 40, inv["vendor"])
    c.setFont("Helvetica", 8)
    for i, line in enumerate(inv["address"]):
        c.drawCentredString(w / 2, h - 55 - i * 10, line)
    c.setFont("Helvetica-Bold", 11)
    c.drawCentredString(w / 2, h - 90, "RECEIPT")
    c.setFont("Helvetica", 8.5)
    c.drawString(20, h - 110, f"Receipt #: {inv['number']}")
    c.drawString(20, h - 122, f"Date: {inv['date']}")
    c.setDash(2, 2)
    c.line(20, h - 132, w - 20, h - 132)
    y = h - 148
    for desc, q, p in inv["items"]:
        c.drawString(20, y, f"{q:g} x {desc} @ {p:.2f}")
        c.drawRightString(w - 20, y, f"{q * p:.2f}")
        y -= 13
    c.line(20, y + 4, w - 20, y + 4)
    sub, tax, total = _totals(inv)
    y -= 12
    rows = [] if inv.get("no_subtotal") else [("Subtotal", sub)]
    rows += [(f"{inv['tax_label']} {inv['tax_rate']:g}%", tax)]
    for label, value in rows:
        c.drawString(20, y, label)
        c.drawRightString(w - 20, y, f"{value:.2f}")
        y -= 13
    c.setFont("Helvetica-Bold", 10)
    c.drawString(20, y - 2, "TOTAL")
    c.drawRightString(w - 20, y - 2, money(inv["sym"], total))
    c.setFont("Helvetica", 7.5)
    c.drawCentredString(w / 2, 30, "Thank you! Keep this receipt for returns.")


def make_invoices() -> None:
    out = INPUT / "invoices"
    out.mkdir(parents=True, exist_ok=True)
    for inv in INVOICES:
        size = A4 if inv["layout"] == "modern" else letter
        c = canvas.Canvas(str(out / inv["file"]), pagesize=size, invariant=1)
        c.setTitle(f"{inv['vendor']} {inv['number']}")
        c.setAuthor(inv["vendor"])
        c.setSubject("Fictional sample invoice for the data entry toolkit")
        c.setCreator("scripts/make_samples.py")
        {"classic": _classic, "modern": _modern, "receipt": _receipt}[inv["layout"]](c, inv)
        c.showPage()
        c.save()


# --------------------------------------------------------------------------- contacts

CONTACT_HEADERS = ["Name", "First", "Last", "Email", "Phone", "Company", "City", "Country"]
CONTACTS = [
    [
        "JOHN CARTER",
        "",
        "",
        "John.Carter@Example.com ",
        "(415) 555-0132",
        "harbor analytics",
        "san francisco",
        "USA",
    ],
    [
        "",
        "maria",
        "LOPEZ",
        "maria.lopez@example.org",
        "415.555.0147",
        "Harbor Analytics",
        "San Francisco",
        "US",
    ],
    [
        "Carter, John",
        "",
        "",
        "john.carter@example.com",
        "+1 415 555 0132",
        "Harbor Analytics Inc",
        "SF",
        "United States",
    ],
    ["priya nair", "", "", "priya.nair@example.net", "212-555-0198", "Lumen Legal", "New York", "U.S."],
    ["", "Ahmed", "Raza", "ahmed.raza@example", "2125550110", "Lumen Legal", "new york", "usa"],
    [
        "Sophie O'BRIEN",
        "",
        "",
        "sophie.obrien@example.co.uk",
        "020 7946 0958",
        "Thistle & Co",
        "London",
        "UK",
    ],
    [
        "",
        "liam",
        "mckenzie",
        "LIAM.MCKENZIE@EXAMPLE.CO.UK",
        "+44 20 7946 0018",
        "thistle & co",
        "london",
        "England",
    ],
    [
        "Emma van der Berg",
        "",
        "",
        "emma.vdberg@example.org",
        "07700 900123",
        "Northwind Studio",
        "Manchester",
        "United Kingdom",
    ],
    [
        "chloe nguyen",
        "",
        "",
        "chloe.nguyen@example.com.au",
        "0491 570 156",
        "Kookaburra Media",
        "sydney",
        "Australia",
    ],
    [
        "",
        "Jack",
        "Thompson",
        "jack.thompson@example.com.au",
        "+61 491 570 006",
        "Kookaburra Media",
        "Sydney",
        "AU",
    ],
    [
        "Daniel Kim",
        "",
        "",
        "daniel.kim@example.com",
        "(646) 555-0123",
        "Bright Path Tutoring",
        "Brooklyn",
        "USA",
    ],
    ["daniel  kim", "", "", "", "646 555 0123", "Bright Path Tutoring", "brooklyn", "usa"],
    [
        "Olivia Brown",
        "",
        "",
        "olivia.brown@example,com",
        "(503) 555-0161",
        "Fernhill Dental Studio",
        "Portland",
        "USA",
    ],
    ["", "Noah", "Wilson", "noah wilson@example.com", "503-555-0175", "Fernhill Dental", "Portland", "USA"],
    [
        "Ava Martinez",
        "",
        "",
        "ava.martinez@example.con",
        "(512) 555-0104",
        "Morning Ritual Coffee",
        "Austin",
        "USA",
    ],
    [
        "Ethan Clark",
        "",
        "",
        "ethan.clark@@example.com",
        "512.555.0189",
        "Morning Ritual Coffee",
        "austin",
        "USA",
    ],
    [
        "isabella rossi",
        "",
        "",
        "isabella.rossi@example.org",
        "+1 (720) 555-0142",
        "Cedar & Pine Web Studio",
        "Boulder",
        "USA",
    ],
    [
        "Isabela Rossi",
        "",
        "",
        "isabella.rossi@example.org",
        "",
        "Cedar and Pine Web Studio",
        "Boulder",
        "USA",
    ],
    ["Mason Lee", "", "", "mason.lee@example.net", "ext 204", "Summit IT Hardware", "Denver", "USA"],
    [
        "",
        "Grace",
        "Patel",
        "grace.patel@example.com",
        "(303) 555-0117",
        "Summit IT Hardware",
        "Denver",
        "usa",
    ],
    [
        "Lucas Wright",
        "",
        "",
        "lucas.wright@example.com",
        "(303) 555-0117",
        "Summit IT Hardware",
        "Denver",
        "USA",
    ],
    [
        "Hannah Scott",
        "",
        "",
        "hannah.scott@example.co.uk",
        "0117 496 0544",
        "Maple Court Lettings",
        "Bristol",
        "UK",
    ],
    [
        "hannah scott",
        "",
        "",
        "Hannah.Scott@example.co.uk",
        "+44 117 496 0544",
        "Maple Court Lettings",
        "bristol",
        "uk",
    ],
    ["Zoe Adams", "", "", "zoe.adams@example.com", "(614) 555-0133", "Quickfix Hardware", "Columbus", "USA"],
    [
        "",
        "Ryan",
        "Murphy-Hayes",
        "ryan.murphyhayes@example.com",
        "614 555 0166",
        "Quickfix Hardware",
        "Columbus",
        "USA",
    ],
    ["", "", "", "orders@example.com", "(614) 555-0199", "Quickfix Hardware", "Columbus", "USA"],
    [
        "Ella Turner",
        "",
        "",
        "ella.turner@example.org",
        "+1 206 555 0128",
        "Bluewater Logistics",
        "Tacoma",
        "USA",
    ],
    [
        "Ella Turner",
        "",
        "",
        "ella.turner@example.org",
        "+1 206 555 0128",
        "Bluewater Logistics",
        "Tacoma",
        "USA",
    ],
    [
        "Samuel Green",
        "",
        "",
        "sam.green@example.net",
        "(971) 555-0108",
        "Oakline Physiotherapy",
        "Portland",
        "USA",
    ],
    [
        "Sam Green",
        "",
        "",
        "samuel.green@example.net",
        "(971) 555-0108",
        "Oakline Physiotherapy",
        "Portland",
        "USA",
    ],
    [
        "",
        "Leah",
        "Fischer",
        "leah.fischer@example.org",
        "0491 570 110",
        "Wattle & Gum Design",
        "Melbourne",
        "Australia",
    ],
    [
        "Owen Price",
        "",
        "",
        "owen.price@example.co.uk",
        "020 7946 0345",
        "Northwind Studio",
        "Manchester",
        "UK",
    ],
    [
        "MIA HALL",
        "",
        "",
        "MIA.HALL@EXAMPLE.COM",
        "(415) 555-0170",
        "Harbor Analytics",
        "San Francisco",
        "USA",
    ],
    ["Henry Young", "", "", "henry.young@example.com", "555-0100", "Lumen Legal", "New York", "USA"],
    ["", "aria", "khan", "aria.khan@example.net", "+1 212 555 0156", "lumen legal", "New York", "USA"],
    [
        "Ben Foster",
        "",
        "",
        "ben.foster@example.org",
        "(720) 555-0177",
        "Cedar & Pine Web Studio",
        "Boulder",
        "USA",
    ],
]


def make_contacts() -> None:
    with (INPUT / "contacts_messy.csv").open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(CONTACT_HEADERS)
        w.writerows(CONTACTS)


# --------------------------------------------------------------------------- listings

LISTINGS = [
    # name, category, rating, reviews, phone, address, website, price
    (
        "Harbor Lights Plumbing",
        "Plumber",
        "4.8",
        "212 reviews",
        "(503) 555-0141",
        "120 SE Water Ave, Portland, OR",
        "https://harborlights.example.com",
        "$$",
    ),
    (
        "Rose City Electric",
        "Electrician",
        "4.6",
        "98 reviews",
        "503.555.0152",
        "77 NW 23rd Ave, Portland, OR",
        "https://rosecityelectric.example.com",
        "$$$",
    ),
    (
        "Pioneer Drain & Sewer",
        "Plumber",
        "4.1",
        "41 reviews",
        "",
        "3400 N Interstate Ave, Portland, OR",
        None,
        "$",
    ),
    (
        "Willamette HVAC Pros",
        "HVAC",
        "4.9",
        "305 reviews",
        "(503) 555-0110",
        "15 SW Naito Pkwy, Portland, OR",
        "https://willamettehvac.example.com",
        "$$",
    ),
    (
        "Bridgeport Handyman Co.",
        "Handyman",
        None,
        None,
        "(503) 555-0187",
        "910 NE Alberta St, Portland, OR",
        "https://bridgeport.example.com",
        "$",
    ),
    (
        "Cascade Roofing Group",
        "Roofer",
        "4.4",
        "1,024 reviews",
        "+1 503 555 0164",
        "2700 SE Powell Blvd, Portland, OR",
        "https://cascaderoofing.example.com",
        "$$$",
    ),
    (
        "Hawthorne Glass & Window",
        "Glazier",
        "4.7",
        "63 reviews",
        "(503) 555-0133",
        "",
        "https://hawthorneglass.example.com",
        None,
    ),
    (
        "Forest Park Locksmiths",
        "Locksmith",
        "3.9",
        "18 reviews",
        "503-555-0129",
        "4100 NW St Helens Rd, Portland, OR",
        None,
        "$$",
    ),
    (
        "Mt Tabor Painting",
        "Painter",
        "4.5",
        "77 reviews",
        "(503) 555-0171",
        "6000 SE Belmont St, Portland, OR",
        "https://mttaborpainting.example.com",
        "$$",
    ),
    (
        "Sellwood Garage Doors",
        "Garage doors",
        "4.2",
        "54 reviews",
        "(503) 555-0105",
        "8300 SE 13th Ave, Portland, OR",
        "https://sellwooddoors.example.com",
        "$$",
    ),
    (
        "Laurelhurst Landscaping",
        "Landscaper",
        "4.8",
        "140 reviews",
        "(503) 555-0193",
        "",
        "https://laurelhurstland.example.com",
        "$$$",
    ),
    (
        "Burnside Appliance Repair",
        "Appliance repair",
        "4.3",
        "89 reviews",
        "(503) 555-0148",
        "500 E Burnside St, Portland, OR",
        "https://burnsiderepair.example.com",
        "$",
    ),
]
PAGES = [LISTINGS[0:5], LISTINGS[4:9], LISTINGS[9:12]]  # page 2 repeats the last listing of page 1


def _card(item: tuple) -> str:
    name, cat, rating, reviews, phone, addr, site, price = item
    parts = [
        f'<article class="listing" data-id="{name.lower().replace(" ", "-").replace(".", "").replace("&", "and")}">',
        f'  <h2 class="listing-name"><a href="{site or "#"}">{name}</a></h2>',
        f'  <span class="category">{cat}</span>',
    ]
    if rating:
        parts.append(
            f'  <div class="rating" aria-label="Rated {rating} out of 5"><span class="stars">{rating}</span>'
            f' <span class="review-count">({reviews})</span></div>'
        )
    else:
        parts.append('  <div class="rating"><span class="new-badge">New listing</span></div>')
    if price:
        parts.append(f'  <span class="price-level">{price}</span>')
    if phone:
        parts.append(f'  <a class="phone" href="tel:{phone}">{phone}</a>')
    if addr:
        parts.append(f'  <address class="address">{addr}</address>')
    if site:
        parts.append(f'  <a class="website" href="{site}" rel="nofollow">Visit website</a>')
    parts.append("</article>")
    return "\n".join(parts)


def make_listings() -> None:
    out = INPUT / "listings"
    out.mkdir(parents=True, exist_ok=True)
    for i, items in enumerate(PAGES, start=1):
        nxt = f'<a class="next" rel="next" href="page-{i + 1}.html">Next page</a>' if i < len(PAGES) else ""
        prev = f'<a class="prev" rel="prev" href="page-{i - 1}.html">Previous</a>' if i > 1 else ""
        cards = "\n".join(_card(it) for it in items)
        html = f"""<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Home services in Portland, OR - page {i} | CityList (sample directory)</title></head>
<body>
<header><h1>Home services in Portland, OR</h1><p>Sample directory page used for testing. All businesses are fictional.</p></header>
<div class="ad-slot">Sponsored: Your ad here</div>
<main id="results">
{cards}
</main>
<nav class="pagination">{prev} <span class="current">Page {i} of {len(PAGES)}</span> {nxt}</nav>
</body>
</html>
"""
        (out / f"page-{i}.html").write_text(html, encoding="utf-8")


# --------------------------------------------------------------------------- import

IMPORT_HEADERS = [
    "Customer Name",
    "E-mail Address",
    "Phone #",
    "Signup Date",
    "Plan",
    "Monthly Fee",
    "Opt In",
    "Notes",
]
IMPORT_ROWS = [
    [
        "harper james",
        "harper.james@example.com",
        "(206) 555-0119",
        "01/12/2026",
        "growth",
        "$49.00",
        "Yes",
        "",
    ],
    [
        "Leo Bennett",
        "leo.bennett@example.org",
        "206.555.0183",
        "2026-01-15",
        "Starter",
        "19",
        "no",
        "referred",
    ],
    ["NORA ELLIS", "nora.ellis@example.net", "+1 206 555 0102", "Jan 18, 2026", "PRO", "99.00", "Y", ""],
    ["Caleb Reed", "caleb.reed@example", "(425) 555-0136", "19/01/2026", "Growth", "49", "1", ""],
    [
        "",
        "lily.ward@example.com",
        "425-555-0172",
        "2026-01-22",
        "Starter",
        "19.00",
        "",
        "name missing on form",
    ],
    [
        "Isaac Morgan",
        "isaac.morgan@example.com",
        "425 555 0158",
        "02/02/2026",
        "Enterprise",
        "250",
        "yes",
        "",
    ],
    ["Stella Price", "stella.price@example.org", "not given", "2026-02-03", "Growth", "forty-nine", "no", ""],
    ["Julian Cole", "JULIAN.COLE@EXAMPLE.COM", "(360) 555-0124", "Feb 5 2026", "pro", "$99", "TRUE", ""],
    [
        "Hazel Brooks",
        "hazel.brooks@example.net",
        "360-555-0190",
        "2026-02-31",
        "Starter",
        "19",
        "No",
        "bad date",
    ],
    [
        "Wyatt Gray",
        "wyatt.gray@example.com",
        "(360) 555-0115",
        "2026-02-09",
        "Growth",
        "49.00",
        "opted in",
        "",
    ],
    [
        "Aurora Hughes",
        "aurora.hughes@example.org",
        "+1 (509) 555-0163",
        "10 Feb 2026",
        "Starter",
        "19",
        "n",
        "",
    ],
    ["Miles Foster", "", "(509) 555-0145", "2026-02-11", "Pro", "99", "yes", "email missing"],
]


def make_import() -> None:
    with (INPUT / "client_export.csv").open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(IMPORT_HEADERS)
        w.writerows(IMPORT_ROWS)


if __name__ == "__main__":
    make_invoices()
    make_contacts()
    make_listings()
    make_import()
    print(f"Sample inputs written to {INPUT}")
