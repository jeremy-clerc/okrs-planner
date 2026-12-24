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
2. Open **Team capacity**. Review the quarter length and add people with a capacity from 0 to 1 and their holiday weeks. A new quarter copies the most recent preceding roster, or the earliest saved roster if none precedes it. It starts with no holidays, dependencies, objectives or rankings. The first save creates an independent snapshot.
3. Open **Blocked time** in Planner or Team capacity to adjust reservations.
4. Review **Dependencies**. Accepted requests reserve their full size, even if they alone put the team over capacity. Pending and refused requests consume nothing. You can change any decision.
5. In **Planner**, add objectives or reuse work from another quarter in the same team. Enter an estimate in sprints and optionally paste a full Jira issue URL. The link opens Jira in a new tab. No Jira credentials are required and no issue data is synchronized.
6. Use **Rank objectives** to build a team proposal, then **Apply to plan** to use it. Drag the handles, use the row menu, or edit the priority number. For keyboard reordering, focus a handle, press Space, use the arrow keys, then press Space again. Clear search and filters before dragging. **Export** downloads the quarter, roster, requests and ranked objectives as CSV.

### Calendar dates and sprint count

New plans use the first and last days of the selected calendar quarter. **Automatic from dates** includes both dates and rounds the duration down to the nearest half sprint. Each complete week counts as 0.5 sprint. A 90-day quarter gives 6 sprints, and 91 or 92 days give 6.5. The same rule applies to previously saved automatic plans. Enter holiday weeks per person, including any public holidays you want to deduct.

In **Team capacity**, click the sprint count under **Quarter length** to edit the dates, select **Manual override** to enter a sprint count with up to two decimals, or choose **Reset to calendar quarter**. The preview shows the impact on team capacity and the budget for objectives. Changes apply only to the selected quarter. Plans saved before date support keep their existing sprint count until you switch to automatic calculation.

### Rank objectives together

Open **Rank objectives** and pick your favorites in priority order, or choose **Add all**. Use the drag handles or arrow buttons to reorder your list. **Save ranking** replaces your previous ranking for this team and quarter. Use **Clear** and **Withdraw ranking** to retract it.

Each person's first pick earns one point per objective in the pool, then one less point per place. With eight objectives, a top three earns 8, 7 and 6 points. Unranked objectives earn zero. The team proposal sorts by total points and breaks ties using the current plan order. A deleted objective drops out of all rankings. Adding or removing an objective changes the pool size used in scoring.

**Team proposal** previews the capacity cutoff after blocked time and dependencies. **Apply to plan** makes that order the shared priority. Subsequent votes never reorder the shared plan automatically. The manual controls remain available. As with estimates, rankings use the selected username and are visible in the team API.

### Reserve blocked time

New quarters reserve one full-time person for **Interrupt / MRO** and 10% of team capacity for **Fun / Innovation**. A full-time person costs one person-sprint per sprint in the quarter. Percentages all use the same total after holidays, before other time blocks and dependencies. You can add categories, use fractional people, reserve a fixed number of sprints, set an amount to zero or remove a category.

The planner shows blocked time separately and flags a shortfall if it and accepted work exceed capacity. Quarters saved before this feature keep their existing allocations. Choose **Edit** beside **Blocked time**, then **Restore defaults** and save to add the two standard categories to an existing quarter.

### Estimate together

Click a sprint size in **Planner** or **Dependencies** to open **Sprint estimates**. Enter your own estimate and save. Everyone can see the individual estimates. Each username has one estimate per item per quarter, and changing your number replaces your previous contribution. A new item uses its creator’s estimate. For a copied objective, the old size is suggested as the new creator’s estimate. The old votes stay in their original quarter. Sample items retain their starting sizes until someone estimates them.

The default size is the arithmetic mean rounded once to the nearest 0.5 sprint. Ties round up, with a minimum of 0.5 for positive work. For example, 3 and 4.5 average to 3.75, so the plan uses 4. Choose **Override** to specify an exact manual size with up to two decimals. Estimates can still change while the override is active. **Use average** restores the latest calculation. Both the capacity cutoff and CSV export use the effective size.

### How the cutoff works

One sprint is two weeks. Each person's contribution is `capacity × (sprints − holiday weeks / 2)`. For example, with six sprints and two holiday weeks, someone at 0.6 capacity contributes three person-sprints. Holidays may cover the entire calendar period, and each person's contribution bottoms out at zero. The team's capacity is the sum of all contributions. Capacity, holiday weeks and estimates accept up to two decimal places. Allocation uses integer units internally.

The planner deducts blocked time and accepted dependencies before taking whole objectives in priority order. The first objective that would exceed the balance and everything below it are marked **Below the line**. In a six-sprint example with 30 available person-sprints, Interrupt / MRO reserves 6, innovation reserves 3 and accepted requests reserve 5. The remaining 16 can fund objectives.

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

The server stores versioned JSON quarter snapshots per team. Changes are validated and saved atomically with a revision check. The UI checks for updates on focus and every 15 seconds outside forms. Personal rankings and individual sprint estimates merge with the latest plan and retain other users’ contributions. For competing plan or override changes, the stale write receives HTTP 409. The UI reloads the team and asks the editor to reapply their change. This design favors small teams and modest plan sizes. A full plan edit sends the selected quarter. Estimate-only edits send the item ID and estimate. The server rewrites one team record per save.

## Tests

```sh
go test ./...
go vet ./...
npm test --prefix web
npm run build --prefix web
```

Set `TEST_POSTGRES_URL` to a disposable PostgreSQL database when running `go test ./...` to include the PostgreSQL integration test. It creates a team and writes two quarterly plans. SQLite tests use isolated databases.
