"""Backend service.

Spawned as a child process by the Electron main process. Communicates
exclusively via JSON-line stdin/stdout (no HTTP server, no shared
filesystem state besides the SQLite DB and the credential files in
<userData>).

Wire protocol — one JSON object per line:

  Command         {"type": "rpc", "id": "<uuid>", "method": "...", "params": {...}}
  Response (ok)   {"type": "rpc", "id": "<uuid>", "ok": true, "result": {...}}
  Response (err)  {"type": "rpc", "id": "<uuid>", "ok": false, "error": "..."}
  Event           {"type": "event", "name": "...", "data": {...}}
  Log             {"type": "log", "level": "INFO", "source": "...", "msg": "..."}

Methods (called from Electron main):
  ping
  shutdown
"""
from __future__ import annotations

import asyncio
import contextlib
import io
import json
import logging
import logging.handlers
import os
import random
import re
import sys
import time
import traceback
from datetime import datetime, timezone
from pathlib import Path
from typing import Any




import threading
from kronos import forecast, ForecastError


# Keep model and library output off the RPC stream.
protocol = sys.stdout
sys.stdout = sys.stderr
forecast_lock = threading.Lock()

if __name__ == "__main__":
    sys.modules.setdefault("service", sys.modules[__name__])


_log_q: asyncio.Queue | None = None


class _StdoutHandler(logging.Handler):
    """Forward every log record up to the Electron parent as a JSON line."""

    def emit(self, record: logging.LogRecord) -> None:
        try:
            msg = self.format(record)
        except Exception:
            msg = record.getMessage()
        source = "backend"
        if record.name.startswith("trader"):
            source = "trader"
        elif record.name.startswith("scanner"):
            source = "whale" if "whale" in msg.lower()[:20] else "momentum"
        elif record.name.startswith("discord"):
            source = "discord"
        try:
            evt = {
                "type": "log",
                "level": record.levelname,
                "source": source,
                "msg": msg,
                "ts": datetime.now(timezone.utc).isoformat(),
            }
            sys.stdout.write(json.dumps(evt) + "\n")
            sys.stdout.flush()
        except Exception:
            pass


def _setup_logging() -> None:
    log_dir_base = os.environ.get("SIGNALDESK_USERDATA")
    if log_dir_base:
        log_dir = Path(log_dir_base) / "logs"
    else:
        log_dir = Path(__file__).resolve().parent / "logs"
    log_dir.mkdir(parents=True, exist_ok=True)
    fmt = logging.Formatter(
        "[%(asctime)s] %(levelname)-7s %(name)s: %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S",
    )
    root = logging.getLogger()
    root.setLevel(logging.INFO)
    fh = logging.handlers.RotatingFileHandler(
        log_dir / "backend.log", maxBytes=10 * 1024 * 1024,
        backupCount=5, encoding="utf-8",
    )
    fh.setFormatter(fmt)
    root.addHandler(fh)
    sh = _StdoutHandler()
    sh.setFormatter(fmt)
    root.addHandler(sh)
    # try:
        # import logscrub
        # logscrub.install(root)
    # except Exception:  # noqa: BLE001 — a missing scrubber is a selftest failure
        # pass
    logging.getLogger("httpx").setLevel(logging.WARNING)
    logging.getLogger("httpcore").setLevel(logging.WARNING)



_setup_logging()
logger = logging.getLogger("service")


class State:
    started_at: str = ""
STATE = State()



_stdout_lock = asyncio.Lock()

async def _send(message: dict) -> None:
    line = json.dumps(message, default=str) + "\n"
    async with _stdout_lock:
        out = sys.stdout
        out.write(line)
        if not getattr(out, "line_buffering", False):
            out.flush()


async def emit_event(name: str, data: Any = None) -> None:
    await _send({"type": "event", "name": name, "data": data})


async def respond_ok(req_id: str, result: Any = None) -> None:
    await _send({"type": "rpc", "id": req_id, "ok": True, "result": result})


async def respond_err(req_id: str, msg: str) -> None:
    await _send({"type": "rpc", "id": req_id, "ok": False, "error": msg})


async def run_forecast(request_id, params):
    result = error_message = None
    try:
        result = forecast(params)
    except ForecastError as e:
        await respond_err(request_id, str(e))
    except Exception as e:
        traceback.print_exc()
        await respond_err(request_id, str(e))
    finally:
        forecast_lock.release()
    await respond_ok(request_id, result)

async def _h_ping(_p: dict) -> dict:
    return {"pong": True, "ts": datetime.now(timezone.utc).isoformat()}




_HANDLERS = {
    "ping": _h_ping
}




async def _dispatch_request(req: dict) -> None:
    rid = req.get("id", "")
    method = req.get("method", "")
    params = req.get("params") or {}

    h = _HANDLERS.get(method)
    if not h:
        await respond_err(rid, f"unknown method: {method}")
        return
    try:
        result = await h(params)
        await respond_ok(rid, result)
    except Exception as e:
        logger.debug(
            f"RPC {method} failed: {e}\n{traceback.format_exc(limit=3)}"
        )
        await respond_err(rid, f"{type(e).__name__}: {e}")

_bg_tasks: set[asyncio.Task] = set()

async def _stdin_reader() -> None:
    loop = asyncio.get_event_loop()

    def _readline() -> str:
        return sys.stdin.readline()

    while True:
        line = await loop.run_in_executor(None, _readline)
        if not line:
            await asyncio.sleep(0.1)
            await _shutdown()
            return
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except Exception:
            continue
        if not isinstance(req, dict):
            continue
        if req.get("type") != "rpc":
            continue
        t = asyncio.create_task(_dispatch_request(req))
        _bg_tasks.add(t)
        t.add_done_callback(_bg_tasks.discard)
        
_shutting_down = False


async def _shutdown() -> None:
    global _shutting_down
    if _shutting_down:
        return
    _shutting_down = True
    await emit_event("backend:shutdown", {})
    sys.stdout.flush()
    await asyncio.sleep(0.1)
    os._exit(0)


async def _main():
    # send({"type": "event", "name": "backend:ready"})
    # for line in sys.stdin:
    #     try:
    #         message = json.loads(line)
    #     except ValueError:
    #         continue
    #     if not isinstance(message, dict) or message.get("type") != "rpc":
    #         continue
    #     request_id = message.get("id")
    #     method = message.get("method")
    #     if method == "shutdown":
    #         return
    #     if method == "ping":
    #         await _h_ping()
    #     elif method == "forecast":
    #         if not forecast_lock.acquire(blocking=False):
    #             await respond_err(str(request_id), "A forecast is already running.")
    #             continue
    #         threading.Thread(target=run_forecast, args=(request_id, message.get("params")), daemon=True).start()
    #     else:
    #         await respond_err(str(request_id), "Unknown Kronos request.")
    sys.stdout = io.TextIOWrapper(
        sys.stdout.buffer, encoding="utf-8", errors="replace", line_buffering=True
    )
    STATE.started_at = datetime.now(timezone.utc).isoformat()
    logger.info("Signal Desk backend starting")

    stdin_task = asyncio.create_task(_stdin_reader(), name="stdin_reader")
    
    await emit_event("backend:ready", {"startedAt": STATE.started_at})
    
    try:
        await stdin_task
    except Exception as e:
        logger.error(f"reader crashed: {e}")
    finally:
        await _shutdown()


if __name__ == "__main__":
    try:
        asyncio.run(_main())
    except KeyboardInterrupt:
        pass