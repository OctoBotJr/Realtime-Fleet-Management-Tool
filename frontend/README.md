# AssetPulse — Web

Apple-inspired fleet telemetry dashboard. React + Vite + TypeScript + Tailwind, fully
interactive on a typed mock data layer with simulated realtime.

## Run

```bash
cd frontend
npm install
npm run dev      # http://localhost:5180
npm run build    # tsc --noEmit + vite build
npm run preview  # serve the production build
```

## Design system

- **Tokens**: `src/index.css` — CSS variables (RGB channels) for light + dark, tuned
  independently (elevation, border contrast, accent saturation differ per theme).
- **Tailwind**: `tailwind.config.ts` maps tokens to `rgb(var(--x)/<alpha>)` colors,
  custom type scale (`display/title/h2/h3/metric/eyebrow`), motion + shadows.
- **Theme**: `src/theme/ThemeProvider.tsx` — class-based, respects system, persisted,
  no-flash boot script in `index.html`, smooth fade transition.
- **Accent**: single blue (`#0070E0` light / `#0A84FF` dark). Status colors
  (`ok/warn/critical`) are functionally separate.

## Structure

```
src/
  lib/         types.ts · mockApi.ts (data + realtime) · format.ts · cn.ts
  theme/       ThemeProvider
  hooks/       useAuth · useAsync · useLiveSnapshot
  components/
    ui/        Card Button Badge StatusPill UtilizationBar Stat Input
               LivePulse Skeleton EmptyState Segmented Logo
    charts/    chartTheme · AreaTrend · BarBreakdown · ForecastLine · DonutChart
    layout/    AppShell · Sidebar · Topbar · ThemeToggle · UserMenu · navConfig
    domain/    EquipmentCard · SiteRankRow · FaultRow · ScanFeedItem
               GeofenceBadge · ReallocationCard
  pages/       Login · Landing · DealerDashboard · ClientDashboard
               Financials · Forecast · Queue
  routes/      ProtectedRoute
```

## Swapping in a real API

`src/lib/mockApi.ts` is the only integration point. Replace the bodies of `api.*`
methods with `fetch()` calls and point `subscribe()`/`snapshot()` at a WebSocket.
Nothing else in the app touches internal state, and the `types.ts` shapes already
mirror a real fleet REST contract.

## Demo accounts

- Dealer — `dealer@assetpulse.com` / `cat1234`
- Client — `client@assetpulse.com` / `cat1234`

Sign-up also works (in-memory) with either role.
