# MCP Business Tools Server

A [Model Context Protocol](https://modelcontextprotocol.io) server that lets an AI assistant check availability, book, cancel and look up customers for a home-services business, without giving the model direct database access.

```mermaid
sequenceDiagram
  participant User
  participant AI as AI assistant (MCP client)
  participant S as business-tools MCP server
  participant DB as SQLite
  User->>AI: "Can someone fix my AC tomorrow morning?"
  AI->>S: check_availability(day, "ac-repair")
  S->>DB: busy slots for that day
  S-->>AI: free start times
  AI->>User: "10:00 or 12:30?"
  User->>AI: "10:00, I'm Dana, 555-201-4433"
  AI->>S: book_appointment(...)
  S-->>AI: booking_id, price, end time
```

## Tools

| Tool | What it does |
|---|---|
| `list_services` | Services with duration and price |
| `check_availability` | Free start times for a service on a date; respects opening hours, existing bookings and past times |
| `book_appointment` | Validates name, phone and slot, then books; on a clash it returns the nearest free times |
| `cancel_appointment` | Cancels only when the phone matches the booking |
| `lookup_customer` | Customer and last 10 bookings by phone |
| resource `business://hours` | Opening hours the model can quote |

Design choices:

- **Domain logic is separate from the protocol layer** (`booking.py` vs `server.py`), so the rules are unit-tested without an MCP client.
- **Errors are returned, not raised,** with a message that tells the model how to fix the call ("Date must look like 2026-12-01"). Models recover from these on the next turn.
- **Phone numbers are normalised to E.164** before they touch the database.
- Works with MCP Python SDK 1.x (`FastMCP`) and 2.x (`MCPServer`).

## Run

```bash
pip install -e '.[dev]'
pytest -q                         # 8 tests
python -m business_mcp.server     # stdio transport
```

Claude Desktop / any MCP client config:

```json
{
  "mcpServers": {
    "business-tools": {
      "command": "python",
      "args": ["-m", "business_mcp.server"],
      "env": { "BOOKING_DB": "/data/bookings.db", "PYTHONPATH": "/path/to/mcp-business-tools/src" }
    }
  }
}
```
