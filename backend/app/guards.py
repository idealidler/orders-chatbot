"""Zero-dependency, thread-safe rate limiting and TTL/LRU query caching."""
from collections import OrderedDict, deque
import copy
import hashlib
import json
import threading
import time
from typing import Sequence


class SlidingWindowRateLimiter:
    """Simple per-key sliding-window rate limiter."""

    def __init__(self, max_requests: int, window_seconds: int) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def allow(self, key: str) -> tuple[bool, int]:
        """Return (allowed, retry_after_seconds)."""
        if self.max_requests <= 0 or self.window_seconds <= 0:
            return True, 0
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            bucket = self._hits.setdefault(key, deque())
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= self.max_requests:
                retry_after = max(1, int(bucket[0] + self.window_seconds - now) + 1)
                return False, retry_after
            bucket.append(now)
            # Periodically prune empty keys to avoid unbounded growth.
            if len(self._hits) > 2048:
                empty_keys = [k for k, dq in self._hits.items() if not dq]
                for k in empty_keys:
                    del self._hits[k]
            return True, 0

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


class QueryCache:
    """Bounded LRU + TTL cache for verified query responses."""

    def __init__(self, max_entries: int, ttl_seconds: int) -> None:
        self.max_entries = max_entries
        self.ttl_seconds = ttl_seconds
        self._entries: OrderedDict[str, tuple[float, dict]] = OrderedDict()
        self._lock = threading.Lock()

    @staticmethod
    def build_key(
        *,
        model: str,
        reasoning_effort: str | None,
        question: str,
        history: Sequence[dict[str, str]],
    ) -> str:
        payload = {
            "model": model,
            "reasoning_effort": reasoning_effort,
            "question": " ".join(question.strip().lower().split()),
            "history": [
                {
                    "question": " ".join((t.get("question") or "").strip().lower().split()),
                    "sql": (t.get("sql") or "").strip(),
                }
                for t in history
            ],
        }
        encoded = json.dumps(payload, sort_keys=True).encode("utf-8")
        return hashlib.sha256(encoded).hexdigest()

    def get(self, key: str) -> dict | None:
        if self.max_entries <= 0 or self.ttl_seconds <= 0:
            return None
        now = time.monotonic()
        with self._lock:
            item = self._entries.get(key)
            if item is None:
                return None
            expires_at, value = item
            if expires_at <= now:
                del self._entries[key]
                return None
            self._entries.move_to_end(key)
            return copy.deepcopy(value)

    def set(self, key: str, value: dict) -> None:
        if self.max_entries <= 0 or self.ttl_seconds <= 0:
            return
        expires_at = time.monotonic() + self.ttl_seconds
        with self._lock:
            self._entries[key] = (expires_at, copy.deepcopy(value))
            self._entries.move_to_end(key)
            while len(self._entries) > self.max_entries:
                self._entries.popitem(last=False)

    def clear(self) -> None:
        with self._lock:
            self._entries.clear()
