# Filmè

[![Website](https://img.shields.io/badge/Website-abhisheksaraff.github.io%2Ffilme-blue)](https://abhisheksaraff.github.io/filme/)
[![Deploy](https://github.com/abhisheksaraff/filme/actions/workflows/deploy.yml/badge.svg)](https://github.com/abhisheksaraff/filme/actions/workflows/deploy.yml)
[![Functions](https://github.com/abhisheksaraff/filme/actions/workflows/functions.yml/badge.svg)](https://github.com/abhisheksaraff/filme/actions/workflows/functions.yml)

[![Next.js](https://img.shields.io/badge/Next.js_16-black?logo=next.js)](https://nextjs.org/) [![React](https://img.shields.io/badge/React_19-20232a?logo=react)](https://react.dev/) [![TypeScript](https://img.shields.io/badge/TypeScript-blue?logo=typescript&logoColor=white)](https://www.typescriptlang.org/) [![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS_4-0f172a?logo=tailwind-css)](https://tailwindcss.com/) [![Supabase](https://img.shields.io/badge/Supabase-3ecf8e?logo=supabase&logoColor=white)](https://supabase.com/) [![Deno](https://img.shields.io/badge/Edge_Functions-Deno-black?logo=deno)](https://supabase.com/docs/guides/functions) [![TMDB](https://img.shields.io/badge/TMDB-01b4e4?logo=themoviedatabase&logoColor=white)](https://www.themoviedb.org/) [![Zod](https://img.shields.io/badge/Zod-3068b7?logo=zod&logoColor=white)](https://zod.dev/) [![Tesseract.js](https://img.shields.io/badge/Tesseract.js-OCR-orange)](https://tesseract.projectnaptha.com/) [![GitHub Pages](https://img.shields.io/badge/GitHub_Pages-222?logo=github)](https://pages.github.com/)

> A private log of the films, shows and concerts I have seen, with the ticket stubs to prove it.

Filmè is a personal watch log built for the iPhone home screen. Scan a ticket and it fills itself in: the title, the cinema, the seats, the time. Every viewing lands on a calendar and a map, shows track your progress episode by episode, and Home learns what to put in front of you next.

<!-- ![filmè demo](./public/readme/demo.gif) -->

---

## Features

### A Home that knows you
- **Rows that load on their own:** Continue watching (shows with a brand-new episode first), From your watchlist, Fresh picks for you, In theatres near you, Opening soon, Art house, World Cinema, genre rows and more.
- **Customize Home:** turn rows on and off, reorder them, or shuffle them, and the shuffle stays until you turn it off.
- **Do not recommend:** hide a title or a whole collection from every row.
- **Stories:** *Your day*, *Your month* and *Your year* recaps with music, which you can watch again until they expire.

<p align="center"><img src="./public/readme/home.gif" alt="Scrolling through the rows on Home" width="300"></p>

### Search, in plain words
- **Ask AI:** type what you are in the mood for, like *golden age Hollywood movies I haven't watched*, and it becomes the right search, checked against everything you have already logged.
- **Filters** for type, rating, release years, runtime, people, genres, countries, languages, keywords, streaming services, and for your own viewings: venue, format and dates.
- **Movies, shows and people** in one place.

<p align="center"><img src="./public/readme/search.gif" alt="Asking AI for golden age Hollywood movies I haven't watched" width="300"></p>

### Scan a ticket, get an entry
- **Photo, screenshot or PDF:** tickets are read on the phone with Tesseract.js and PDF.js, then an AI model (Gemini, OpenAI or Claude, using your own keys) pulls out the title, date, time, venue, auditorium, seats, format and price.
- **Matched to the catalogue:** each entry is linked to its TMDB movie, show, season or episode, with poster, cast and runtime.
- **Concerts and live events too,** with performers looked up on MusicBrainz.
- **Bring your history:** import a Letterboxd or Trakt export.

<p align="center"><img src="./public/readme/new-entry.gif" alt="Scanning a ticket screenshot into a new entry" width="300"></p>

### Every title, season and episode
- **Detail pages** for movies, shows, seasons, episodes, collections and people, with IMDb ratings, cast, and more like this.
- **Photo viewer** for every poster, cover and still: browse TMDB's pictures, upload your own, download, and choose the main one.
- **Progress rings** on posters, and completion cards for finished seasons, shows and collections.
- **IMDb ratings** from OMDb when a rating is about to be shown, then from IMDb's own published ratings file when OMDb has none yet, then TMDB's score, and nothing if there is none.

<!-- ![Title pages and photo viewer](./public/readme/title.gif) -->

### Your history, three ways
- **Watched:** every viewing as a card with the ticket, photos, seats and notes.
- **Calendar:** a month view with the day's viewings beside it, and an `.ics` export for Apple Calendar.
- **Map:** a full-screen map of every cinema, theatre and venue, with what you watched there.
- **Stats:** totals and charts for all time or any year.

<!-- ![Calendar and map](./public/readme/calendar-map.gif) -->

### Made for the phone, works on the big screen
- Installable as a home-screen app, with light and dark themes.
- A dedicated layout for tablets and laptops in landscape.
- Backups: download everything as a data file and image ZIPs, or as Letterboxd and Trakt CSVs.

---

## Tech stack

| Layer | Tools |
| --- | --- |
| App | Next.js 16 (App Router, static export), React 19, TypeScript |
| Styling | Tailwind CSS 4 with a custom `wide` variant for big landscape screens |
| Validation | Zod |
| On-device reading | Tesseract.js (OCR), PDF.js |
| Backend | Supabase: Postgres with Row Level Security, Auth, Storage, Vault |
| Server code | Supabase Edge Functions (Deno) |
| Data sources | TMDB, OMDb, IMDb datasets, MusicBrainz, Openverse, Nominatim, Geoapify, OpenStreetMap / CARTO |
| AI | Gemini, OpenAI, Claude (your own keys, tried in your chosen order) |
| File storage | Any S3-compatible bucket (Backblaze B2, Cloudflare R2, Wasabi) |
| Hosting and CI | GitHub Pages and GitHub Actions |

---

## Architecture

The app follows a **ports and adapters** layout, so the pages never talk to a vendor directly.

```
pages and components  →  lib/services.ts  →  lib/ports/*     (what the app needs)
                                          →  lib/adapters/*  (Supabase, TMDB, AI, files, maps…)
```

- **`lib/ports/`**: plain TypeScript interfaces such as `Catalog`, `ImageRepository` and `RatingsRepository`. Every call returns a `Result` instead of throwing.
- **`lib/adapters/`**: one implementation per vendor. Swapping a provider means writing one adapter.
- **`lib/services.ts`**: the single place where ports are wired to adapters.
- **`lib/domain/`**: pure logic (stats, stories, Home rows, scores) with no network calls.
- **`supabase/functions/`**: everything that needs a secret runs here, so keys never reach the browser.

| Function | What it does |
| --- | --- |
| `tmdb` | Proxies TMDB through an allow-list of paths |
| `ai` | Reads tickets, looks up moving holidays, answers plain-language questions about your log |
| `omdb` | Looks up an IMDb rating with your saved OMDb keys |
| `imdb-file` | Looks up IMDb ratings in IMDb's published ratings file when OMDb does not have them yet |
| `geoapify` | Finds addresses OpenStreetMap does not have, with your saved Geoapify key |
| `public-stats` | Fetches yearly public averages (TV, sleep, meals, free time) for the fun facts in stories; needs no key |
| `keys` | Saves and tests your API keys in Vault |
| `files` | Uploads and serves ticket stubs and photos from your S3 bucket |
| `link-check` | Checks whether a page on another site exists |

---

## Getting started

### Requirements
- Node.js 22
- A Supabase project
- The Supabase CLI (only if you deploy functions from your computer)

### 1. Install

```bash
git clone git@github.com:abhisheksaraff/filme.git
cd filme
npm install
```

### 2. Environment variables

Copy `.env.example` to `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
NEXT_PUBLIC_CARTO_KEY=your-carto-key
```

Both Supabase values are public by design: Row Level Security protects the data. **Never put the service_role key here.**

### 3. Run

```bash
npm run dev         # http://localhost:3000, also reachable from your phone on the same Wi-Fi
npm run lint
npm run typecheck
npm run test:rls    # checks every table's Row Level Security
```

---

## Supabase setup

1. **Migrations:** apply everything in `supabase/migrations/` in order, either with `supabase db push` or by pasting each file into the SQL Editor.
2. **Function secrets:** add the bucket settings (`B2_*`) under *Edge Functions → Secrets*.
3. **Your API keys** (TMDB, OMDb, Geoapify, CARTO, Openverse, Gemini, OpenAI, Claude) are added inside the app under *Profile → API keys*, as many as you like for each. They are stored in Vault and never sent back to the browser, except the CARTO key, which the browser needs to load the map.

---

## Deployment

Pushing to `main` does everything:

| Workflow | What it does |
| --- | --- |
| `deploy.yml` | Lints, type-checks, builds the static export and publishes it to GitHub Pages |
| `functions.yml` | Deploys the Edge Functions whenever `supabase/functions/` changes |
| `ci.yml` | Lints, type-checks and builds every other branch and pull request |
| `keepalive.yml` | Pings Supabase once a week so a free project never pauses |

Repository settings needed:
- **Variables:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_CARTO_KEY`, `SUPABASE_PROJECT_REF`
- **Secret:** `SUPABASE_ACCESS_TOKEN`

---

## Project structure

```
app/                     routes: home, scan, entry, title, season, episode, collection,
                         person, watchlist, want, calendar, map, stats, story, profile…
components/              UI: TitleHero, PosterRow, WatchedCard, StackCard, ImageViewer, FlatMap…
hooks/                   small React hooks (story shortcuts, IMDb on cards, picture choices…)
lib/
  ports/                 interfaces the app depends on
  adapters/              Supabase, TMDB, AI, files, geo, MusicBrainz, Openverse
  domain/                pure logic: stats, stories, Home rows, scores
  home/                  Home row loading and caching
  services.ts            wiring of ports to adapters
supabase/
  functions/             Edge Functions (Deno)
  migrations/            database schema, policies and schedules
  tests/rls.sql          Row Level Security checks
public/                  icons and static files
.github/workflows/       deploy, functions, CI, keep-alive
```

---

## Security and privacy

- **Row Level Security on every table:** each person can only read and write their own rows, and `npm run test:rls` checks it.
- **No secrets in the browser:** API keys live in Supabase Vault and are only used inside Edge Functions. The one exception is the CARTO map key, which the browser needs to load the map.
- **Locked-down functions:** each function checks who is calling (the signed-in user), most have a daily limit, and all accept only known inputs. For example, TMDB paths go through an allow-list, and file paths must start with your own user id.
- **Your files stay yours:** ticket stubs and photos go to your own bucket, served through short-lived links.

---

## Credits

- This product uses the TMDB API but is not endorsed or certified by TMDB.
- IMDb ratings come from [OMDb](https://www.omdbapi.com/) and IMDb's [non-commercial datasets](https://developer.imdb.com/non-commercial-datasets/), used for personal, non-commercial purposes.
- Maps © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors © [CARTO](https://carto.com/attributions).
- Fun facts in stories use figures from the [American Time Use Survey](https://www.bls.gov/tus/), [Telefilm Canada](https://telefilm.ca/en/study-on-moviegoing-in-canada-in-2024), Statistics Canada and Pew Research Center.
- Artist data from [MusicBrainz](https://musicbrainz.org/). Images from [Openverse](https://openverse.org/). Places from [Nominatim](https://nominatim.org/), and powered by [Geoapify](https://www.geoapify.com/).

