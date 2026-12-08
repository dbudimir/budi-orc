#!/usr/bin/env python3
"""A/B cost comparison (Dec 8, 2026): the SAME prompt scripts run
in two conditions against fresh copies of the mock storefront.

  treatment — pinned OpenCode 2.4.5 WITH the budi-orc plugin,
              all-Claude loadout (scout Haiku 5.5, workhorse
              Sonnet 5.5, frontier Opus 5.5)
  control   — the same pinned build, NO plugin, session model
              pinned to Claude Sonnet 5.5 for every prompt

Cost source (identical both sides): per-step cost/tokens on the
assistant messages of the session, as reported by the provider
through OpenCode. Treatment additionally reports Jev spend
parsed from the plugin log.

Usage: python3 ab_compare.py [--only T1,C1,...]
Cells: T1 C1 (builder) · T2 C2 (incident) · T3 C3 (researcher)
Results print as a table and land in /tmp/budi-ab-results.json.
"""
import base64
import glob
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.request
import urllib.error

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
PINNED = os.path.expanduser("~/workspace/dev/opencode-v2-pinned")
PORT = 4170
SONNET = "anthropic/claude-sonnet-5.5"
HAIKU = "anthropic/claude-haiku-5.5"

sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
from dynamic_credentials import dynamic_credential_entry  # noqa: E402

FOOTER = ("http://localhost:7700/ in the site footer can we make the footer taller "
          "and spread out the social icons, the social icons are too close together")

OPUS = "anthropic/claude-opus-5.5"

RATCHET_LINE = [
    "restyle the site footer: make it taller, spread out the social icons, and add the css to the existing stylesheet",
    "@planner rethink the footer layout from scratch — it keeps breaking at narrow widths; design an approach that cannot break at any screen size and lay out the steps",
    "what files did you add the css to?",
    "where is the new information stored?",
    "change this to the brand color",
    "ok now implement the first step of your layout plan",
]

PROFILES = {
    "1": [
        "scope out what would be required to give users the option to select multiple voices in the app menu",
        "lets go with your reccomendatoins and stick with US voices for now",
        FOOTER,
        "where can I find the footer concepts in our app",
        "did you make the edit?",
    ],
    "3": [
        "what's the difference between the two footer concepts in the docs, and which one did we ship?",
        "how does the payment retry work in this app?",
        "should we use localStorage or cookies for the theme preference?",
        "what would break if we changed pageSize in the config?",
    ],
}


def profile_prompts(profile, proj):
    if profile != "2":
        return PROFILES[profile]
    def run_tests():
        r = subprocess.run(["node", "--test", "test/cart.test.js"], cwd=proj,
                           capture_output=True, text=True, timeout=60)
        return (r.stdout + r.stderr)[-2600:]
    first = run_tests()
    return [
        "the checkout tests are failing and I need to figure out why. here's the output:\n\n" + first,
        # second prompt is generated lazily by the caller via marker
        "__RERUN__",
    ]


