# Midway Souvenir Checklist

A lightweight, zero-dependency, Web 1.0 checklist for tracking Dota 2 Midway of Madness souvenirs (Patch 7.42a — 31 heroes, 184 souvenirs).

## Features

- **Filter & Sort**: Filter by `All`, `Uncollected`, or `Collected`; order heroes `Alphabetical` or by `Completion Bucket` (Zero / Partially Completed / Completed), plus a dedicated Shared / No Hero section. Preferences are persisted in `localStorage`.
- **Dark Mode**: Automatically follows OS `prefers-color-scheme` and provides a persistent `Dark Mode` / `Light Mode` toggle (`localStorage`).
- **State Persistence**:
  - **LocalStorage + Cookie Fallback**: Automatically saves progress to `localStorage` and mirrors it to a compact bitmask cookie so progress survives even if one storage mechanism is unavailable.
  - **Export / Import**: Inline **Export JSON** panel (with **Copy JSON**, **Select All**, and **Download File**) and JSON import compatible with `souvenir-state.json` and `midway-collection-*.json`.
- **Valve-Hosted Icons with Offline Fallback**: Loads hero and souvenir icons from Valve's Dota 2 CDN (`cdn.cloudflare.steamstatic.com`) with automatic fallback to local cached icons in `assets/`.

## Project Structure

```text
.
├── index.html                # Standalone app (HTML, CSS, JS)
├── souvenirs-db.js           # Souvenir database (184 items, Valve CDN icon paths)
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
