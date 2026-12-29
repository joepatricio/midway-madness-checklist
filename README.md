# Midway Souvenir Checklist

A lightweight, zero-dependency, Web 1.0 checklist for tracking Dota 2 Midway of Madness souvenirs (Patch 7.42a — 31 heroes, 184 souvenirs).

## Features

- **Filter & Sort**: Filter by `All`, `Uncollected`, or `Collected`; order heroes `Alphabetical` or by `Completion Bucket` (Zero / Partially Completed / Completed), plus a dedicated Shared / No Hero section.
- **Dark Mode**: Automatically follows OS `prefers-color-scheme` and provides a persistent `Dark Mode` / `Light Mode` toggle (`localStorage`).
- **State Persistence**:
  - **Live File Sync (Chromium)**: Use **Link State File** (File System Access API) to read and write `souvenir-state.json` directly on disk.
  - **HTTP Auto-Load**: When served over HTTP, loads initial state from `./souvenir-state.json`.
  - **LocalStorage Fallback**: Always mirrors progress to `localStorage`, working out of the box over `file://` and in non-Chromium browsers.
  - **Export / Import**: Export and import JSON state compatible with `souvenir-state.json` and `midway-collection-*.json`.
- **Valve-Hosted Icons with Offline Fallback**: Loads hero and souvenir icons from Valve's Dota 2 CDN (`cdn.cloudflare.steamstatic.com`) with automatic fallback to local cached icons in `assets/`.

## Project Structure

```text
.
├── index.html                # Standalone app (HTML, CSS, JS)
├── souvenirs-db.js           # Souvenir database (184 items, Valve CDN icon paths)
├── souvenir-state.json       # External collection state file
├── assets/                   # Ignored by Git (.gitkeep tracked); optional offline icon cache
└── .gitignore                # Ignores cached files inside assets/
```

## Usage

Open `index.html` locally or serve the webpage using a server of your choice.

## Offline Icon Caching

Files inside `assets/` are ignored by `.gitignore` (while `assets/.gitkeep` keeps the directory in version control). If a Valve CDN icon fails to load (e.g., while offline), the checklist automatically falls back to `assets/` in the following order:

1. **Flat layout**: `assets/<filename>.png` (e.g., `assets/kez.png`, `assets/kez_shodo_sai.png`, `assets/weighted_dice.png`)
2. **Mirrored Valve CDN layout**: `assets/<valve-path>` (e.g., `assets/heroes/icons/kez.png`, `assets/abilities/kez_shodo_sai.png`, `assets/items/weighted_dice.png`)

If neither local file is present, the icon element is hidden cleanly.
