# Smart E-Mobility Hub

## Project layout

- `report/`: LaTeX report source, figures, and bibliography.
- `ui/`: standalone UI demo (`Submit2-UI-Design.html` + `app.js`).
- `server.js`: local Node.js server and JSON state API. No npm dependencies required.
- `references/`: assignment/specification PDFs.
- `archive/`: original source ZIP.

## Run the UI with the local backend

```bash
node server.js
```

Open http://127.0.0.1:3000. The backend stores demo state in `data/state.json`; that local data directory is ignored by Git. Opening the HTML directly still works with browser local storage as a fallback.

## Demo walkthrough

1. In **User view**, open **Find a vehicle**, choose **Reserve**, and confirm the sample booking.
2. Open **My reservations** to demonstrate pickup, return, cancellation, and the 15-minute unclaimed-booking expiry.
3. Switch to **Operator view**; show **Network monitor**, review an incident, then run a **What-if simulation**.

The role switch is for demonstration only. Data, costs, routes, and operational events are simulated.

For a temporary public preview, run these commands in two terminals:

```bash
PORT=4173 DEMO_EPHEMERAL=1 node server.js
cloudflared tunnel --url http://127.0.0.1:4173
```

The tunnel prints a temporary public URL. Demo edits are shared in memory and reset when the server stops; only the UI page, its scripts, and the state API are served.

## Run backend checks

```bash
node --test
```

## Build the report

```bash
cd report
latexmk -pdf -interaction=nonstopmode main.tex
```

The final report includes the requirements, use-case model, design views, workflow diagrams, demo screen sequence, test-case summary, and AI-use disclosure.
