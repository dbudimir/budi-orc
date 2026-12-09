#!/usr/bin/env python3
"""Field-data harvest export: bundle the plugin's own records for analysis.

Collects ONLY the budi-orc data dir (default ~/.local/share/budi-orc, or
$BUDI_ORC_HOME):
  - budi-orc-YYYY-MM.log   route decisions, switches, Jev calls, cost lines
  - sessions.json          persisted session/task state
  - reports/*.md           per-task reports (route, tier, model, session
                           cost ledger totals incl. cache read/write)

It never touches ~/.local/share/opencode (which holds OpenCode's own
database, including credentials) or any project files.

Usage:
  python3 export.py [--since YYYY-MM-DD] [--strip-text] [--out DIR]

--strip-text replaces task briefs in sessions.json and the reports'
Task lines with "[stripped]", keeping routes, models, and costs. Log
lines are decision records and are kept whole either way.

Output: a dated folder plus a .tar.gz beside it, and a manifest.json
listing what was collected. Send the .tar.gz for analysis.
"""
import argparse, json, os, re, shutil, sys, tarfile
from datetime import datetime, timezone

def data_dir():
    return os.environ.get("BUDI_ORC_HOME") or os.path.join(
        os.path.expanduser("~"), ".local", "share", "budi-orc")

def strip_json_briefs(obj):
    if isinstance(obj, dict):
        return {k: ("[stripped]" if "brief" in k.lower() and isinstance(v, str)
                    else strip_json_briefs(v)) for k, v in obj.items()}
    if isinstance(obj, list):
        return [strip_json_briefs(v) for v in obj]
    return obj

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--since", help="only include artifacts from this date (YYYY-MM-DD)")
    ap.add_argument("--strip-text", action="store_true", help="redact task briefs")
    ap.add_argument("--out", default=".", help="where to write the bundle (default: cwd)")
    a = ap.parse_args()

    src = data_dir()
    if not os.path.isdir(src):
        sys.exit(f"budi-orc data dir not found: {src}\n"
                 "Has the plugin run on this machine? Start OpenCode with the plugin installed first.")
    since = None
    if a.since:
        since = datetime.strptime(a.since, "%Y-%m-%d").replace(tzinfo=timezone.utc).timestamp()

    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    name = f"budi-orc-field-harvest-{stamp}"
    dest = os.path.join(a.out, name)
    os.makedirs(os.path.join(dest, "reports"), exist_ok=True)
    manifest = {"created": datetime.now(timezone.utc).isoformat(), "data_dir": src,
                "since": a.since, "strip_text": a.strip_text, "files": []}

    def take(path, arc):
        if since and os.path.getmtime(path) < since:
            return
        shutil.copy2(path, os.path.join(dest, arc))
        manifest["files"].append({"file": arc, "bytes": os.path.getsize(path)})

    for f in sorted(os.listdir(src)):
        if re.fullmatch(r"budi-orc-\d{4}-\d{2}\.log", f):
            take(os.path.join(src, f), f)
    sj = os.path.join(src, "sessions.json")
    if os.path.exists(sj):
        if a.strip_text:
            data = strip_json_briefs(json.load(open(sj)))
            out = os.path.join(dest, "sessions.json")
            json.dump(data, open(out, "w"), indent=2)
            manifest["files"].append({"file": "sessions.json", "bytes": os.path.getsize(out)})
        else:
            take(sj, "sessions.json")
    rdir = os.path.join(src, "reports")
    if os.path.isdir(rdir):
        for f in sorted(os.listdir(rdir)):
            if f.endswith(".md"):
                p = os.path.join(rdir, f)
                if since and os.path.getmtime(p) < since:
                    continue
                if a.strip_text:
                    text = open(p).read()
                    text = re.sub(r"^- \*\*Task:\*\* .*", "- **Task:** [stripped]",
                                  text, flags=re.M)
                    out = os.path.join(dest, "reports", f)
                    open(out, "w").write(text)
                    manifest["files"].append({"file": f"reports/{f}", "bytes": os.path.getsize(out)})
                else:
                    take(p, os.path.join("reports", f))

    json.dump(manifest, open(os.path.join(dest, "manifest.json"), "w"), indent=2)
    tar_path = os.path.join(a.out, name + ".tar.gz")
    with tarfile.open(tar_path, "w:gz") as tar:
        tar.add(dest, arcname=name)
    print(f"collected {len(manifest['files'])} files from {src}")
    print(f"bundle: {tar_path}")

if __name__ == "__main__":
    main()
