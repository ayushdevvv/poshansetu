from datetime import datetime, timezone

def utcnow() -> datetime:
    """Return a naive UTC datetime for SQL columns defined without timezone support."""
    return datetime.now(timezone.utc).replace(tzinfo=None)
