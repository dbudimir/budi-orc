# 01 — Verify script

**Depends on:** 00b, 00c (OpenRouter account). **Status: build step 1.**

## What

A script that queries the OpenRouter model API, confirms every slug
referenced in `config/` exists, and pulls current pricing. Run it in CI on
a schedule so slug/price drift surfaces as an issue instead of a broken
session. Date-stamp doc 01 and generate its price table from this check.
**Jev caveat:** decision models are hidden from the default catalog
listing — the script must also query
`GET /api/v1/models?output_modalities=decisions` or it will report the
pinned Jev slug (`typesafe/jev-1.14`) as missing.

## Test / done when

- The script passes against the live catalog; every slug in `config/` is
  confirmed (or corrected), and pricing in the docs traces to its output.
- The family table in 02 has no provisional entries left.
- Negative test: a fixture config with a deliberately wrong slug makes the
  script fail with a clear message.
