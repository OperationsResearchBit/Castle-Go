# Castle Go
A real-time two-player strategy game: knights build ringforts and kingdoms on a 9x9 board.

Play: https://operationsresearchbit.github.io/Castle-Go/

AGPL-3.0 license

## Repo layout

| Folder | What it is |
| --- | --- |
| `web/` | The website (deployed to GitHub Pages). `index.html`, JS in `web/js/`, Python game logic and AI in `web/py/` (run in the browser with PyScript). |
| `server/` | Python battle server (FastAPI + WebSockets): matchmaking with bot fill-in for 1v1 and 2v2. Not yet connected to the live site. |
| `mobile/` | Capacitor 8 Android project (`com.operationsresearchbit.castlego`), wrapping `web/`. |
| `docs/` | [DEPLOYMENT.md](docs/DEPLOYMENT.md) and [CHANGELOG.md](docs/CHANGELOG.md). |
| `tools/` | One-off PowerShell scripts used to set the repo up. Not needed to run the game. |

Agent and contributor rules are in [CLAUDE.md](CLAUDE.md).

## Run locally

Website: serve `web/` with any static server, for example `python -m http.server 8080 --directory web`, then open http://localhost:8080.

Battle server (optional):

```
pip install -r server/requirements.txt
uvicorn server.main:app --port 8000
```

Run it from the repo root with one worker, because rooms and queues live in memory. `server/tests/test_flow.py` is a manual script: start the server, then run it in a second terminal. Setup for Supabase, hosting and Android is in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Contributing

[![Fork Castle-Go](https://img.shields.io/badge/Fork-Castle--Go-2ea44f?logo=github)](https://github.com/OperationsResearchBit/Castle-Go/fork)

Contributions are welcome. See the [ORB contribution guide](https://github.com/Operations-Research-Bit/.github/blob/main/profile/CONTRIBUTING.md), then open an issue or submit a pull request with a clear description of the change.

## To do
- add vs ai hard mode (Easy and Medium exist)
- add sound effects, voiceless, move and selection sounds
- publish the Android app (Capacitor project and signing config exist; release workflow and Play Billing decision still open)
- connect the battle server to the website (`web/js/battle.js` is not loaded by `index.html` yet)
- add rules description to the game
- replace the demo Premium toggle with real payments (the current flag is client-only)

more to do:
modes- battle royale (MMO), 4 player, 4X strategy castle builder

premium-mode planned: </br>
purchase and earn in-game currency, purchase avatars with in-game currency </br>
member mode to earn more from each game </br>
save 3 replays, download saved or the last replay
