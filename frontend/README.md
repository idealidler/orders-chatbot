# Order Ledger — Frontend

React 19 + Vite 8 + TypeScript 6 + Tailwind CSS v4 frontend for the **Order Ledger** e-commerce analytics dashboard (`#dashboard`) and Text-to-SQL chatbot (`#chat`). See the [root README](../README.md) for architecture, backend setup, and data pipeline details.

## Stack & Key Features

- **Framework & UI:** React 19, Vite 8, TypeScript 6, Tailwind CSS v4, Recharts 3, `lucide-react`, `react-markdown`, Oxlint (`oxlint`).
- **Fonts:** Google Fonts `Geist` and `Geist Mono` (`index.html`).
- **Routes (hash-based):**
  - `#dashboard` (default): KPI cards, multi-select filters (`Year`, `Segment`, `Region`, `Category`), continuous monthly trend chart, gross-to-net reconciliation bridge, category breakdown, tabbed Product / Annual / Segment-matrix ledger with CSV export, and follow-up SQL cards.
  - `#chat`: Multi-turn Text-to-SQL chat (up to 4 follow-up turns), abortable requests, trust badges, copyable SQL toggle, Recharts KPI/Bar/Area/Donut views, paginated tables with CSV formula-injection neutralization, refusal cards, and rate-limit retry countdown.
- **Global chrome:** Collapsible sidebar, tabbed Reference Drawer (`Data definitions`, `Data & schema`, `Methodology`), interactive Architecture modal (closed by default), and light/dark theme persisted in `localStorage` (`orders-chat-theme`).

## Environment Variables

Copy `.env.example` to `.env` if pointing to a non-default backend:

| Variable | Default | Notes |
| --- | --- | --- |
| `VITE_API_BASE` | Dev: `http://127.0.0.1:8000` / Prod: `""` | FastAPI backend base URL. Production builds return an explicit configuration error if unset. |

## Scripts

```bash
npm install        # install dependencies (CI uses npm ci)
npm run dev        # start Vite dev server (http://localhost:5173)
npm run lint       # run Oxlint (.oxlintrc.json)
npm run build      # type-check (tsc -b) and build production bundle
npm run preview    # preview production build locally
```

## Key Source Layout

```text
src/
├── App.tsx                  # Hash routing, sidebar/header, modal & drawer state
├── api.ts                   # Typed fetch wrappers for GET /metrics & POST /query
├── types.ts                 # Shared DrawerTab & ChatMessage types
├── index.css                # Tailwind v4 theme & Zinc/Cobalt light/dark tokens
├── hooks/                   # useConversation.ts (4-turn thread, abort), useTheme.ts
├── utils/format.ts          # Formatting, SQL trust badge & follow-up chip parsers
└── components/              # DashboardPage (+ dashboard/*), chat bubbles/charts/table,
                             # ArchitectureModal, InfoDrawer, reference pages
```

## Deployment

Hosted on **Vercel** at `https://orders-chatbot-five.vercel.app`. Set `VITE_API_BASE` as a build-time environment variable pointing to the Render backend URL.
