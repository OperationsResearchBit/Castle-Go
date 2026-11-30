# Castle Go - notes for AI agents

## Layout
- web/ is the website (GitHub Pages). Entry is web/index.html. JS is in web/js/ (database.js talks to Supabase). Game logic runs in the browser as Python (Pyodide) from web/py/game-engine.py, which registers window.pyInitAIGame.
- server/ is the Python battle server (FastAPI/uvicorn): engine.py, castle_engine.py, bots.py, rooms.py, config.py. Dependencies are in requirements.txt.
- mobile/ is the Capacitor 8 Android project. appId com.operationsresearchbit.castlego, webDir is ../web. Only use mobile/, not any root-level Capacitor files.

## Rules
- Never push to main. Work on a branch and open a pull request. Keep each PR small and focused on one task.
- Never commit .venv, node_modules, __pycache__, keystores (.jks/.keystore), .env files, or any secret or API key.
- Do not edit the signing config or versionCode/versionName logic in mobile/android/app/build.gradle. Do not add or change release workflows or secrets.
- Do not edit or create anything under .claude-local/. It is private and ignored.
- Save files as UTF-8 without a BOM. Never rewrite files with PowerShell Set-Content or Out-File; quotes and emoji get corrupted.
- Keep web/index.html working as a single page: do not delete a script, button, or function without checking that nothing references it (grep first).
- Live games list (fetchActiveGames in web/js/database.js) filters on updated_at in the Supabase table castle_go_matches. Do not remove that filter.
- Digital goods sold inside the Android app must use Google Play Billing, not Stripe. Flag any payment change in the PR description instead of making it.

## Before opening a PR
- Run the server tests or at least import the server modules if you changed server/.
- Describe what you changed and how you checked it. List anything you could not test.