# Box Code

> **Box Code is the fastest, cleanest, mobile-first code editor for students.** No AI. No learning paths. No bloat. Open → write → run → share.

## Features Implemented

- **CodeMirror 6 Editor**: Syntax highlighting, bracket matching, auto-indent, line numbers, double-tap line number to select entire line, 3 themes (**Dark**, **Light**, **High Contrast**) + Auto system theme, adjustable **12–20px** JetBrains Mono font, non-AI keyword + local identifier autocomplete.
- **Multi-Language Tabs (max 5)**: C, C++, Python, JavaScript, HTML/CSS/JS, Java. Swipe left/right between tabs with dots indicator.
- **Mobile-First UX**:
  - Portrait: Code top + bottom-sheet output (40% / 80% / collapsed) with iOS spring animation + sticky thumb-zone **Run** button (long-press Run for STDIN).
  - Landscape: Split view (55% code / 45% output or preview).
  - Quick Symbol Bar (`{ } ( ) [ ] " ' ; = < > / \ * + -`) above mobile keyboard.
  - Pull-to-refresh to re-run, haptic compile pulse, 3px error shake, clickable line numbers in compiler errors.
- **Run & Output**: Streaming execution via WebSocket `/ws/execute`, multi-line STDIN, last 10 runs output history (swipeable), HTML/CSS/JS 500ms debounced live preview + console capture.
- **Share, Download & Embed**: One-tap `/s/:id` read-only share page with Fork + 30-day expiry in SQLite, `/embed/:id` LMS iframe embed, and `.c` / `.cpp` / `.py` / `.js` / `.html` / `.java` download.
- **Teacher Mode (`/room`)**: Create a room (`BOX-XXXX` 6-char code), assign starter code/templates, broadcast updates live to all students via WebSocket, and watch student run status & outputs on the live dashboard.
- **PWA**: Installable `manifest.webmanifest` + offline Service Worker + 30s localStorage auto-save.

## Local Development & Running

```bash
npm install
npm run build
npm start
```

Server runs on `http://0.0.0.0:3000`.

## Production Deployment with Self-Hosted Piston (Mumbai `ap-south-1` / Hetzner)

```bash
docker compose up -d --build
```

When `PISTON_URL` is set, Box Code delegates execution to the isolated Piston Docker container; otherwise it uses the built-in sandboxed local runner (`gcc`, `g++`, `python3`, `node`, `javac`/`java`).
