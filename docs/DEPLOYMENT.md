# Deployment Guide

Castle Go has three deployable parts: the website (`web/`), the Supabase database, and the optional battle server (`server/`). The Android app (`mobile/`) wraps the website.

## Prerequisites

- A Supabase project (free tier works)
- GitHub Pages (already set up for this repo) or any static host
- Python 3.11+ for the battle server (optional)
- Node.js 22, Android Studio and a JDK for the Android app (optional)

## 1. Supabase database

Run this in the Supabase SQL editor:

```sql
create table public.castle_go_matches (
  id uuid primary key default gen_random_uuid(),
  lobby_code text not null unique,
  state jsonb not null,
  updated_at timestamptz default timezone('utc', now())
);

create table public.castle_go_results (
  id uuid primary key default gen_random_uuid(),
  lobby_code text not null,
  black_name text,
  white_name text,
  winner_name text,
  black_kingdoms int,
  white_kingdoms int,
  finished_at timestamptz default timezone('utc', now())
);

-- Bump updated_at on every move. The Live Games list hides matches
-- not updated in the last 30 minutes, so without this trigger live
-- games disappear from the list after 30 minutes.
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end $$;

create trigger castle_go_matches_updated_at
  before update on public.castle_go_matches
  for each row execute function public.set_updated_at();

-- Row level security
alter table public.castle_go_matches enable row level security;
create policy "anon can insert matches" on public.castle_go_matches for insert with check (true);
create policy "anon can select matches" on public.castle_go_matches for select using (true);
create policy "anon can update matches" on public.castle_go_matches for update using (true);

alter table public.castle_go_results enable row level security;
create policy "anon can insert results" on public.castle_go_results for insert with check (true);
create policy "anon can select results" on public.castle_go_results for select using (true);

-- Realtime
alter publication supabase_realtime add table castle_go_matches;
alter publication supabase_realtime add table castle_go_results;
```

Then set the project URL and publishable (anon) key at the top of `web/js/database.js`. Find them in Supabase under Project settings → API. Only ever put the publishable key in the repo, never the service-role key.

## 2. Website

`.github/workflows/pages.yml` publishes the `web/` folder to GitHub Pages on every push to `main` (or by hand from the Actions tab). In the repo settings, Pages → Source must be set to "GitHub Actions".

Notes:

- There is no build step. The game logic and AI run in the browser as Python via PyScript, loaded from `web/py/` (`ai_easy.py`, `ai_medium.py`, `game-engine.py`).
- The page loads Tailwind, PyScript and supabase-js from CDNs, so it needs internet access.
- To host elsewhere (Netlify, Vercel), publish the `web/` folder as a static site.
- Protect `main` so changes are reviewed before they go live.

## 3. Battle server (optional)

```
pip install -r server/requirements.txt
uvicorn server.main:app --host 0.0.0.0 --port 8000
```

Run from the repo root with one worker: matchmaking and rooms are held in memory. Endpoints: `GET /health` and the WebSocket `/ws`. Modes (`1v1`, `2v2`) and the bot fill-in timeout are set in `server/config.py`.

To check it, start the server and run `python server/tests/test_flow.py` in a second terminal.

The website does not use the server yet. `web/js/battle.js` is not loaded by `index.html`, and its `SERVER_URL` is `ws://127.0.0.1:8000/ws`. To go live, host the server behind HTTPS, set `SERVER_URL` to a `wss://` address, and load the script.

## 4. Android app (optional)

The project is in `mobile/` and uses Capacitor 8 with `webDir` set to `../web`.

```
cd mobile
npm install
npx cap sync android
npx cap open android
```

Release builds are controlled by `mobile/android/app/build.gradle`:

- Version: pass `-Pvc=<integer>` and `-Pvn=<name>`. Defaults are 1 and "1.0". Each Play Store upload needs a higher `vc`.
- Signing: set `KEYSTORE_PATH`, `KEYSTORE_PASSWORD`, `KEY_ALIAS` and `KEY_PASSWORD` as environment variables. Without `KEYSTORE_PATH` the release build is unsigned.
- Never commit `.jks` or `.keystore` files. They are in `.gitignore`.

Example: `./gradlew bundleRelease -Pvc=2 -Pvn=1.0.1` from `mobile/android`.

A release workflow does not exist yet. Before the first Play Store submission, decide how to sell Premium: Google Play generally requires Play Billing for digital goods sold inside an Android app, so the Stripe payment widget may not be allowed there.

## Troubleshooting

**"Game engine still loading"**
- Wait a few seconds; PyScript takes time to initialize. Refresh if it persists.

**AI doesn't move**
- Open the browser console (F12). Check that `web/py/ai_easy.py`, `ai_medium.py` and `game-engine.py` load without errors.

**Moves not syncing**
- Verify Realtime is enabled in Supabase (Database → Replication) and that `castle_go_matches` is in the publication.

**Live Games list is empty or errors**
- Check that `castle_go_matches` has the `updated_at` column and the trigger above. Games idle for more than 30 minutes are hidden by design.

**Table not found errors**
- Run the SQL above in the Supabase SQL editor and check the table names.

**Battle mode can't connect**
- Check that the server is running (`/health`) and that `SERVER_URL` matches. A page served over HTTPS needs a `wss://` address.
