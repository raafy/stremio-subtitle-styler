# Subtitle Styler — Stremio Addon

Full subtitle customization addon for Stremio: styling, format conversion, timing adjustments, and encoding fixes.

## Features

- **Font & Text Style** — Font size, color, family, bold, italic
- **Background** — Custom background color with opacity
- **Outline & Shadow** — Outline color/width, shadow color/offset/blur
- **Position** — Top, middle, bottom placement with vertical margin
- **Timing** — Offset subtitles (ms) and speed multiplier
- **Encoding** — Auto-detect or force specific encoding (fixes garbled text)
- **Format Conversion** — Convert SRT/ASS → VTT or VTT → SRT

## Install & Run

```bash
cd ~/Code/stremio-subtitle-styler
npm install
npm start
```

The addon runs at `http://127.0.0.1:7000`.

## Configuration

Open `http://127.0.0.1:7000/configure` in your browser to customize settings. Changes are saved to `config.json`.

## Add to Stremio

1. Open Stremio → Addons → Search
2. Paste the addon URL: `http://127.0.0.1:7000/manifest.json`
3. Click Install

## Processing Pipeline

When a subtitle URL is passed through `/api/process?url=...`:

1. **Encoding fix** — Auto-detect or force-convert to UTF-8
2. **Format conversion** — Convert to the configured target format (VTT/SRT)
3. **Timing adjustment** — Apply offset and speed multiplier
4. **Style injection** — Inject CSS styles into VTT or update ASS style definitions

## API Endpoints

| Endpoint | Method | Description |
|---|---|---|
| `/configure` | GET | Configuration UI |
| `/api/config` | GET | Get current config as JSON |
| `/api/config` | PUT | Update config (JSON body) |
| `/api/process?url=...` | GET | Process a subtitle URL with current config |
| `/manifest.json` | GET | Addon manifest |

## License

MIT
