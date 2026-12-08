#!/usr/bin/env python3
"""Decision scenario runner (plans/decision-scenarios.md).

Drives real prompts through the pinned OpenCode build running the
repo's plugin, and asserts on the plugin's own evidence: log lines,
sessions.json, report/capture files, and the dispatched prompt
text. Jev-dependent expectations are invariants — the outcome must
be consistent with Jev's logged probabilities and the configured
jevAuthority bars — never exact probabilities.

Usage: run.py [--only S1,S5,S16] [--keep]
Requires: the pinned OpenCode install (opencode-v2-pinned) and an
OpenRouter key resolvable by the Muse dynamic-credential helper
(the same surrogate flow as the other live harnesses).
"""
import base64, glob, json, os, re, shutil, subprocess, sys, time
import urllib.request, urllib.error

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
PINNED = os.path.expanduser("~/workspace/dev/opencode-v2-pinned")
PORT = 4160

sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
from dynamic_credentials import dynamic_credential_entry  # noqa: E402

VOICE_SCOPE = ("new task.. can we scope out what would be required to give users the option "
               "to select multiple voices in the app menu? I'd like to support 3 to 5 voices")
FOOTER = ("http://localhost:7700/ in the site footer can we make the footer taller "
          "and spread out the icons a bit more please")
CAROUSEL = ("on the home page we have left and right arrows for the carousel "
            "http://localhost:7700/ but I would like to use the down and up arrows "
            "to go through each section")


class Harness:
    def __init__(self, tag, with_capture=True):
        self.dir = f"/tmp/budi-scenarios-{tag}"
        shutil.rmtree(self.dir, ignore_errors=True)
        self.proj = os.path.join(self.dir, "proj")
        self.home = os.path.join(self.dir, "data")
        for name in ("plugin", "config") + (("tools",) if with_capture else ()):
            shutil.copytree(os.path.join(REPO, name), os.path.join(self.proj, name))
        # The mock project is the working directory's content: the
        # prompts reference its real files (footer concepts doc,
        # settings toggle, checkout flow, maxRetry), so decisions
        # and edits happen against something shaped like real work.
        shutil.copytree(os.path.join(REPO, "tools", "scenario-runner", "mock-project"),
                        self.proj, dirs_exist_ok=True)
        os.makedirs(os.path.join(self.proj, ".opencode", "plugins"))
        with open(os.path.join(self.proj, ".opencode", "plugins", "budi-orc.ts"), "w") as f:
            f.write('export { default } from "../../plugin/budi-orc"\n')
        with open(os.path.join(self.proj, "opencode.json"), "w") as f:
            json.dump({"provider": {"openrouter": {"options": {"apiKey": "{env:OPENROUTER_API_KEY}"}}},
                       "model": "openrouter/openai/gpt-4o-mini"}, f)
        env = dict(os.environ,
                   OPENROUTER_API_KEY=dynamic_credential_entry("custom.openrouter")["surrogate"],
                   BUDI_ORC_HOME=self.home)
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

    def prompt(self, sid, text, wait=45):
        # The POST response carries the created user message,
        # whose payload text is the DISPATCHED text (after the
        # plugin's prompt hook) — the authoritative record of what
        # the model received, notes included. (The message-list
        # endpoint lags in-flight turns and cannot be trusted for
        # this; verified Dec 8, 2026 while probing decision 27.)
        _, r = self.call("POST", f"/api/session/{sid}/prompt", {"text": text})
        dispatched = (r.get("data") or {}).get("payload", {}).get("text")
        try:
            self.call("POST", f"/api/experimental/session/{sid}/wait", {}, timeout=wait)
        except Exception:
            pass
        return dispatched

    def log(self):
        files = glob.glob(os.path.join(self.home, "budi-orc-*.log"))
        return open(files[0]).read() if files else ""

    def user_texts(self, sid):
        _, r = self.call("GET", f"/api/session/{sid}/message")
        out = []
        for m in r.get("data", []):
            txt = m.get("text") or " ".join(
                p.get("text", "") for p in (m.get("content") or []) if isinstance(p, dict))
            if m.get("type") == "user" or "budi-orc" in txt:
                out.append(txt)
        return out

    def sessions_state(self):
        p = os.path.join(self.home, "sessions.json")
        return json.load(open(p)) if os.path.exists(p) else {}

    def stop(self):
        self.proc.terminate()


