"""Structured JSON logs + request-id correlation + lightweight in-process metrics (served at /metrics).
JSON logs drop straight into Splunk / Datadog / Azure Monitor without parsing rules."""
from __future__ import annotations

import json
import logging
import sys
import time
import uuid
from collections import defaultdict
from contextvars import ContextVar

request_id: ContextVar[str] = ContextVar("request_id", default="-")
_STD = set(vars(logging.makeLogRecord({})).keys()) | {"message", "asctime"}


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        out = {"ts": self.formatTime(record, "%Y-%m-%dT%H:%M:%S"), "level": record.levelname, "logger": record.name,
               "msg": record.getMessage(), "request_id": request_id.get()}
        out.update({k: v for k, v in vars(record).items() if k not in _STD})
        if record.exc_info:
            out["exc"] = self.formatException(record.exc_info)
        return json.dumps(out, default=str)


def setup_logging(level: str = "INFO") -> None:
    h = logging.StreamHandler(sys.stdout)
    h.setFormatter(JsonFormatter())
    root = logging.getLogger()
    root.handlers[:] = [h]
    root.setLevel(level)
    logging.getLogger("uvicorn.access").disabled = True  # replaced by our access log below


class Metrics:
    def __init__(self):
        self.started = time.time()
        self.requests = defaultdict(int)
        self.errors = defaultdict(int)
        self.latency_ms = defaultdict(list)

    def observe(self, route: str, status: int, ms: float):
        self.requests[route] += 1
        if status >= 500:
            self.errors[route] += 1
        lst = self.latency_ms[route]
        lst.append(ms)
        if len(lst) > 500:
            del lst[:250]

    def snapshot(self) -> dict:
        def p95(v):
            s = sorted(v)
            return round(s[int(0.95 * (len(s) - 1))], 1) if s else 0
        return {"uptime_s": round(time.time() - self.started), "total_requests": sum(self.requests.values()),
                "routes": {r: {"count": c, "errors_5xx": self.errors[r], "p95_ms": p95(self.latency_ms[r])}
                           for r, c in sorted(self.requests.items())}}


metrics = Metrics()


async def request_middleware(request, call_next):
    rid = request.headers.get("x-request-id") or uuid.uuid4().hex[:12]
    token = request_id.set(rid)
    t0 = time.perf_counter()
    log = logging.getLogger("supplyguard.access")
    try:
        response = await call_next(request)
    except Exception:
        log.exception("unhandled error", extra={"path": request.url.path})
        raise
    finally:
        request_id.reset(token)
    ms = (time.perf_counter() - t0) * 1000
    route = request.scope.get("route")
    path = getattr(route, "path", request.url.path)
    metrics.observe(f"{request.method} {path}", response.status_code, ms)
    response.headers["x-request-id"] = rid
    log.info("request", extra={"method": request.method, "path": request.url.path, "status": response.status_code,
                               "ms": round(ms, 1), "rid": rid})
    return response
