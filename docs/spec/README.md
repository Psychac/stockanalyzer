# Advofin: as-built specification

What the app does **today**, written from the code (last updated 2026-12-25, Phase 0 step 6). It complements, and does not replace:

| Document | Role |
|---|---|
| [`../spec-v2.md`](../spec-v2.md) | The plan for Advofin: principles, phases, done-when checks. Describes intent. |
| [`../decisions.md`](../decisions.md) | Choices made while building, with reasons. |
| [`../manual-checks.md`](../manual-checks.md) | Decisions waiting for the owner, and what has to be checked by hand with real accounts. |
| [`../provider-feasibility.md`](../provider-feasibility.md) | Probe results for FYERS and Breeze. |
| [`../backend-design.md`](../backend-design.md) | Why the shared backend is shaped as it is, with measurements. |

This folder is the **current behaviour**. When code and these docs disagree, the code wins; fix the doc.

## Contents

1. [Product](01-product.md): scope, pages, user-visible behaviour, what is not built.
2. [Architecture](02-architecture.md): layers, state, storage, deployment, security rules.
3. [Market data](03-market-data.md): sources, the data badge, provider contract, end-of-day backend data, intraday.
4. [Scanner and strategies](04-scanner-and-strategies.md): fields, rules, presets, ranking, trade plans, position sizing.
5. [Backend API](05-backend-api.md): data, jobs, private data and Breeze endpoints, published files, ingest, configuration.