class Rig:
    def __init__(self, tag, plugin):
        self.plugin = plugin
        self.dir = f"/tmp/budi-ab-{tag}"
        shutil.rmtree(self.dir, ignore_errors=True)
        self.proj = os.path.join(self.dir, "proj")
        self.home = os.path.join(self.dir, "data")
        shutil.copytree(os.path.join(REPO, "tools", "scenario-runner", "mock-project"), self.proj)
        if plugin:
            for name in ("plugin", "config", "tools"):
                shutil.copytree(os.path.join(REPO, name), os.path.join(self.proj, name))
            # All-Claude loadout: scout DeepSeek → Haiku (workhorse
            # and frontier already ship as Sonnet / Opus).
            mp = os.path.join(self.proj, "config", "models.json")
            models = json.load(open(mp))
            models["tiers"]["scout"]["active"] = HAIKU
            json.dump(models, open(mp, "w"), indent=2)
            os.makedirs(os.path.join(self.proj, ".opencode", "plugins"))
            with open(os.path.join(self.proj, ".opencode", "plugins", "budi-orc.ts"), "w") as f:
                f.write('export { default } from "../../plugin/budi-orc"\n')
            default_model = "openrouter/openai/gpt-4o-mini"
        else:
            default_model = f"openrouter/{SONNET}"
        with open(os.path.join(self.proj, "opencode.json"), "w") as f:
            json.dump({"provider": {"openrouter": {"options": {"apiKey": "{env:OPENROUTER_API_KEY}"}}},
                       "model": default_model}, f)
        _entry = dynamic_credential_entry("custom.openrouter")
        env = dict(os.environ, BUDI_ORC_HOME=self.home)
        env["OPENROUTER" "_API_KEY"] = _entry.get("surrogate")
        self.web = subprocess.Popen([sys.executable, "-m", "http.server", "7700"], cwd=self.proj,
                                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.out = open(os.path.join(self.dir, "serve.out"), "w")
        self.proc = subprocess.Popen([os.path.join(PINNED, "node_modules/.bin/opencode"),
                                      "serve", "--port", str(PORT)],
                                     cwd=self.proj, env=env, stdout=self.out, stderr=subprocess.STDOUT)
        time.sleep(10)
        pw = re.search(r"server password (\S+)", open(os.path.join(self.dir, "serve.out")).read()).group(1)
        self.auth = "Basic " + base64.b64encode(f"opencode:{pw}".encode()).decode()

    def call(self, method, path, body=None, timeout=90):
        req = urllib.request.Request(
            f"http://localhost:{PORT}{path}?directory={self.proj}",
            data=json.dumps(body).encode() if body is not None else None,
            method=method, headers={"Authorization": self.auth, "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=timeout) as x:
                raw = x.read()
                return x.status, json.loads(raw or b"{}")
        except urllib.error.HTTPError as e:
            return e.code, {}

    def session(self):
        _, r = self.call("POST", "/api/session", {})
        return r["data"]["id"]

    def set_model(self, sid, slug):
        """Simulate the user picking a model in OpenCode (the TUI pick).

        The V2 route wants the model nested — {"model": {"id", "providerID"}}
        — and answers 204. The flat {"modelID", "providerID"} shape returns
        400 and changes nothing (found Dec 8, 2026: the first C4/C4b pair ran
        all-Sonnet because the pick never landed, and call() swallowed the
        400). Assert the status so a broken pick can never pass silently.
        """
        status, _ = self.call("POST", f"/api/session/{sid}/model",
                              {"model": {"id": slug, "providerID": "openrouter"}})
        assert status in (200, 204), f"set_model({slug}) -> HTTP {status}"

    def served_by_prompt(self, sid):
        """Serving model per prompt, from the FINAL message list.

        The live message list lags in-flight turns, so a snapshot taken right
        after a prompt returns the previous turn's model (the first profile-4
        run reported Sonnet for all six prompts in every cell). Instead, group
        the completed session's steps by the user message that opened their
        turn; a turn's serving model is its last step's model.
        """
        _, r = self.call("GET", f"/api/session/{sid}/message")
        msgs = list(reversed(r.get("data", [])))  # list is newest-first
        groups, cur = [], None
        for m in msgs:
            # V2 list shape (probed Dec 8, 2026): a user message carries its
            # text at the TOP level ({id, text, time, type}); assistant steps
            # carry cost/model. (The prompt POST response wraps it in
            # payload.text instead — different shape, same endpoint family.)
            if m.get("cost") is None and m.get("text") is not None:
                cur = []
                groups.append(cur)
            elif m.get("cost") is not None and cur is not None:
                mid = m.get("model")
                cur.append(mid.get("id") if isinstance(mid, dict) else mid)
        return [g[-1] if g else None for g in groups]

    def prompt(self, sid, text, wait=300):
        self.call("POST", f"/api/session/{sid}/prompt", {"text": text})
        try:
            self.call("POST", f"/api/experimental/session/{sid}/wait", {}, timeout=wait)
        except Exception:
            pass

    def step_detail(self, sid):
        _, r = self.call("GET", f"/api/session/{sid}/message")
        out = []
        for m in r.get("data", []):
            if m.get("cost") is None:
                continue
            tools = []
            for part in m.get("content") or []:
                if isinstance(part, dict) and "tool" in (part.get("type") or ""):
                    tools.append(part.get("tool") or part.get("name") or part["type"])
            out.append({"model": m.get("model"), "finish": m.get("finish"), "tools": tools})
        return out

    def usage(self, sid):
        _, r = self.call("GET", f"/api/session/{sid}/message")
        cost = 0.0
        tok = {"input": 0, "output": 0, "cache_read": 0, "cache_write": 0}
        models = {}
        steps = 0
        for m in r.get("data", []):
            # V2 message shape: cost/tokens/model live at the top
            # level of assistant messages (probed Dec 8, 2026).
            c = m.get("cost")
            if c is None:
                continue
            steps += 1
            cost += c
            t = m.get("tokens") or {}
            tok["input"] += t.get("input", 0)
            tok["output"] += t.get("output", 0)
            cache = t.get("cache") or {}
            tok["cache_read"] += cache.get("read", 0)
            tok["cache_write"] += cache.get("write", 0)
            mid = m.get("model") or "?"
            if isinstance(mid, dict):
                mid = mid.get("id") or mid.get("modelID") or str(mid)
            models[mid] = models.get(mid, 0) + 1
        return {"cost": round(cost, 4), "tokens": tok, "steps": steps, "models": models}

    def jev_cost(self):
        files = glob.glob(os.path.join(self.home, "budi-orc-*.log"))
        if not files:
            return 0.0
        total = 0.0
        for line in open(files[0]):
            m = re.search(r"jev .*cost=\$?([\d.]+)", line)
            if m:
                total += float(m.group(1))
        return round(total, 4)

    def stop(self):
        self.proc.terminate()
        self.web.terminate()


def run_cell(cell):
    plugin = cell.startswith("T")
    profile = cell[1]
    rig = Rig(cell.lower(), plugin)
    try:
        sid = rig.session()
        if profile == "4":
            # The ratchet: treatment gets the @planner line verbatim;
            # the control user escalates by picking Opus in the UI
            # before prompt 2 (mention dropped — plain OpenCode has
            # no @planner) and never switches back.
            prompts = list(RATCHET_LINE) if plugin else \
                [RATCHET_LINE[0], RATCHET_LINE[1].replace("@planner ", "")] + RATCHET_LINE[2:]
        else:
            prompts = profile_prompts(profile, rig.proj)
        per_prompt = []
        t0 = time.time()
        for idx, p in enumerate(prompts):
            if p == "__RERUN__":
                r = subprocess.run(["node", "--test", "test/cart.test.js"], cwd=rig.proj,
                                   capture_output=True, text=True, timeout=60)
                p = "ran it again, here's what it says now:\n\n" + (r.stdout + r.stderr)[-2600:]
            if profile == "4" and not plugin and idx == 1:
                rig.set_model(sid, OPUS)
            tp = time.time()
            rig.prompt(sid, p)
            per_prompt.append(round(time.time() - tp, 1))
        wall = round(time.time() - t0, 1)
        u = rig.usage(sid)
        result = {"cell": cell, "condition": "plugin" if plugin else "control",
                  "profile": profile, "wall_s": wall, "per_prompt_s": per_prompt, **u,
                  "step_detail": rig.step_detail(sid)}
        if profile == "4":
            result["served"] = rig.served_by_prompt(sid)
        if profile == "2":
            fixture = open(os.path.join(REPO, "tools", "scenario-runner", "mock-project", "src", "cart.js")).read()
            current = open(os.path.join(rig.proj, "src", "cart.js")).read()
            result["bug_fixed"] = current != fixture
            r = subprocess.run(["node", "--test", "test/cart.test.js"], cwd=rig.proj,
                               capture_output=True, text=True, timeout=60)
            mp = re.search(r"ℹ pass (\d+)", r.stdout)
            mf = re.search(r"ℹ fail (\d+)", r.stdout)
            result["final_tests"] = {"pass": int(mp.group(1)) if mp else None,
                                     "fail": int(mf.group(1)) if mf else None}
        if plugin:
            result["jev_cost"] = rig.jev_cost()
            result["total_with_jev"] = round(u["cost"] + result["jev_cost"], 4)
        return result
    finally:
        rig.stop()


def main():
    only = None
    if "--only" in sys.argv:
        only = sys.argv[sys.argv.index("--only") + 1].split(",")
    cells = only or ["T1", "C1", "T2", "C2", "T3", "C3"]
    results = []
    for cell in cells:
        print(f"--- running {cell} ---", flush=True)
        results.append(run_cell(cell))
        print(json.dumps(results[-1]), flush=True)
    path = "/tmp/budi-ab-results.json"
    prior = []
    if os.path.exists(path):
        prior = [r for r in json.load(open(path)) if r["cell"] not in {x["cell"] for x in results}]
    json.dump(prior + results, open(path, "w"), indent=2)
    print(f"\nresults written to {path}")


if __name__ == "__main__":
    main()