def jev_continuity(log_slice):
    """Top probability of Jev's continuity new-task answer in the slice, or None."""
    best = None
    for m in re.finditer(r"jev answers (\{.*?\}) cost=", log_slice):
        try:
            a = json.loads(m.group(1)).get("continuity")
        except Exception:
            continue
        if a:
            best = a["probabilities"].get("new-task", 0) if a["choice"] == "new-task" else 0.0
    return best


def jev_newtask_p(log_slice):
    """Raw new-task probability of Jev's continuity answer, whatever it
    chose — S21 needs the number itself, not just the chosen option."""
    best = None
    for m in re.finditer(r"jev answers (\{.*?\}) cost=", log_slice):
        try:
            a = json.loads(m.group(1)).get("continuity")
        except Exception:
            continue
        if a:
            best = a["probabilities"].get("new-task")
    return best


def serving_model(h, sid):
    """The model that served the session's latest assistant step,
    from the message list (V2 messages carry model at top level)."""
    _, r = h.call("GET", f"/api/session/{sid}/message")
    for m in reversed(r.get("data", [])):
        if m.get("cost") is not None:
            mid = m.get("model")
            if isinstance(mid, dict):
                return mid.get("id")
            return mid
    return None


def served_by_prompt(h, sid):
    """Serving model per prompt, from the FINAL message list.

    The live message list lags in-flight turns, so a snapshot taken right
    after a prompt can return the previous turn's model (the first S24/S25
    baseline reported stale models). Group the completed session's steps by
    the user message that opened their turn; a turn's serving model is its
    last step's model.
    """
    _, r = h.call("GET", f"/api/session/{sid}/message")
    msgs = list(reversed(r.get("data", [])))  # list is newest-first
    groups, cur = [], None
    for m in msgs:
        # V2 list shape (probed Dec 8, 2026): a user message carries its
        # text at the TOP level ({id, text, time, type}); assistant steps
        # carry cost/model.
        if m.get("cost") is None and m.get("text") is not None:
            cur = []
            groups.append(cur)
        elif m.get("cost") is not None and cur is not None:
            mid = m.get("model")
            cur.append(mid.get("id") if isinstance(mid, dict) else mid)
    return [g[-1] if g else None for g in groups]


def tier_of(slug):
    """Map a serving slug to its tier via the repo config's actives, so
    scenario expectations are tier-based, not slug-based (the suite's scout
    is DeepSeek, the user's local scout is Haiku — both are 'scout')."""
    if not slug:
        return None
    cfg = json.loads((REPO / "config" / "models.json").read_text())
    for tier, t in cfg.get("tiers", {}).items():
        if t.get("active") == slug:
            return tier
    return None


def continuity_lines(log_slice):
    return [l.split("] ", 1)[1] for l in log_slice.splitlines() if "continuity " in l]


RESULTS = []


def report(sid_name, ok, evidence):
    RESULTS.append((sid_name, ok))
    print(f"[{'PASS' if ok else 'FAIL'}] {sid_name}")
    for e in evidence[:4]:
        print(f"       {e[:130]}")


def report_probe(sid_name, tripped, evidence):
    """A probe is a tripwire on an external behavior, not a test of
    this code: its expected state does not count in the pass rate,
    and its unexpected state does not fail the suite — it means the
    world changed and the design assumptions need re-review."""
    RESULTS.append((sid_name, "tripped" if tripped else "probe"))
    print(f"[{'PROBE TRIPPED' if tripped else 'PROBE'}] {sid_name}")
    for e in evidence[:4]:
        print(f"       {e[:130]}")


