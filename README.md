# OpsSight â€” Service Operations Intelligence

OpsSight turns a month of imperfect daily usage records into an operations briefing: which service is deteriorating, how much traffic and valid spend are recorded, and where data gaps make a conclusion less certain.

## Quick start

Requires Node.js 20 or later.

```bash
npm install
npm run dev
```

Open <http://localhost:5173>. The one-command development script starts Vite and the Express API together. The API is available at <http://localhost:4000/api/health>.

```bash
npm test
npm run build
```

For a production preview, run `npm run build` then `npm start`; Express serves the built dashboard and API from port 4000.

## Architecture

`data/service-usage.json` â†’ backend validation and normalization â†’ reusable analytics â†’ Express `/api/dashboard` â†’ React dashboard. The frontend reads through the API; it does not import source data. No database or external services are required.

## Product and metric decisions

The briefing and three primary KPIs put deterioration, error rate, demand, and recorded cost above decorative reporting. Requests and costs are summed; error rate is computed as total valid errors divided by matching valid requests, rather than averaging daily percentages. Cost uses integer cents, and cost coverage is disclosed when a value is excluded.

P95 is a daily service-level measurement. The service table shows each service's latest observed daily P95; the trend chart shows a P95 line only after a service is selected. This dataset cannot recover a true period-level P95 without request-level latency distributions or mergeable histograms. Mean daily P95, where used by the alert comparison, is explicitly a mean of daily measurements, not a global percentile.

The operational comparison uses the latest seven days against the preceding seven days per service. An alert is raised when error rate increases at least 0.12 percentage points or mean daily P95 rises at least 20%. Severity becomes critical at 0.5 percentage points or 50% latency increase. These are practical heuristics, not service objectives. Small windows with fewer than five distinct days per side do not trigger a comparison.

Service table status follows that same period comparison: `Critical`, `Watch`, or `No alert`. It is not a claim of live availability.

## Data-quality decisions

- Exact duplicates are removed using normalized record content.
- Null latency is preserved as unavailable and excluded only from latency calculations.
- The negative search cost is excluded from recorded valid cost because the file does not establish that it is a billing credit. Requests, errors, and latency remain usable.
- The October 19 case-normalized Payments-API conflict keeps the canonical `payments-api` row and quarantines the suspicious row. The latter resembles gateway traffic, but is not reassigned without evidence.
- Missing service-days remain missing; out-of-order rows are sorted by date.
- Invalid metric fields are excluded from their own calculations when possible. Unknown service/region or invalid-date rows are quarantined.

Data quality is dataset-wide while dashboard measures reflect selected filters. Accepted rows include observations with a metric issue when other fields remain useful.

The JSON file was supplied for this assignment and is included under `data/`. No dataset license or separate public redistribution permission was present in the supplied brief; verify permission before publishing the repository.

## Verification

Automated tests cover duplicate and conflict handling, missing latency, negative cost, weighted errors, inclusive dates, generic deterioration detection, zero denominators, and regression values from the supplied dataset. Run with `npm test`.

The original dataset has 241 rows. Normalization retains 239 observations, removes one exact duplicate, and quarantines one conflict. It yields 237 valid latency observations, 238 valid cost observations, 44,229,319 requests, 167,518 errors, a 0.37875% weighted error rate, and $16,713.25 recorded valid cost. Coverage is 239/240 (99.58%); the missing observation is web-gateway on October 19.

## Limitations and next improvement

This is historical data, not live monitoring. The identity conflict and negative cost cannot be resolved from the supplied file alone. Alert thresholds should be reviewed against service-level objectives.

The next improvement would be configurable per-service reliability objectives plus request-level latency histograms. That would make alerts service-aware and permit valid aggregate percentile reporting.

## Development checks

Executed during implementation: `npm install`, `npm test` (12 tests passed), `npm run build`, a dependency audit, dataset regression calculations, and a local API/UI startup. Browser-based visual inspection could not connect to the local preview in the computer-use environment; responsive styling is implemented but that visual check remains unverified.

