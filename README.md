# DunDur SupplyChain — Dunder Mifflin Supply Chain Command

**Branch Wars: Code Edition — Path 4 (The Dunder Mifflin Supply Chain Disaster) · Checkpoint 1 (`checkpoint-1`)**

Real-time South Indian freight visibility and supply chain control-room dashboard built with Next.js 16 (App Router) and TypeScript. Every mutation, validation check, and status transition runs server-side behind a REST API backed by disk persistence (`data/store.json`), paired with a live MapLibre GL corridor map using desaturated OpenStreetMap raster tiles and OSRM road-snapped routing.

Repository: `[https://github.com/srujan918/DunDur-SupplyChain.git](https://github.com/srujan918/DunDur-SupplyChain.git)`

---

## Key Features (Checkpoint 1)

- **Role-Based Operator Gateway (`/login`)**: Unauthenticated visits to `/` redirect server-side to `/login`, with demo operator presets for **Fleet Commander**, **Hub Dispatcher**, and **Compliance Auditor**.
- **Server-Side Rule Engine (`lib/shipmentEngine.ts`)**: Enforces valid shipment state transitions (`DISPATCHED` -> `IN_TRANSIT` -> `DELAYED` / `MISSING` -> `DELIVERED`), input bounds (such as paper ream limits), and KPI/emission calculations on the server. Illegal transitions return HTTP `400` with structured error responses.
- **Disk-Backed Persistence (`lib/serverStore.ts` + `data/store.json`)**: All dispatches, telemetry ticks, incident logs, and demo resets persist to disk via `/api/shipments` and `/api/reset`—surviving page reloads and fresh browser sessions with zero external database setup.
- **Live South Indian Corridor Map (`MapLibre GL JS`)**:
  - Desaturated OpenStreetMap raster tiles (no third-party tile API key required).
  - Flattened, map-aligned directional truck markers (`pitchAlignment: 'map'`, `rotationAlignment: 'map'`).
  - Road-snapped highway polylines via OSRM (`lib/osrm.ts`), cached per `originId->destId` corridor, with automatic local waypoint fallback (`lib/routes.ts`) if offline.
  - Seeded hubs and corridors across **Bengaluru DC**, **Chennai Depot**, **Mumbai DC**, **Hyderabad**, **Kochi**, and local stops (e.g., Whitefield branch, KR Puram Cable Bridge, Coimbatore L&T Bypass).
- **Control-Room Telemetry & Audit Trail**:
  - Live Matrix, Event Ledger, Telemetry Inspector, Quick Shipment Select, and Incident Alerts.
  - Uppercase 12-hour `AM`/`PM` timestamps, `Inter` typography with `tabular-nums`, and flat hairline styling with Signal Orange (`#EA580C`) accents.
  - Client-side validation preserves form inputs on rejected dispatches; `Pause Feed` / `Resume Feed` and `Reset Demo` controls support deterministic walkthroughs.
- **One-Click CSV Export**: Exports the audit ledger for compliance and review.

---

## Tech Stack

- **Framework**: Next.js 16 (App Router, Turbopack), React, TypeScript
- **Styling & Typography**: Global CSS tokens (`app/globals.css`), `Inter` via `next/font/google` with `tabular-nums`
- **Mapping & Routing**: MapLibre GL JS, OpenStreetMap raster tiles, OSRM routing API with local corridor fallback
- **Backend & Storage**: Next.js Route Handlers (`/api/shipments`, `/api/reset`), pure TypeScript rule engine, local JSON disk persistence (`data/store.json`)

---

## Project Structure

```text
app/
  page.tsx                        # Server-gated entry (redirects to /login without session cookie)
  login/page.tsx                  # Operator auth gateway with role presets
  layout.tsx                      # Root layout and Inter font setup
  globals.css                     # Control-room theme tokens and typography rules
  api/shipments/route.ts          # REST API handler for reads, dispatches, ticks, and status updates
  api/reset/                      # Demo reset endpoint restoring seeded fleet state
components/command/
  header-bar.tsx                  # Operator badge, Sign Out, feed controls, Reset Demo, Dispatch trigger
  event-ledger.tsx                # Timestamped audit log across shipments and system events
  ops/
    fleet-map.tsx                 # MapLibre 3D corridor map, markers, and OSRM route overlays
    telemetry-inspector.tsx       # Active shipment telemetry, ETA, and status transition controls
lib/
  shipmentEngine.ts               # Server-side validation, state machine, KPI and CO2e logic
  serverStore.ts                  # Isolated disk read/write abstraction over data/store.json
  osrm.ts                         # OSRM corridor geometry fetcher with per-corridor caching
  routes.ts                       # Local Indian highway corridor fallback waypoints
  shipments/
    use-shipment-command.ts       # Client state and polling/mutation coordination hook
data/
  store.json                      # Disk-persisted fleet state and event ledger
public/                           # Static assets (including standalone MapLibre worker if bundled)
```

