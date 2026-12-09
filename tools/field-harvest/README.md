# Field-data harvest

The lab (scenario suite + A/B) measures synthetic sessions on a mock
project. The field harvest measures **real** sessions: the plugin has
always written its own records locally, and this tool bundles them for
analysis — what real sessions cost, which models served them, how many
switches happened, and how that compares against naive baselines
(all-Sonnet, stuck-on-last-pick) repriced from the recorded streams.

## Run it (on the machine where you use OpenCode)

```sh
python3 tools/field-harvest/export.py                 # everything
python3 tools/field-harvest/export.py --since 2026-12-01
python3 tools/field-harvest/export.py --strip-text    # redact task briefs
```

It reads only the budi-orc data dir (`~/.local/share/budi-orc`, or
`$BUDI_ORC_HOME`): the monthly decision log, `sessions.json`, and the
task reports. It never touches OpenCode's own database (which holds
credentials) or any project files. Output is a dated `.tar.gz` with a
`manifest.json` listing exactly what was collected — send that file
for analysis.

Notes:
- Data exists only for sessions run with the plugin installed and
  active. Keep the plugin updated (`git pull` + restart OpenCode) so
  formats stay current; older records still export fine.
- The counterfactual baselines are *repricings* of the recorded token
  streams, not replays — a different model would have taken different
  steps, so treat them as estimates with a known direction of error.