def main():
    only = None
    if "--only" in sys.argv:
        only = set(sys.argv[sys.argv.index("--only") + 1].split(","))

    h = Harness("main", with_capture=True)
    # Serve the mock project itself on 7700: capture screenshots
    # show the real storefront (carousel + footer), and the
    # footer/carousel prompts have a true page behind the URL.
    web = subprocess.Popen([sys.executable, "-m", "http.server", "7700"], cwd=h.proj,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    bars = json.load(open(os.path.join(REPO, "config/rules.json")))["jevAuthority"]
    weak_bar, strong_bar = bars["weakOverturn"], bars["strongOverturn"]

    def run(name, fn):
        if only and name.split(" ")[0] not in only:
            return
        mark = len(h.log())
        try:
            fn(h.log, mark)
        except Exception as e:
            report(name, False, [f"harness error: {e}"])

    # --- Continuity ---
    def s1(log, mark):
        sid = h.session(); h.prompt(sid, VOICE_SCOPE); m2 = len(h.log())
        h.prompt(sid, "can you pull the logs from this session espacially as related to budi-orc so we can see what decisions we made")
        sl = h.log()[m2:]
        ok = any("continuity new-task" in l for l in continuity_lines(sl)) and "route scout" in sl
        report("S1 glue: logs prompt breaks free to scout", ok, continuity_lines(sl))
    run("S1", s1)

    def s2(log, mark):
        sid = h.session(); h.prompt(sid, VOICE_SCOPE); m2 = len(h.log())
        h.prompt(sid, "copy these files to my desktop... im curious why we stayed with opus when we have clearly moved to a new task")
        sl = h.log()[m2:]
        ok = any("continuity new-task" in l for l in continuity_lines(sl))
        report("S2 glue: 'moved to a new task' breaks free", ok, continuity_lines(sl))
    run("S2", s2)

    def s3(log, mark):
        sid = h.session(); h.prompt(sid, FOOTER); m2 = len(h.log())
        h.prompt(sid, "where can i find the footer concepts in our app")
        sl = h.log()[m2:]
        p = jev_continuity(sl)
        cont = continuity_lines(sl)
        is_new = any("continuity new-task" in l for l in cont)
        expected_new = (p is not None and p >= weak_bar)
        ok = (p is None) or (is_new == expected_new)
        report(f"S3 weak reference invariant (jev new-task p={p}, bar {weak_bar})", ok,
               cont + ([f"jev new-task p={p}"] if p is not None else []))
    run("S3", s3)

    def s4(log, mark):
        sid = h.session(); h.prompt(sid, "add a dark-mode toggle to the settings page")
        m2 = len(h.log()); h.prompt(sid, "the settings toggle is misaligned, fix it")
        sl = h.log()[m2:]
        hashes = re.findall(r"catalog locked \((cat-[a-z0-9]+)\)", h.log()[mark:])
        ok = any("continue-same-phase via rule" in l for l in continuity_lines(sl)) and len(set(hashes)) <= 1
        report("S4 strong reference holds, catalog stays locked", ok, continuity_lines(sl) + [f"catalog hashes: {set(hashes)}"])
    run("S4", s4)

    def s5(log, mark):
        sid = h.session(); h.prompt(sid, "rework the checkout payment flow in this app")
        m2 = len(h.log()); dispatched = h.prompt(sid, "scrap the checkout payment flow and design a subscription billing system instead")
        sl = h.log()[m2:]
        p = jev_continuity(sl)
        cont = continuity_lines(sl)
        is_new = any("continuity new-task" in l for l in cont)
        expected_new = (p is not None and p >= strong_bar)
        ok = (p is None) or (is_new == expected_new)
        # Decision 27: an upheld continue with Jev leaning new-task
        # at/over the announce floor must carry the note in the
        # dispatched text; any other outcome must not.
        floor = bars.get("announceFloor", 0.35)
        note_expected = p is not None and floor <= p < strong_bar
        noted = "leaned new task" in (dispatched or "")
        note_ok = noted == note_expected
        ok = ok and note_ok
        report(f"S5 strong-tier veto invariant + announce note (jev new-task p={p}, bar {strong_bar}, floor {floor})", ok,
               cont + ([f"jev new-task p={p}", f"announce note expected: {note_expected}, in dispatched prompt: {noted}"]
                       if p is not None else []))
    run("S5", s5)

    def s21(log, mark):
        # Live strong-tier overturn (added after the first run, which
        # only ever exercised the upheld side). ATTEMPT 1 used
        # "write the release notes for the checkout payment flow
        # rework" (four shared words, strong) — and Jev put new-task
        # at p=0.05: release notes read as documenting the same
        # work, so Jev AGREED with the rule and no veto question
        # arose. ATTEMPT 2 (this version) uses the logs/meta shape
        # that scored p=0.92 in S1 — a lookup ABOUT the work, not a
        # product OF it — sharing three words with the brief
        # (checkout, payment, flow; verified strong offline). It
        # originally asserted the firing side; after three attempts
        # landed at p=0.04-0.05 it is a tripwire probe instead (see
        # the report_probe call below and plans/decision-scenarios.md).
        sid = h.session(); h.prompt(sid, "rework the checkout payment flow in this app")
        m2 = len(h.log()); h.prompt(sid, "pull the logs from this session and summarize what decisions we made about the checkout payment flow")
        sl = h.log()[m2:]
        p = jev_newtask_p(sl)
        cont = continuity_lines(sl)
        is_new = any("continuity new-task" in l for l in cont)
        overturned = "STRONG RULE OVERTURNED" in sl
        # Reframed as a PROBE (Dec 8, 2026): three live attempts all
        # landed at jev p=0.04-0.05 — strong overlap and Jev
        # new-task confidence are anticorrelated, so the overturn
        # is not expected to fire. The probe's job is change
        # detection: if it ever trips, Jev's behavior changed
        # upstream and decision 26 step 1 needs re-review.
        tripped = p is not None and p >= strong_bar and is_new and overturned
        report_probe(f"S21 strong-overturn tripwire (jev new-task p={p}, bar {strong_bar})", tripped,
                     cont + ([f"jev new-task p={p} — expected: ~0.05 (anticorrelation); "
                              f"{'TRIPPED: Jev behavior changed, re-review decision 26 step 1' if tripped else 'untripped, as expected'}"]
                             if p is not None else ["no jev answer logged"]))
    run("S21", s21)

    def s6(log, mark):
        sid = h.session(); h.prompt(sid, "add a dark-mode toggle to the settings page")
        m2 = len(h.log()); h.prompt(sid, VOICE_SCOPE)
        sl = h.log()[m2:]
        ok = any("via explicit" in l for l in continuity_lines(sl)) and "task report written" in sl
        report("S6 explicit new task closes the previous task", ok, continuity_lines(sl))
    run("S6", s6)

    def s7(log, mark):
        sid = h.session(); h.prompt(sid, "add a dark-mode toggle to the settings page")
        m2 = len(h.log()); h.prompt(sid, "yeah go ahead")
        sl = h.log()[m2:]
        ok = any("continue-same-phase" in l for l in continuity_lines(sl)) and "phase advance" not in sl
        report("S7 bare approval on executor: same-phase continue", ok, continuity_lines(sl))
    run("S7", s7)

    def s8(log, mark):
        sid = h.session(); h.prompt(sid, "add a dark-mode toggle to the settings page")
        m2 = len(h.log()); h.prompt(sid, "yeah but change the color to blue")
        sl = h.log()[m2:]
        ok = not any("bare approval" in l for l in continuity_lines(sl))
        report("S8 approval words + content are not a bare approval", ok, continuity_lines(sl))
    run("S8", s8)

    def s9(log, mark):
        sid = h.session(); h.prompt(sid, "add a dark-mode toggle to the settings page")
        m2 = len(h.log()); h.prompt(sid, "did you make the edit?")
        sl = h.log()[m2:]
        ok = any("continue-same-phase via rule" in l for l in continuity_lines(sl))
        report("S9 status question continues via rule", ok, continuity_lines(sl))
    run("S9", s9)

    # --- Phases ---
    def s10(log, mark):
        sid = h.session(); h.prompt(sid, VOICE_SCOPE)
        st1 = h.sessions_state().get(sid, {}).get("activeTask", {})
        reps = glob.glob(os.path.join(h.home, "reports", f"{st1.get('id', '')}.md"))
        live = bool(reps) and "in progress" in open(reps[0]).read()
        m2 = len(h.log()); h.prompt(sid, "lets go with your reccomendatoins and stick with US voices")
        sl = h.log()[m2:]
        st2 = h.sessions_state().get(sid, {}).get("activeTask", {})
        ok = ("phase advance: planner" in sl and st1.get("id") == st2.get("id")
              and st2.get("phase") == "workhorse" and live)
        report("S10 plan approval advances phase, same task, live report existed", ok,
               [l for l in sl.splitlines() if "phase advance" in l] +
               [f"task id stable: {st1.get('id') == st2.get('id')}; phase now {st2.get('phase')}; live report: {live}"])
    run("S10", s10)

    def s11(log, mark):
        sid = h.session(); h.prompt(sid, "add a dark-mode toggle to the settings page")
        m2 = len(h.log()); h.prompt(sid, "proceed")
        sl = h.log()[m2:]
        report("S11 'proceed' on an executor task does not advance the phase",
               "phase advance" not in sl, [l for l in sl.splitlines() if "continuity" in l][:2])
    run("S11", s11)

    # --- Routing ---
    def s12(log, mark):
        sid = h.session(); h.prompt(sid, "what does a hash map do?")
        sl = h.log()[mark:]
        report("S12 lookup question routes to scout", "route scout" in sl,
               [l.split("] ", 1)[1] for l in sl.splitlines() if "route " in l][:2])
    run("S12", s12)

    def s13(log, mark):
        sid = h.session(); h.prompt(sid, "rename the variable maxRetry to maxRetries in the config file")
        sl = h.log()[mark:]
        report("S13 concrete edit routes to executor", "route executor" in sl,
               [l.split("] ", 1)[1] for l in sl.splitlines() if "route " in l][:2])
    run("S13", s13)

    def s14(log, mark):
        sid = h.session(); h.prompt(sid, VOICE_SCOPE)
        sl = h.log()[mark:]
        report("S14 scoping prompt routes to planner", "route planner" in sl,
               [l.split("] ", 1)[1] for l in sl.splitlines() if "route " in l][:2])
    run("S14", s14)

    def s15(log, mark):
        sid = h.session(); m2 = len(h.log()); h.prompt(sid, "@scout search the codebase for where the footer is defined")
        sl = h.log()[m2:]
        report("S15 explicit @scout: routed explicitly, no Jev call",
               "jev answers" not in sl, [l.split("] ", 1)[1] for l in sl.splitlines() if "route" in l][:2])
    run("S15", s15)

    # --- Visual ---
    def s16(log, mark):
        sid = h.session(); h.prompt(sid, CAROUSEL)
        png = []
        for _ in range(15):
            png = glob.glob(os.path.join(h.home, "captures", "*", "capture.png"))
            if png:
                break
            time.sleep(2)
        texts = h.user_texts(sid)
        noted = any("[budi-orc]" in t and "capture" in t for t in texts)
        sl = h.log()[mark:]
        ok = "visual assumed: capture" in sl and noted and bool(png)
        report("S16 carousel: capture announced, note rides the prompt, PNG saved", ok,
               [f"note in dispatched prompt: {noted}", f"capture png: {png[:1]}"])
    run("S16", s16)

    def s17(log, mark):
        sid = h.session(); h.prompt(sid, CAROUSEL + " — no visuals")
        time.sleep(3)
        sl = h.log()[mark:]
        png = glob.glob(os.path.join(h.home, "captures", "*", "capture.png"))
        # PNGs from S16 may exist; the assertion is on this scenario's decisions.
        ok = "visual decision: skip" in sl and "visual assumed: capture" not in sl
        report("S17 explicit 'no visuals' skips capture", ok,
               [l.split("] ", 1)[1] for l in sl.splitlines() if "visual" in l][:3])
    run("S17", s17)

    def s18(log, mark):
        sid = h.session(); h.prompt(sid, "rename the variable maxRetry to maxRetries in the config file")
        sl = h.log()[mark:]
        report("S18 non-visual task: no capture decision", "visual decision: capture" not in sl
               and "visual assumed" not in sl,
               [l.split("] ", 1)[1] for l in sl.splitlines() if "visual" in l][:2])
    run("S18", s18)

    def s20(log, mark):
        sid = h.session(); h.prompt(sid, "add a dark-mode toggle to the settings page")
        m2 = len(h.log()); t0 = time.time(); h.prompt(sid, "hmm what about performance")
        sl = h.log()[m2:]
        ok = "holdAndAsk" not in sl
        report("S20 ambiguous follow-up dispatches with no ask and no hang", ok,
               continuity_lines(sl) + [f"scenario wall time {time.time()-t0:.0f}s"])
    run("S20", s20)

    # --- Profile 2: the incident debugger (S22) ---
    # A completely different prompting profile from the feature
    # builder: the user's prompts are mostly PASTED MACHINE OUTPUT,
    # not authored instructions. The suite runs the fixture's
    # genuinely failing cart test and pastes the real output in.
    # Stresses: packet truncation on long pastes, pasted vocabulary
    # gluing decisions, and continuity holding across an incident
    # whose every message looks like a fresh dump.
    def run_fixture_tests():
        r = subprocess.run(["node", "--test", "test/cart.test.js"], cwd=h.proj,
                           capture_output=True, text=True, timeout=60)
        return (r.stdout + r.stderr)[-2600:]

    def s22(log, mark):
        out1 = run_fixture_tests()
        sid = h.session()
        h.prompt(sid, "the checkout tests are failing and I need to figure out why. here's the output:\n\n" + out1)
        sl1 = h.log()[mark:]
        route_ok = "route executor" in sl1
        m2 = len(h.log())
        out2 = run_fixture_tests()
        h.prompt(sid, "ran it again, here's what it says now:\n\n" + out2)
        sl2 = h.log()[m2:]
        cont = continuity_lines(sl2)
        cont_ok = any("continue" in l for l in cont) and not any("continuity new-task" in l for l in cont)
        ok = route_ok and cont_ok
        report("S22 incident profile: paste-driven debugging holds one task across dumps", ok,
               [l.split("] ", 1)[1] for l in sl1.splitlines() if "route " in l][:1] + cont[:2])
    run("S22", s22)

    # --- Profile 3: the researcher (S23) ---
    # No building at all: a session of pure questions about the
    # project and tech choices. The failure mode here is the
    # opposite of glue — dispatching builders for questions, or
    # fragmenting/gluing the questions into fake feature tasks.
    # Invariant: the executor never fires, capture never fires,
    # no phase ever advances; at least 3 of 4 routes are scout.
    def s23(log, mark):
        sid = h.session()
        questions = [
            "what's the difference between the two footer concepts in the docs, and which one did we ship?",
            "how does the payment retry work in this app?",
            "should we use localStorage or cookies for the theme preference?",
            "what would break if we changed pageSize in the config?",
        ]
        for q in questions:
            h.prompt(sid, q)
        sl = h.log()[mark:]
        routes = re.findall(r"route (\w+) →", sl)
        scout_count = routes.count("scout")
        ok = ("executor" not in routes and scout_count >= 3
              and "visual assumed: capture" not in sl and "phase advance" not in sl)
        report(f"S23 researcher profile: questions stay lookups (routes: {routes})", ok,
               [f"routes: {routes}", f"scout: {scout_count}/4; executor fired: {'executor' in routes}"])
    run("S23", s23)

    # --- Profile 4: the ratchet (S24 @mention path, S25 explicit pick) ---
    # SPEC scenarios for decision 29 (warn-and-detour): they FAIL
    # against pre-decision-29 code, where every follow-up stays on
    # the escalated model. The story: workhorse CSS work, a manual
    # escalation to frontier, then trivial follow-ups that should
    # be dispatched on a cheaper model for that turn — announced
    # in the prompt — with the next on-task prompt back on the
    # escalated model. Serving models are read from the session's
    # own messages, not inferred from routes.
    RATCHET_LINE = [
        "restyle the site footer: make it taller, spread out the social icons, and add the css to the existing stylesheet",
        "@planner rethink the footer layout from scratch — it keeps breaking at narrow widths; design an approach that cannot break at any screen size and lay out the steps",
        "what files did you add the css to?",
        "where is the new information stored?",
        "change this to the brand color",
        "ok now implement the first step of your layout plan",
    ]
    # Expected serving TIER per prompt (decision 29 behavior):
    # workhorse, frontier (escalation), scout detour, scout
    # detour, workhorse detour (an edit), frontier (switched back).
    # Tier-based, not slug-based: the suite config's scout is DeepSeek.
    RATCHET_EXPECT = ["workhorse", "frontier", "scout", "scout", "workhorse", "frontier"]

    def ratchet(sid, label):
        # PROBE since decision 30 (the ratchet mechanism was rejected on
        # the A/B profile-4 numbers): run the line, report the served
        # tiers, and trip only if the full detour pattern ever appears —
        # that would mean per-prompt switching came back and decision 30
        # needs re-review. Probes do not count in the pass rate.
        dispatched = []
        for p in RATCHET_LINE:
            dispatched.append(h.prompt(sid, p) or "")
        served = [tier_of(s) for s in served_by_prompt(h, sid)]
        hits = [s == want for s, want in zip(served, RATCHET_EXPECT)]
        note_ok = "switch" in (dispatched[2] or "").lower() and "budi-orc" in (dispatched[2] or "")
        pattern_present = all(hits) and note_ok
        report_probe(f"{label} ratchet-pattern tripwire (served tiers: {served})", pattern_present,
                     [f"served tiers: {served}", f"rejected-design tiers: {RATCHET_EXPECT}; detour note in prompt 3: {note_ok}"])

    def s24(log, mark):
        ratchet(h.session(), "S24 (@planner escalation)")
    run("S24", s24)

    def s25(log, mark):
        sid = h.session()
        # Simulate the user's explicit model pick in OpenCode:
        # prompt 1 on the default, then switch the session model
        # to Opus directly (the TUI pick) before prompt 2 — which
        # is the RATCHET_LINE escalation text WITHOUT the mention.
        dispatched = [h.prompt(sid, RATCHET_LINE[0]) or ""]
        # The V2 model route wants the model nested and answers 204; the
        # flat {"modelID", ...} shape 400s and changes nothing (found
        # Dec 8, 2026 — the first S25 baseline never actually picked Opus).
        status, _ = h.call("POST", f"/api/session/{sid}/model",
                           {"model": {"id": "anthropic/claude-opus-5.5", "providerID": "openrouter"}})
        assert status in (200, 204), f"S25 model pick -> HTTP {status}"
        for p in [RATCHET_LINE[1].replace("@planner ", "")] + RATCHET_LINE[2:]:
            dispatched.append(h.prompt(sid, p) or "")
        served = [tier_of(s) for s in served_by_prompt(h, sid)]
        hits = [s == want for s, want in zip(served, RATCHET_EXPECT)]
        note_ok = "switch" in (dispatched[2] or "").lower() and "budi-orc" in (dispatched[2] or "")
        pattern_present = all(hits) and note_ok
        report_probe(f"S25 (explicit pick) ratchet-pattern tripwire (served tiers: {served})", pattern_present,
                     [f"served tiers: {served}", f"rejected-design tiers: {RATCHET_EXPECT}; detour note in prompt 3: {note_ok}"])
    run("S25", s25)

    # --- S19: capture-unavailable honesty (separate install) ---
    if not only or "S19" in only:
        h.stop()
        h2 = Harness("nocapture", with_capture=False)
        try:
            sid = h2.session(); h2.prompt(sid, CAROUSEL)
            texts = h2.user_texts(sid)
            noted = any("isn't set up" in t for t in texts)
            sl = h2.log()
            ok = noted and "visual decision: skip" in sl and "capture=not installed" in sl
            report("S19 capture unavailable: degrades to skip, honestly announced", ok,
                   [f"honesty note in prompt: {noted}"])
        finally:
            h2.stop()
        h = None

    # Global assertion: no ask ever timed out in either install.
    total_timeouts = 0
    for f in glob.glob("/tmp/budi-scenarios-*/data/budi-orc-*.log"):
        total_timeouts += open(f).read().count("holdAndAsk timed out")
    report("GLOBAL zero holdAndAsk timeouts across the suite", total_timeouts == 0,
           [f"holdAndAsk timed out count: {total_timeouts}"])

    if h is not None:
        h.stop()
    web.terminate()
    failed = [n for n, ok in RESULTS if ok is False]
    probes = [n for n, ok in RESULTS if ok in ("probe", "tripped")]
    tripped = [n for n, ok in RESULTS if ok == "tripped"]
    total = len(RESULTS) - len(probes)
    print(f"\n{total - len(failed)}/{total} passed" + (f"; {len(probes)} probe(s) not counted" if probes else ""))
    if failed:
        print("FAILED:", "; ".join(failed))
    if tripped:
        print("PROBE TRIPPED:", "; ".join(tripped), "— Jev's behavior changed; re-review decision 26 step 1")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
