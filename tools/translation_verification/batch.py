"""Offline preparation and collection of OpenAI Responses Batch JSONL."""
import argparse
import json
from pathlib import Path


def obj(fields):
    return {"type": "object", "properties": fields, "required": list(fields), "additionalProperties": False}


S = {"type": "string"}
ERROR = obj({**dict.fromkeys(("segment_id", "category", "source_span", "incorrect_span", "replacement", "reason"), S),
             "severity": {"type": "string", "enum": ["critical", "high", "medium", "low", "ambiguous"]},
             "replacement": {"type": ["string", "null"]}, "confidence": {"type": "number"}, "requires_deeper_review": {"type": "boolean"}})
RESULT = obj({**dict.fromkeys(("job_id", "masechet", "amud", "language"), S), "daf": {"type": "integer"},
              "checked_segment_ids": {"type": "array", "items": S}, "errors": {"type": "array", "items": ERROR}})


AUDIT_RESULT = obj({"job_id": S, "verdict": {"type":"string","enum":["approve","reject","uncertain"]}, "reason":S})


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def rows(path):
    with path.open(encoding="utf-8") as source:
        for line in source:
            if line.strip():
                yield json.loads(line)


def export(jobs, dest, model, effort):
    dest.mkdir(parents=True, exist_ok=True)
    if any(dest.iterdir()):
        raise ValueError("use an empty export directory")
    seen = set()
    count = size = part = 0
    out = None
    try:
        for job in rows(jobs):
            jid = job["job_id"]
            if jid in seen:
                raise ValueError("duplicate job " + jid)
            seen.add(jid)
            prompt = job["prompt"] + "\n" + job.get("glossary", "")
            # Keep static instructions at the front. Only the text and coordinates go on the wire.
            if job.get("kind")=="audit":
                payload={k:job[k] for k in ("job_id","language","segment","context","proposal")}
                schema=AUDIT_RESULT
            else:
                payload = {k: job[k] for k in ("job_id", "masechet", "daf", "amud", "language")}
                for k in ("segments", "context"):
                    payload[k] = [{key: r[key] for key in ("id", "source", "target", "context_ids") if key in r}
                                  for r in job[k]]
                schema=RESULT
            body = {"model": model, "reasoning": {"effort": effort}, "store": False,
                    "instructions": prompt, "input": compact(payload),
                    "text": {"format": {"type": "json_schema", "name": "verification", "strict": True, "schema": schema}}}
            line = (compact({"custom_id": jid, "method": "POST", "url": "/v1/responses", "body": body}) + "\n").encode()
            if len(line) > 190_000_000:
                raise ValueError("one job exceeds file size limit")
            if out is None or count >= 50_000 or size + len(line) > 190_000_000:
                if out:
                    out.close()
                part += 1
                out = (dest / ("batch-%04d.jsonl" % part)).open("xb")
                count = size = 0
            out.write(line)
            count += 1
            size += len(line)
    finally:
        if out:
            out.close()
    return {"jobs": len(seen), "files": part}


def collect(provider_file, output, errors, effort, reviewer="openai-batch"):
    seen = set()
    with output.open("x", encoding="utf8") as out, errors.open("x", encoding="utf8") as failed:
        for row in rows(provider_file):
            jid = row["custom_id"]
            if jid in seen:
                raise ValueError("duplicate batch id " + jid)
            seen.add(jid)
            response = row.get("response") or {}
            body = response.get("body") or {}
            try:
                if row.get("error") or response.get("status_code") != 200 or body.get("status") != "completed":
                    raise ValueError("unsuccessful provider response")
                text = "".join(p["text"] for item in body["output"] for p in item.get("content", [])
                               if p.get("type") == "output_text")
                result = json.loads(text)
                if result["job_id"] != jid:
                    raise ValueError("job ID mismatch")
                usage = body.get("usage", {})
                envelope = {"model": body["model"], "reviewer": reviewer, "effort": effort, "result": result,
                            "usage": {"input_tokens": usage.get("input_tokens"), "output_tokens": usage.get("output_tokens"),
                                      "reasoning_tokens": (usage.get("output_tokens_details") or {}).get("reasoning_tokens"),
                                      "cached_tokens": (usage.get("input_tokens_details") or {}).get("cached_tokens")}}
                out.write(compact(envelope) + "\n")
            except (KeyError, TypeError, ValueError) as e:
                failed.write(compact({"job_id": jid, "reason": str(e), "request_id": response.get("request_id")}) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    subs = parser.add_subparsers(dest="action", required=True)
    p = subs.add_parser("export")
    p.add_argument("jobs", type=Path)
    p.add_argument("dir", type=Path)
    p.add_argument("--model", required=True)
    p.add_argument("--effort", required=True, choices=("low", "medium", "high"))
    p = subs.add_parser("collect")
    for name in ("provider_file", "output", "errors"):
        p.add_argument(name, type=Path)
    p.add_argument("--effort", required=True)
    p.add_argument("--reviewer", default="openai-batch", help="actual independent execution identity")
    a = parser.parse_args()
    if a.action == "export":
        print(compact(export(a.jobs, a.dir, a.model, a.effort)))
    else:
        collect(a.provider_file, a.output, a.errors, a.effort,a.reviewer)
