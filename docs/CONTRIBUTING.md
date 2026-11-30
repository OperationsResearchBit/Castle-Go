# Contributing to Castle Go

Thanks for helping with Castle Go, a two-player strategy game where knights build ringforts and kingdoms on a 9x9 board. This guide covers how the repo is organized, how to run it, and what a good pull request looks like.

The project is licensed under AGPL-3.0. The Operations Research Bit organization also has a general contribution guide: https://github.com/Operations-Research-Bit/.github/blob/main/profile/CONTRIBUTING.md

## Contributor License Agreement

When you open your first pull request, a bot may ask you to sign a Contributor License Agreement (the `license/cla` check). Open the link in the PR, sign in with GitHub and agree. You only do this once, and the check will not pass until you have.

## Repo layout

| Folder | What it is |
| --- | --- |
| `web/` | The website and the game. Entry point is `web/index.html`. JavaScript is in `web/js/`, phone styles in `web/css/mobile.css`, and the game logic and AI run in the browser as Python (PyScript) from `web/py/`. |
| `server/` | Python battle server (FastAPI and WebSockets) with matchmaking and bots. Not connected to the site yet. |
| `mobile/` | The Capacitor 8 Android project (`com.operationsresearchbit.castlego`). It wraps `web/`. |
| `tools/` | One-off PowerShell setup scripts. Do not run or extend them. |
| `.github/workflows/` | GitHub Actions. `pages.yml` deploys `web/` to GitHub Pages on every push to `main`. |

Notes are kept in a local `docs/` folder and `CLAUDE.md` that are not published to GitHub, so describe your changes in the pull request itself.

## Run it locally

Website (no build step):

```
python -m http.server 8080 --directory web
```

Open http://localhost:8080. The page loads Tailwind, PyScript and supabase-js from CDNs, so you need an internet connection. The first load is slow while PyScript starts.

Battle server (optional), from the repo root:

```
pip install -r server/requirements.txt
uvicorn server.main:app --port 8000
```

Run it with one worker, because rooms and queues are held in memory.

Online play uses Supabase. To test multiplayer, the live games list or the leaderboard, you need your own Supabase project with the tables `castle_go_matches` (including an `updated_at` column kept fresh by a trigger) and `castle_go_results`, and your own project URL and publishable key at the top of `web/js/database.js`. Ask the maintainer if you need the exact setup. VS AI mode works without Supabase.

## Making a change

1. Fork the repo or create a branch. Never push to `main`.
2. Keep each pull request small and about one thing.
3. Make your change, then test it (see below).
4. Open a pull request. Describe what you changed, how you checked it, and anything you could not test. Mention user-visible changes clearly so the maintainer can add them to the changelog.

## Rules

- **Secrets:** never commit `.env` files, keystores (`.jks`, `.keystore`), passwords, or any secret or API key. Only publishable keys (Supabase publishable key, Stripe `pk_...` key) belong in the repo. Never commit a Stripe `sk_...` key or a Supabase service-role key.
- **Do not commit** `node_modules`, `.venv`, `__pycache__` or Android build output.
- **One page:** `web/index.html` is a single page. Before deleting a script, button or function, search the repo to make sure nothing references it.
- **Phone layout:** there is one `index.html` for desktop and phone. Put phone-only styles in `web/css/mobile.css`. Do not create a separate mobile copy of the page.
- **Live games list:** `fetchActiveGames` in `web/js/database.js` filters on `updated_at`. Do not remove that filter.
- **Android release setup:** do not change the signing config or the `versionCode` and `versionName` logic in `mobile/android/app/build.gradle`, and do not add or change release workflows or secrets without discussing it first.
- **Payments:** digital goods sold inside the Android app must use Google Play Billing, not Stripe. If your change touches payments, flag it in the pull request description instead of changing the payment flow.
- **Files:** save as UTF-8 without a byte-order mark and keep a file's existing line endings. Do not rewrite files with PowerShell `Set-Content` or `Out-File`, because quotes and emoji can get corrupted.
- **Security:** never insert player-supplied text (names, lobby codes) into the page as HTML. Use text, not `innerHTML`.

## Testing

There is no automated test suite for the website, so check your change by hand:

- Play a VS AI game on Easy and Medium, and make sure a full game works.
- For layout changes, check the page at desktop width and at phone width (Chrome DevTools, F12, then the phone icon, 360px wide).
- If you changed `server/`, start it and run `python server/tests/test_flow.py` in a second terminal. It is a manual script, not a pytest suite.
- If you changed anything the Android app uses, say in the pull request whether you tested it on a device or emulator.

## Questions

Open an issue if something is unclear or you want to discuss a larger change before writing code.
