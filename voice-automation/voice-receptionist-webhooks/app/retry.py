"""Exponential backoff with full jitter for calls to flaky downstream APIs."""

from __future__ import annotations

import random
import time
from typing import Callable, TypeVar

T = TypeVar("T")


class TransientError(Exception):
    """Worth retrying: timeouts, 429, 5xx."""


class PermanentError(Exception):
    """Not worth retrying: bad request, auth failure, validation."""


def retry_call(
    fn: Callable[[], T],
    attempts: int = 4,
    base_delay: float = 0.5,
    max_delay: float = 8.0,
    retry_on: tuple[type[BaseException], ...] = (TransientError,),
    sleep: Callable[[float], None] = time.sleep,
    rand: Callable[[], float] = random.random,
) -> T:
    """Call ``fn`` until it succeeds, a non-retryable error is raised, or attempts run out.

    Delay before attempt n+1 is ``uniform(0, min(max_delay, base_delay * 2**(n-1)))``
    ("full jitter"), which spreads retries from many callers instead of synchronising them.
    """
    if attempts < 1:
        raise ValueError("attempts must be >= 1")
    for attempt in range(1, attempts + 1):
        try:
            return fn()
        except retry_on:
            if attempt == attempts:
                raise
            sleep(rand() * min(max_delay, base_delay * 2 ** (attempt - 1)))
    raise AssertionError("unreachable")  # pragma: no cover
