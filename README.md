# Token Launch Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/seancashdaddy/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/seancashdaddy/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

An entry for make.fun's **token-radar-01** bounty: a radar for protocols whose token does not
exist yet, ranked by an implied launch value derived only from the sealed snapshot's own figures,
each with a concrete farm plan.

## Run it

```
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

Node 22.18 or later, standard library only, no network. The program writes `board.json` (the
ranked board), `data.js` (the dashboard's data), `dashboard/` and `screenshots/` into the output
directory, and `dossier.json` last — the summary the judge reads, built with the vendored
`vendor/makefun-board.ts`.

Open `out/dashboard/index.html` in a browser to use the radar: sortable and filterable board, a
detail view per protocol with its value broken into factors, and the traded protocols it reads its
peer multiples from, kept separate under *Already trading*.

## The model

`implied value = TVL × peer multiple × momentum × seasoning`

- **Peer multiple** — per category, the median market-cap/TVL of the snapshot's own tokenised
  protocols (winsorised, shrunk toward the global median on small samples).
- **Size adjustment** — the market pays less per $1 of TVL the bigger a protocol gets: in this
  snapshot the tokenised protocols in the smallest TVL tercile trade at a median 0.45×, the
  largest at 0.05×. Each category multiple is scaled by the protocol's own size band (the
  tokenised set's TVL terciles), clamped so no band can dominate the category reading.
- **Momentum** — the protocol's 7-day TVL change, clamped, at a modest weight.
- **Seasoning** — a slow ramp for how long the protocol has run with no token.

Every constant is stated in `lib/model.ts` and on the dashboard itself, and every row's detail
view shows the exact factors that produced its number. The board covers the snapshot's whole
watchlist and every other rankable pre-token protocol in the snapshot.

## Layout

- `main.ts` — the entry point: snapshot in, board + dashboard + dossier out.
- `lib/model.ts` — the model, the farm-plan generator, and the gate's checks restated.
- `dashboard/` — the static page (HTML, CSS, JS; no framework, no network).
- `screenshots/` — the board, a detail view, and a filtered view, as handed in.
- `vendor/makefun-board.ts` — the make.fun dossier library, vendored from the competition kit.

MIT licensed — see `LICENSE`.
