#!/usr/bin/env python3
"""Serve the local scanner and its optional 99 OVR integer optimizer."""
import argparse
import json
import secrets
import threading
import time
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
try:
    from scripts.extrema import Problem, optimize, remaining_points
except ModuleNotFoundError as exc:
    if exc.name not in ("scipy", "numpy"):
        raise
    Problem = None

jobs = {}
by_problem = {}
superseded_jobs = deque()
RESULT_RETENTION_SECONDS = 15 * 60
mutex = threading.Lock()
executor = ThreadPoolExecutor(max_workers=2)
remaining_slots = threading.BoundedSemaphore(2)
static_files = {"/", "/index.html", "/engine.js", "/data.js", "/seeds.js", "/badges-data.js",
                "/default-results.js", "/SOURCES.md", "/assets/basketball.jpg",
                "/assets/studio.js", "/assets/studio.css", "/assets/build-library.js", "/assets/share-card.js"}


def prune_superseded_jobs(now):
    # Both readers and writers call this while holding mutex.
    while superseded_jobs and superseded_jobs[0][0] <= now:
        _, jid = superseded_jobs.popleft()
        del jobs[jid]


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def json_reply(self, status, payload):
        data = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_HEAD(self):
        if urlsplit(self.path).path not in static_files:
            return self.send_error(HTTPStatus.NOT_FOUND)
        return super().do_HEAD()

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/api/capabilities":
            return self.json_reply(200, {"exact": Problem is not None, "remaining": Problem is not None})
        if path.startswith("/api/jobs/"):
            with mutex:
                prune_superseded_jobs(time.monotonic())
                job = jobs.get(path.split("/")[-1])
                result = None if job is None else dict(job["result"])
                if result and not result["done"]:
                    result["elapsed"] = round(time.monotonic()-job["start"],1)
            return self.json_reply(200 if result else 404, result or {"error":"任务不存在"})
        if path not in static_files:
            return self.send_error(HTTPStatus.NOT_FOUND)
        return super().do_GET()

    def do_POST(self):
        if self.path not in ("/api/optimize","/api/remaining"):
            return self.json_reply(404, {"error":"接口不存在"})
        if Problem is None:
            return self.json_reply(503, {"error":"精算需要 SciPy 和 NumPy"})
        host = self.headers.get("Host","")
        origin = self.headers.get("Origin")
        allowed = {f"127.0.0.1:{self.server.server_port}",f"localhost:{self.server.server_port}"}
        if host not in allowed or (origin and origin != "http://"+host):
            return self.json_reply(403, {"error":"只接受本地页面请求"})
        if self.headers.get_content_type() != "application/json":
            return self.json_reply(415, {"error":"需要 JSON 参数"})
        try:
            size = int(self.headers.get("Content-Length",0))
            if not 0 < size <= 4096:
                raise ValueError("参数大小不正确")
            request = json.loads(self.rfile.read(size))
            if self.path == "/api/remaining":
                if not remaining_slots.acquire(blocking=False):
                    return self.json_reply(429, {"error":"余量精算繁忙"})
                try:
                    result = remaining_points(request["body"],request["base"],request["locks"],request["seed"])
                finally:
                    remaining_slots.release()
                return self.json_reply(200,result)
            b, t, mode = request["body"], request["type"], request["mode"]
            problem = Problem(b,t,mode)
            seed = request.get("seed")
            if seed is not None and not problem.valid(seed):
                raise ValueError("候选模板未通过校验")
            key = (b["position"],b["height"],b["weight"],b["span"],t,mode)
        except (KeyError, ValueError, IndexError, TypeError):
            return self.json_reply(400, {"error":"请检查体型、目标类型及模板属性"})
        with mutex:
            now = time.monotonic()
            prune_superseded_jobs(now)
            prev_id = by_problem.get(key)
            previous = jobs.get(prev_id)
            if previous is not None:
                r = previous["result"]
                if not r["done"] or r.get("certified"):
                    return self.json_reply(200, {"job":prev_id})
                old = r.get("values")
                if old and (seed is None or problem.sign*sum(old)<problem.sign*sum(seed)):
                    seed = old
            if sum(not j["result"]["done"] for j in jobs.values())>=8:
                return self.json_reply(429, {"error":"精算队列已满，请稍后重试"})
            jid=secrets.token_hex(12)
            duration=2*previous["limit"] if previous else 30
            if previous:
                superseded_jobs.append((now + RESULT_RETENTION_SECONDS, prev_id))
            initial = {"done":False,"certified":False,"values":seed,"bound":None,
                       "points":sum(seed)-525 if seed else None,"elapsed":0}
            jobs[jid]={"result":initial,"limit":duration,"start":time.monotonic()}
            by_problem[key]=jid
        executor.submit(run_job,jid,problem,seed,duration)
        return self.json_reply(202, {"job":jid})


def run_job(jid,problem,seed,duration):
    def publish(value):
        with mutex:
            jobs[jid]["result"]=value
    try:
        publish(optimize(problem,seed,duration,publish))
    except Exception:
        publish({"done":True,"certified":False,"error":"求解器退出，可重新运行精算"})


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port",type=int,default=8277)
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1",args.port), Handler) as server:
        print(f"NBA 2K27 scanner http://127.0.0.1:{args.port}/",flush=True)
        server.serve_forever()
