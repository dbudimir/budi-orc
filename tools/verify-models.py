#!/usr/bin/env python3
"""Verify every model slug in config/models.json against the live
OpenRouter catalog, and print current pricing.

Usage:
  verify-models.py [--config PATH] [--json]

Exit code 0 = every slug confirmed. Exit code 1 = at least one slug is
missing from the catalog (each missing slug is named, with near-match
suggestions when the catalog has similar ids).

Decision models (Jev) are hidden from the default catalog, so the
decisions listing is queried too and checked for the pinned Jev slug.

Auth: the OpenRouter credential is never read directly — a surrogate
is placed on the request and swapped for the real key on the way out
(same mechanism as the custom.openrouter connector helper).
"""
import json
import sys
import urllib.request

sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
from dynamic_credentials import add_surrogate_to_request, read_json_response

BASE = "https://openrouter.ai"
HOST = "openrouter.ai"


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        raise RuntimeError("redirect refused, verify the endpoint")


def get(path):
    req = urllib.request.Request(BASE + path, method="GET")
    add_surrogate_to_request(req, "custom.openrouter", allowed_hosts=[HOST])
    opener = urllib.request.build_opener(NoRedirect())
    with opener.open(req, timeout=30) as resp:
        return read_json_response(resp)


def collect_slugs(cfg):
    slugs = {}  # slug -> where it is referenced
    for tier, spec in cfg.get("tiers", {}).items():
        slugs[spec["active"]] = f"tiers.{tier}.active"
        for s in spec.get("pool", []):
            slugs[s] = f"tiers.{tier}.pool"
    for fam, sizes in cfg.get("families", {}).items():
        for size, s in sizes.items():
            slugs.setdefault(s, f"families.{fam}.{size}")
    return slugs


def near_matches(slug, catalog_ids):
    tail = slug.split("/")[-1].split("-")[0]
    return [i for i in catalog_ids if tail in i][:5]


def main():
    args = sys.argv[1:]
    config_path = "config/models.json"
    as_json = "--json" in args
    if "--config" in args:
        config_path = args[args.index("--config") + 1]

    cfg = json.load(open(config_path))
    catalog = {m["id"]: m for m in get("/api/v1/models").get("data", [])}
    decisions = {m["id"]: m for m in
                 get("/api/v1/models?output_modalities=decisions").get("data", [])}

    rows, missing = [], []
    for slug, where in sorted(collect_slugs(cfg).items()):
        m = catalog.get(slug)
        if m is None:
            missing.append((slug, where))
            continue
        p = m.get("pricing", {})
        rows.append({
            "slug": slug, "where": where,
            "input_per_m": round(float(p.get("prompt", 0)) * 1e6, 4),
            "output_per_m": round(float(p.get("completion", 0)) * 1e6, 4),
            "context": m.get("context_length"),
        })

    jev = cfg.get("jev")
    jev_ok = jev in decisions if jev else None
    if jev and not jev_ok:
        missing.append((jev, "jev (decisions catalog)"))

    if as_json:
        print(json.dumps({"ok": not missing, "models": rows,
                          "missing": [s for s, _ in missing]}, indent=2))
    else:
        print(f"{'slug':42s} {'$/M in':>8s} {'$/M out':>8s} {'context':>9s}  referenced by")
        for r in rows:
            print(f"{r['slug']:42s} {r['input_per_m']:8.2f} {r['output_per_m']:8.2f} "
                  f"{r['context']:>9,}  {r['where']}")
        if jev:
            print(f"{jev:42s} {'(decisions API — output free)':34s}  jev")
        for slug, where in missing:
            hint = near_matches(slug, catalog)
            print(f"MISSING: {slug} (referenced by {where})"
                  + (f" — similar: {', '.join(hint)}" if hint else ""), file=sys.stderr)
        if not missing:
            print(f"\nOK: {len(rows)} chat-model slugs + Jev confirmed against the live catalog.")
    return 1 if missing else 0


if __name__ == "__main__":
    sys.exit(main())