---

## Getting Started (Local Development)

No API keys or `.env` configuration are required for Checkpoint 1.

```bash
git clone https://github.com/srujan918/DunDur-SupplyChain.git
cd DunDur-SupplyChain
npm install
npm run dev
```

Open `http://localhost:3000`. You will be redirected to `/login`—select any operator preset to enter the live command dashboard.

### Type Check

```bash
npx tsc --noEmit
```

---

## Verifying the Backend Live

1. **Inspect raw server state**: Open `http://localhost:3000/api/shipments` in a separate tab to view the live JSON payload returned directly by the server.
2. **Watch network requests**: Open DevTools (`F12` -> **Network** -> **Fetch/XHR**) to observe live requests to `/api/shipments` and `/api/reset`.
3. **Prove disk persistence**: Dispatch a new shipment via **+ Dispatch Shipment**, check `data/store.json` on disk, then refresh (`F5`) or open an Incognito window—the new shipment remains persisted.
4. **Prove server-side rule enforcement**: Attempt an invalid transition (for example, moving a `DELIVERED` shipment back to `IN_TRANSIT` or `DISPATCHED`) or submit an out-of-range ream count. The server rejects the request with HTTP `400` and preserves existing state.

---

## UN SDG Alignment

- **SDG 9 (Industry, Innovation & Infrastructure)**: Real-time corridor visibility across South Indian hubs with instant exception flagging (e.g., `DELAYED` / `MISSING` load alerts along active routes).
- **SDG 12 (Responsible Consumption & Production)**: Tracks paper SKUs including recycled stock (`DM-RCY-A4` vs. virgin lines such as `DM-120GSM-A3`) with recycled-fiber accounting retained in the engine/API payloads and auditable event exports.
- **SDG 13 (Climate Action)**: Aggregates estimated freight emissions (`totalCo2Kg` / `kg CO2e`) across tracked corridors so dispatchers can weigh emissions alongside delivery timing.

---

## Architecture Notes & Known CP-1 Limitations

- **Persistence Layer**: `data/store.json` is an intentional single-file choice for zero-config, offline-safe judging. Because all file I/O is isolated in `lib/serverStore.ts`, migrating to Postgres/Supabase (e.g., a `jsonb` `app_state` row or normalized relational tables) requires changing only that module—without touching `lib/shipmentEngine.ts` or UI components.
- **Authentication**: The `/login` gateway demonstrates role-gated workflows using session cookies and `localStorage` for CP-1. Production deployments should replace demo presets with signed `HttpOnly` sessions or OAuth plus server-side role verification inside every API route handler.
- **Map Routing & Dev Worker**: OSRM requests are cached per corridor and gracefully fall back to local Indian highway waypoints (`lib/routes.ts`) when offline or rate-limited. Under Next.js 16 Turbopack dev mode, MapLibre may log a worker-resolution warning unless its standalone worker script is served from `public/` via `setWorkerUrl`.
- **Emission Estimates**: CO2e figures are calculated deterministically from corridor distance and cargo load inside `lib/shipmentEngine.ts`; production deployments can swap in carrier-specific or GLEC emission factors.

---

## Checkpoint 2 — Inventory Predictor & Local AI Brief

Checkpoint 2 (`checkpoint-2`) extends Checkpoint 1 directly on top of `data/store.json`, `lib/serverStore.ts`, and `lib/shipmentEngine.ts`—adding backward-compatible hub-and-branch paper inventory balances (`inventory`), 30-day demand history (`demandHistory`), restock order workflows (`restockOrders`), and scenario simulation (`simulation`).

### Deterministic Statistical Forecast Engine (`lib/inventoryEngine.ts`)

All stockout forecasts and reorder calculations are deterministic statistical formulas (not trained ML):

