# OKR Planner

Plan a team's quarter by ranking objectives against available person-sprints. A Go server serves the React/TypeScript UI and JSON API from one origin. The default database is SQLite.

## Run locally

Use Go 1.24 or newer, a C compiler for the SQLite driver, and Node.js 24 with npm. From the repository root, run

```sh
npm ci --prefix web
npm run build --prefix web
go run .
```

Open [localhost:3000](http://localhost:3000). An empty database starts with an editable Platform Team for the current UTC quarter. Its Jira URLs are examples. To start with a blank database, set `SEED_DEMO=false` before the first launch. Starting the app again preserves saved plans.

For frontend development, keep the Go server on port 3000 and run `npm run dev --prefix web` in another terminal. Vite proxies `/api` to Go. The Go server serves the most recent build in `web/dist`.

## Plan a quarter

1. Choose or create a team in the header, then select a quarter. Choose a username from the account menu or at your first save.
2. Open **Team capacity**. Click the quarter length to set the sprint count. Add people with a capacity from 0 to 1 and their holiday weeks. A new quarter initially uses the preceding roster and sprint count, falling back to the earliest saved roster or six sprints. It starts with no holidays, dependencies or objectives. The first save creates an independent snapshot.
3. Review **Dependencies**. Accepted requests reserve their full size, even if they alone put the team over capacity. Pending and refused requests consume nothing. You can change any decision.
4. In **Planner**, add objectives or reuse work from another quarter in the same team. Enter an estimate in sprints and optionally paste a full Jira issue URL. The link opens Jira in a new tab. No Jira credentials are required and no issue data is synchronized.
5. Drag the handles, use the row menu, or edit the priority number. For keyboard reordering, focus a handle, press Space, use the arrow keys, then press Space again. Clear search and filters before dragging. **Export** downloads the quarter, roster, requests and ranked objectives as CSV.

### Estimate together

Click a sprint size in **Planner** or **Dependencies** to open **Sprint estimates**. Enter your own estimate and save. Everyone can see the individual estimates. Each username has one estimate per item per quarter, and changing your number replaces your previous contribution. A new item uses its creator’s estimate. For a copied objective, the old size is suggested as the new creator’s estimate. The old votes stay in their original quarter. Sample items retain their starting sizes until someone estimates them.

The default size is the arithmetic mean rounded once to the nearest 0.5 sprint. Ties round up, with a minimum of 0.5 for positive work. For example, 3 and 4.5 average to 3.75, so the plan uses 4. Choose **Override** to specify an exact manual size with up to two decimals. Estimates can still change while the override is active. **Use average** restores the latest calculation. Both the capacity cutoff and CSV export use the effective size.

### How the cutoff works

One sprint is two weeks. Each person's contribution is `capacity × (sprints − holiday weeks / 2)`. For example, with six sprints and two holiday weeks, someone at 0.6 capacity contributes three person-sprints. The team's capacity is the sum of all contributions. Capacity, holiday weeks and estimates accept up to two decimal places. Allocation uses integer units internally.

The planner subtracts accepted dependencies first, then takes whole objectives in priority order. The first objective that would exceed the balance and everything below it are marked **Below the line**. In the sample, 30 available sprints fund 5 sprints of dependencies and 22 sprints of objectives. The next objective needs 5 sprints and only 3 remain. Move the 3-sprint search objective above the cutoff to see an exact fit.

## Configuration

| Environment variable | Default | Purpose |
| --- | --- | --- |
| `ADDR` | `0.0.0.0:3000` | Go HTTP listen address. Use `127.0.0.1:3000` for local-only access. |
| `DATABASE_URL` | `data/planner.db` | A SQLite path or DSN, or a `postgres://` or `postgresql://` URL. |
| `SEED_DEMO` | `true` | Set to `false` to skip the sample on an empty database. |

For PostgreSQL, supply a connection URL for an existing database with permission to create the `teams` table. For example, with credentials supplied by the deployment environment, run

```sh
DATABASE_URL='postgres://planner@db.example.org/okrs?sslmode=verify-full' SEED_DEMO=false go run .
```

The same schema and queries run on both drivers. Switching the URL selects a separate data store. Existing SQLite records require a separate transfer. Keep the SQLite data directory on a persistent volume and use a SQLite-aware backup when the service is running.

### Collaboration and identity

This proof of concept is for a trusted group. Everyone with network access can read all teams. Any chosen name permits edits. The server stores the name in an unsigned, HTTP-only, SameSite=Lax cookie for one year and records the last editor per team. Signing out clears that cookie. For production, replace the `Identity` adapter in `identity.go` with verified SSO, protect read routes, and add team-level authorization.

The server stores versioned JSON quarter snapshots per team. Changes are validated and saved atomically with a revision check. The UI checks for updates on focus and every 15 seconds outside forms. Individual estimate submissions from the size dialog merge with the most recent plan and retain other users’ estimates. For competing plan or override changes, the stale write receives HTTP 409. The UI reloads the team and asks the editor to reapply their change. This design favors small teams and modest plan sizes. A full plan edit sends the selected quarter. Estimate-only edits send the item ID and estimate. The server rewrites one team record per save.

## Tests

```sh
go test ./...
go vet ./...
npm test --prefix web
npm run build --prefix web
```

Set `TEST_POSTGRES_URL` to a disposable PostgreSQL database when running `go test ./...` to include the PostgreSQL integration test. It creates a team and writes two quarterly plans. SQLite tests use isolated databases.
