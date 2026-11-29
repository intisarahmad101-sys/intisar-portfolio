import asyncio
import os

os.environ["BOOKING_DB"] = ":memory:"

from business_mcp import server  # noqa: E402


def test_tools_are_registered_with_descriptions():
    tools = asyncio.run(server.mcp.list_tools())
    names = {t.name for t in tools}
    assert {"list_services", "check_availability", "book_appointment", "cancel_appointment", "lookup_customer"} <= names
    assert all(t.description for t in tools)


def test_tool_returns_fixable_error_instead_of_raising():
    out = server.check_availability("01-12-2026", "ac-repair")
    assert "error" in out and "2026-12-01" in out["error"]