- **Daily Burn (`μ`) & Volatility (`σ`)**: Computes mean daily consumption (`muDaily`) and standard deviation volatility (`sigmaDaily`) from each hub × SKU's 30-day `demandHistory` window, scaled dynamically by any active `demandSurgePercent` scenario.
- **Safety Stock & Reorder Point (`ROP`)**: Targets a `95%` service level (`Z = 1.65`) via `safetyStock = round(1.65 * σ * sqrt(leadTimeDays))` and `ROP = round(μ * leadTimeDays + safetyStock)`.
- **14-Day Projection & Health Tiers**: Simulates 14-day stock burn (`projectedReams`) alongside a restocked trajectory arriving after `reorderLeadTimeDays` (`withRestockReams`), classifying items as **Critical** (`effectiveStock <= ROP`), **At Risk** (`<= 1.4 * ROP`, `< 7` days cover, or impacted by a disrupted shipment), or **Healthy**.
- **Live CP-1 Shipment Bridge**: Active `DISPATCHED` and `IN_TRANSIT` loads count toward `incomingHealthyReams`; `DELAYED` and `MISSING` loads are excluded from reliable inbound stock and surfaced as supply disruptions; shipments transitioning into `DELIVERED` credit destination `onHandReams` once on transition in `lib/shipmentEngine.ts`.

### Checkpoint 2 REST APIs

- `GET /api/inventory` — Returns live deterministic KPIs, hub × SKU forecast curves, pending restock recommendations, and recent orders.
- `POST /api/inventory/restock` — Validates (`1..5000` reams, HTTP `400` on invalid bounds) and approves (`APPROVE`, creating a real persisted CP-1 shipment via `createShipment`) or dismisses (`DISMISS`) restock recommendations.
- `POST /api/inventory/simulate` — Applies demand surge scenarios (`SET_SURGE` `0%` / `+25%` / `+50%`), advances simulated consumption (`ADVANCE_DAY`), or restores Day 0 forecast baseline (`RESET_SIM`).
- `GET` / `POST /api/inventory/brief` — Probes local LLM availability and synthesizes an on-demand operational dispatch brief (`headline`, 3 `priorities`, `sustainabilityNote`) from deterministic forecast JSON, with automatic instant `rule-fallback` when port `8000` is offline.

### UI & Control-Room Updates

- **`Inventory Predictor` Tab**: Displays a 4-cell predictor KPI strip, `Demand Surge` (`0%`, `+25%`, `+50%`), `+1 Day`, and `Reset Forecast` controls, filterable Hub × Product forecast table, interactive 14-day inline SVG projection chart, Dispatch Brief card, and Restock Recommendations Queue with one-click **Approve & Dispatch** (`Track on Map` link).
- **CP-1 -> CP-2 Telemetry Bridge**: `DELAYED` and `MISSING` shipments in the Telemetry Inspector display a live `Stock Impact` callout linking directly into that SKU's forecast in `Inventory Predictor`.
- **Plain-English Supply Labels (`lib/labels.ts`)**: Normalizes raw codes across UI views into `#10X` shipment numbers, plain product names (`Recycled A4 Paper`, `Heavy A3 Paper`, etc.), hub labels, and humanized ledger messages while keeping raw codes intact in `data/store.json`.
- **Scoped Chrome & Readouts**: Shared 4-card shipment KPI strip (`Active Shipments`, `Delayed / Missing`, `On-Time Rate`, `Freight Footprint`) renders exclusively inside `Event Ledger`; shipment status filters and top-right search hide automatically on `Inventory Predictor`; header module badge switches dynamically to `CP-02: INVENTORY PREDICTOR`; footer displays `SCC v0.2.0 (CP-02)`.

### Optional Local AI Dispatch Brief (`E:\LLM`, Offline-First)

Zero cloud API keys are required. Model weights live strictly outside this repository in `E:\LLM\models\`, and `POST /api/inventory/brief` automatically returns deterministic `rule-fallback` output whenever `127.0.0.1:8000` is unavailable.

- Optional environment overrides: `LOCAL_LLM_BASE_URL` (default `http://127.0.0.1:8000/v1`) and `LOCAL_LLM_MODEL` (default `qwen2.5-3b-instruct`).
- Launch the local `llama_cpp.server` backend before clicking **Generate AI Brief**:

```powershell
E:\LLM\venv\Scripts\python.exe -m llama_cpp.server --model "E:\LLM\models\qwen2.5-3b-instruct-q4_k_m.gguf" --model_alias qwen2.5-3b-instruct --host 127.0.0.1 --port 8000 --n_gpu_layers -1 --n_ctx 4096 --chat_format chatml
```

---

## Roadmap (Checkpoints 2–4)

The current schema already reserves `supplierId`, `originWarehouseId`, and `estimatedCo2Kg` hooks alongside the `Reroute / Intervene` slot to support:

- Automated route deviation handling and corridor rerouting.
- Supplier reliability scoring and stock/inventory impact simulation.
- Multi-user transactional persistence (Postgres/Supabase) and verified server-side RBAC.
