"""MCP server exposing booking tools to any MCP client (Claude Desktop, IDEs, agents).

Run over stdio:  python -m business_mcp.server
"""
from __future__ import annotations

import os

try:  # MCP Python SDK 2.x
    from mcp.server.mcpserver import MCPServer as Server
except ImportError:  # SDK 1.x
    from mcp.server.fastmcp import FastMCP as Server

from .booking import BookingError, BookingService

mcp = Server("business-tools")
svc = BookingService(os.getenv("BOOKING_DB", "bookings.db"))


def _safe(fn, *a, **kw):
    try:
        return fn(*a, **kw)
    except BookingError as e:
        return {"error": str(e)}


@mcp.tool()
def list_services() -> list[dict]:
    """List bookable services with duration in minutes and price in USD."""
    return svc.services()


@mcp.tool()
def check_availability(day: str, service: str) -> dict:
    """Free start times for a service on a day (YYYY-MM-DD). Closed on Sundays."""
    res = _safe(svc.availability, day, service)
    return res if isinstance(res, dict) else {"day": day, "service": service, "slots": res}


@mcp.tool()
def book_appointment(name: str, phone: str, service: str, start: str) -> dict:
    """Book a service. start is local time like 2026-12-01T10:00. Returns the booking or an error that says how to fix it."""
    return _safe(svc.book, name, phone, service, start)


@mcp.tool()
def cancel_appointment(booking_id: int, phone: str) -> dict:
    """Cancel a booking. The phone must match the one used to book."""
    return _safe(svc.cancel, booking_id, phone)


@mcp.tool()
def lookup_customer(phone: str) -> dict:
    """Find a customer by phone and show their last 10 bookings."""
    return _safe(svc.customer, phone)


@mcp.resource("business://hours")
def hours() -> str:
    """Opening hours, for the model to quote."""
    return "Monday to Saturday, 8:00 to 18:00. Closed Sundays. Emergency line answers 24/7."


if __name__ == "__main__":
    mcp.run()
