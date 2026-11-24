# Smart E-Mobility Hub

## Project layout

- `src/client/`: UI shell, role page templates, app logic, and stylesheet.
- `src/server/`: Node.js server and JSON state API.
- `src/shared/`: domain rules shared by UI and server.
- `tests/`: built-in Node.js tests.
- `report/`: LaTeX report source, figures, and bibliography.
- `server.js`: compatible local entry point.
- No npm dependencies required.
- `references/`: assignment/specification PDFs.
- `archive/`: original source ZIP.

## Run the UI locally

Use Node.js 22 with npm. The demo Hub catalog is loaded automatically.

```bash
OPERATOR_EMAILS=operator@example.com npm start
```

Open http://127.0.0.1:3000, create the listed operator account, then create user accounts as needed. Operator emails are comma-separated; all other registrations receive the User role. The backend stores shared hub/inventory state and account data under the ignored `data/` directory. User bookings update shared vehicle availability; Operators see bookings, while Users see only their own.

## Demo walkthrough

1. In a User tab, open **Plan a journey**, confirm A and B, then continue to **Find a vehicle**. The booking uses the proposed pickup and return Hubs. Complete the simulated payment within five minutes.
2. Use **My reservations** to demonstrate pickup, return, cancellation, and the 15-minute pickup grace period. Use **Reserve parking** and **Charging** to create additional bookings.
3. In an Operator tab, check **Usage statistics** and **Smart charging schedule**. Assign a charging point and verify the User receives the update. Review incidents and run a **What-if simulation**.

Address lookup uses OpenStreetMap Nominatim; route geometry uses OSRM. Hub locations and reported inventory are operator-entered demo data. Reservations and costs are simulated; inventory changes and bookings persist across accounts.

For a temporary public preview, run these commands in two terminals:

```bash
PORT=4173 DEMO_EPHEMERAL=1 OPERATOR_EMAILS=operator@example.com node server.js
cloudflared tunnel --url http://127.0.0.1:4173
```

The tunnel prints a temporary public URL. Ephemeral account/state data resets when the server stops; only the UI page, its scripts, and the state API are served.

## Run backend checks

```bash
npm test
```

## Build the report

```bash
cd report
latexmk -pdf -interaction=nonstopmode main.tex
```

The final report includes the requirements, use-case model, design views, workflow diagrams, demo screen sequence, test-case summary, and AI-use disclosure.
