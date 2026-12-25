# OKR Planner

Plan a team's quarter by ranking objectives against available person-sprints. A Go server serves the React/TypeScript UI and JSON API from one origin. The default database is SQLite.

## Run a prebuilt release

Download the archive for your system from [GitHub Releases](https://github.com/jeremy-clerc/okrs-planner/releases) and extract it. Each archive contains the server with the UI embedded and this guide. No local Go, Node.js or Nix installation is required.

| System | Archive |
| --- | --- |
| Linux on x86-64 | `okrs-planner-linux-amd64.tar.gz` |
| macOS on Apple silicon | `okrs-planner-darwin-arm64.tar.gz` |

Compare the archive’s SHA-256 hash with the entry in the release’s `SHA256SUMS`. From a writable directory containing the extracted executable, run

```sh
ADDR=127.0.0.1:3000 ./okrs-planner
```

Open [localhost:3000](http://localhost:3000). For upgrades, back up your database and replace the executable while the server is stopped. Keep the same working directory or set an absolute `DATABASE_URL`.

## Run locally

### Build with Nix

From the repository root, run

```sh
nix-shell --run 'make build'
ADDR=127.0.0.1:3000 ./okrs-planner
```

The pinned [shell.nix](shell.nix) supplies Go 1.26.10, Node.js 24.22.3 with npm, a C compiler for SQLite, Make, Git, SQLite tools and trusted CA certificates. The first run downloads the toolchain and dependencies. For an interactive shell, run `nix-shell`, then `make test build` to test and compile in one pass.

The executable embeds the frontend. You can move it to a writable directory and run it without a frontend build or a source checkout. The default database path is relative to the **working directory**. Start from the same directory each time or set `DATABASE_URL` to an absolute path.

### Build without Nix

Use Go 1.25 or newer, a C compiler, Node.js 24 with npm and GNU Make. Run `make build` or use the underlying commands directly.

```sh
npm ci --prefix web
npm run build --prefix web
CGO_ENABLED=1 go build -trimpath -tags embedui .
ADDR=127.0.0.1:3000 ./okrs-planner
```

Open [localhost:3000](http://localhost:3000). With no authentication settings the app runs in demo mode. For a shared deployment, [configure OpenID Connect](#sign-in-with-openid-connect). An empty database starts with an editable Platform Team for the current UTC quarter. Its Jira URLs are examples. To start with a blank database, set `SEED_DEMO=false` before the first launch. Starting the app again preserves saved plans.

For frontend development, run `go run .` on port 3000 and `npm run dev --prefix web` in another terminal. Vite proxies `/api` to Go. The development server reads `web/dist` from disk. Rebuild the standalone executable with `make build` after frontend changes.

## Plan a quarter

1. Choose or create a team in the header, then select a quarter. In demo mode, choose a username from the account menu or at your first save. In SSO mode, sign in with your organization’s account.
2. Open **Team capacity**. Review the quarter length and add people with a capacity from 0 to 1 and their holiday weeks. A new quarter copies the most recent preceding roster, or the earliest saved roster if none precedes it. It starts with no holidays, dependencies, objectives or rankings. The first save creates an independent snapshot.
3. Open **Blocked time** in Planner or Team capacity to adjust reservations.
4. Review **Dependencies**. Accepted requests reserve their full size, even if they alone put the team over capacity. Pending and refused requests consume nothing. You can change any decision.
5. Open **Ideas** or click **Choose ideas** in the planner. Mark favorites and choose which ones to move into the selected quarter.
6. Use **Rank objectives** to build a team proposal, then **Apply to plan** to use it. Drag the handles, use the row menu, or edit the priority number. For keyboard reordering, focus a handle, press Space, use the arrow keys, then press Space again. Clear search and filters before dragging. **Export** downloads the quarter, roster, requests and ranked objectives as CSV.

**Team capacity** shows how many sprints are used and how many remain after blocked time, accepted dependencies and objectives in the plan. A red number shows how far reservations exceed capacity.

### From ideas to objectives

The **Pool of ideas** belongs to the team across all quarters. Choose **Add idea** to suggest work with a title, an optional description (up to 4,000 characters) and an optional Jira URL. Estimates can wait until planning. Jira links open in a new tab. No Jira credentials are required and no issue data is synchronized.

Select the heart beside an idea to prefer it. Each account can prefer any number of ideas once each. Select the heart again to withdraw a preference. Ideas with the most preferences come first, with ties in submission order. **My favorites** filters the list to your picks. Voting leaves capacity and quarterly rankings unchanged.

- **Move to objectives** lets you review the description and Jira link, choose the priority and optionally enter a sprint estimate.
- **Select multiple** lets you move several ideas together. Fill in any known estimates and leave the rest blank. The planner appends them in preference order. You can reorder them in the planner afterwards.
- **Reuse objective** brings an existing objective from another quarter directly into the selected plan. It appears when the team has eligible work to reuse.

Saving a move adds the objectives and removes the selected ideas and their preferences together. Canceling leaves the pool intact. Expand descriptions when reviewing ideas, ranking objectives or estimating work. Objective descriptions also appear in search and CSV exports.

### Calendar dates and sprint count

New plans use the first and last days of the selected calendar quarter. **Automatic from dates** includes both dates and rounds the duration down to the nearest half sprint. Each complete week counts as 0.5 sprint. A 90-day quarter gives 6 sprints, and 91 or 92 days give 6.5. The same rule applies to previously saved automatic plans. Enter holiday weeks per person, including any public holidays you want to deduct.

In **Team capacity**, click the sprint count under **Quarter length** to edit the dates, select **Manual override** to enter a sprint count with up to two decimals, or choose **Reset to calendar quarter**. The preview shows the impact on team capacity and the budget for objectives. Changes apply only to the selected quarter. Plans saved before date support keep their existing sprint count until you switch to automatic calculation.

### Rank objectives together

Open **Rank objectives** and pick your favorites in priority order, or choose **Add all**. Use the drag handles or arrow buttons to reorder your list. **Save ranking** replaces your previous ranking for this team and quarter. Use **Clear** and **Withdraw ranking** to retract it.

Each person's first pick earns one point per objective in the pool, then one less point per place. With eight objectives, a top three earns 8, 7 and 6 points. Unranked objectives earn zero. The team proposal sorts by total points and breaks ties using the current plan order. A deleted objective drops out of all rankings. Adding or removing an objective changes the pool size used in scoring.

**Team proposal** previews the capacity cutoff after blocked time and dependencies. **Apply to plan** makes that order the shared priority. Subsequent votes never reorder the shared plan automatically. The manual controls remain available. As with estimates, rankings belong to the signed-in account or demo username and are visible in the team API.

### Reserve blocked time

New quarters reserve one full-time person for **Interrupt / MRO** and 10% of team capacity for **Fun / Innovation**. A full-time person costs one person-sprint per sprint in the quarter. Percentages all use the same total after holidays, before other time blocks and dependencies. You can add categories, use fractional people, reserve a fixed number of sprints, set an amount to zero or remove a category.

Each category is rounded to the nearest 0.01 sprint, with ties rounded up, before the planner adds the costs. For a team with 24.95 sprints, two 10% categories each cost 2.50 sprints. Together they reserve 5 sprints and leave 19.95 before dependencies. The planner, the objective cutoff and the CSV export all use those same amounts.

The planner shows blocked time separately and flags a shortfall if it and accepted work exceed capacity. Quarters saved before this feature keep their existing allocations. Choose **Edit** beside **Blocked time**, then **Restore defaults** and save to add the two standard categories to an existing quarter.

### Estimate together

An objective moved without an estimate appears as **Unsized**. In **Planner**, filter by **Unsized** and click **Estimate** to add the first estimate or set a manual size. Until then, it keeps its priority and stays out of capacity and fit calculations. The CSV export leaves its size blank. Dependencies still require a size.

Click a sprint size in **Planner** or **Dependencies** to open **Sprint estimates**. Enter your own estimate and save. Everyone can see the individual estimates. Each participant has one estimate per item per quarter, and changing your number replaces your previous contribution. The planner records a creator’s estimate only when provided. When you reuse an objective, the planner suggests its previous size if available. The old votes stay in their original quarter. Sample items retain their starting sizes until someone estimates them.

The default size is the arithmetic mean rounded once to the nearest 0.5 sprint. Ties round up, with a minimum of 0.5 for positive work. For example, 3 and 4.5 average to 3.75, so the plan uses 4. Choose **Override** to specify an exact manual size with up to two decimals. Estimates can still change while the override is active. **Use average** restores the latest calculation. Both the capacity cutoff and CSV export use the effective size.

### How the cutoff works

One sprint is two weeks. Each person's contribution is `capacity × (sprints − holiday weeks / 2)`. For example, with six sprints and two holiday weeks, someone at 0.6 capacity contributes three person-sprints. Holidays may cover the entire calendar period, and each person's contribution bottoms out at zero. The team's capacity is the sum of all contributions. Capacity, holiday weeks and estimates accept up to two decimal places. Allocation uses integer units internally.

The planner deducts blocked time and accepted dependencies before taking whole objectives in priority order. The first sized objective that would exceed the balance and all lower-priority sized objectives are marked **Below the line**. In a six-sprint example with 30 available person-sprints, Interrupt / MRO reserves 6, innovation reserves 3 and accepted requests reserve 5. The remaining 16 can fund objectives.

## Configuration

| Environment variable | Default | Purpose |
| --- | --- | --- |
| `ADDR` | `0.0.0.0:3000` | Go HTTP listen address. Use `127.0.0.1:3000` for local-only access. |
| `DATABASE_URL` | `data/planner.db` | A SQLite path or DSN, or a `postgres://` or `postgresql://` URL. |
| `SEED_DEMO` | `true` | Set to `false` to skip the sample on an empty database. |
| `AUTH_MODE` | `demo` unless an `OIDC_*` variable is present | Set to `oidc` for SSO. Explicit `demo` enables unverified usernames. |

For PostgreSQL, supply a connection URL for an existing database with permission to create the `teams` table and, when using SSO, the `oidc_sessions` table and its index. For example, with credentials supplied by the deployment environment, run

```sh
DATABASE_URL='postgres://planner@db.example.org/okrs?sslmode=verify-full' SEED_DEMO=false go run .
```

The same schema and queries run on both drivers. Switching the URL selects a separate data store. Existing SQLite records require a separate transfer. Keep the SQLite data directory on a persistent volume and use a SQLite-aware backup when the service is running.

## Sign in with OpenID Connect

1. Register a **confidential web application** with your identity provider. Enable the authorization code flow with PKCE (S256) and a client secret. Assign the application to the people who should be able to use the planner.
2. Register the exact redirect URI `https://planner.example.org/api/auth/callback`, replacing the hostname with your public domain. Use the same origin for the UI and API. For local testing, HTTP is allowed on loopback, for example `http://localhost:3000/api/auth/callback`.
3. Supply the settings below to the Go server. Inject `OIDC_CLIENT_SECRET` from your deployment’s secret store. Keep secrets out of the web build, repository and logs. The issuer must match the provider’s discovery metadata, including any tenant path.
4. Start the server and choose **Continue with SSO**. Check that the account menu shows your name, that only authorized teams appear, and that **Sign out** takes you back to the sign-in screen.

```sh
export AUTH_MODE=oidc
export OIDC_ISSUER_URL=https://login.example.org/realms/company
export OIDC_CLIENT_ID=okr-planner
export OIDC_REDIRECT_URL=https://planner.example.org/api/auth/callback
export SEED_DEMO=false
# OIDC_CLIENT_SECRET is supplied separately by the deployment.
go run .
```

Set `AUTH_MODE=oidc` explicitly in a shared deployment so startup fails if configuration is missing or discovery fails. Serve the app over HTTPS and forward the original Host header if using a reverse proxy. Avoid logging callback query strings. The Go server needs outbound access to discovery, the token endpoint and the provider’s public signing keys.

### Access and sessions

All team reads and writes require sign-in in OIDC mode. Demo cookies are ignored and the username endpoint is disabled. By default, anyone admitted by the provider for this client can create teams and read and edit all teams. With a public or multi-organization issuer, restrict application assignment or require a group before allowing access.

| Optional setting | Behavior |
| --- | --- |
| `OIDC_SCOPES` | Space-separated scopes, default `openid profile email`. The app always requests `openid`. Include `groups` if your provider requires that scope to issue the claim. |
| `OIDC_REQUIRED_GROUP` | Require an exact group name or ID, such as `planning-staff`, for the entire workspace. |
| `OIDC_TEAM_GROUPS` | JSON mapping team IDs to required groups, for example `{"platform":"engineering"}`. Find IDs in the signed-in `GET /api/teams` response. Unlisted teams, including newly created ones, remain shared with everyone admitted to the workspace. |

Group checks use a string array in the signed ID token’s `groups` claim. If a required group is absent, access is denied. A team-specific group applies in addition to the workspace group. Membership is refreshed at the next sign-in. All users with access to a team have the same editing permissions.

The backend discovers the provider and validates state, PKCE, token signature, issuer, audience, expiry and nonce. A sign-in attempt expires after ten minutes. The browser receives an opaque HTTP-only, SameSite=Lax cookie, marked Secure on HTTPS. Sessions live in the planner database and expire at the earlier of ID token expiry or eight hours. The planner discards provider tokens after sign-in. **Sign out** revokes the current planner session and leaves the provider session active.

### Moving demo votes to SSO

Each account has a stable key derived from the issuer and subject (`sub`). Names and email addresses are display labels only. Existing demo idea preferences, rankings and estimates keep counting and remain separate from SSO contributions unless explicitly linked.

To link historical votes, back up the database, stop other writers and verify the provider subject for each demo username. For one startup, set `OIDC_LEGACY_USERS` to a JSON object such as `{"Ana":"subject-from-provider"}`. The server transfers matching idea preferences, rankings and estimates across all teams and quarters in one transaction. If both accounts contributed to the same vote, startup stops and the transfer rolls back. Remove this setting after success. No migration is needed for an empty database.

### Demo mode and collaboration

Use demo mode only with a trusted group and a separate database. Everyone with network access can read all teams. Any chosen name permits edits. The server stores the name in an unsigned HTTP-only, SameSite=Lax cookie for one year. Signing out clears that cookie.

The server stores a team-wide idea pool and versioned quarterly snapshots. On first startup after upgrading from v0.0.2, it adds an empty ideas column to existing teams. Changes are validated and saved atomically with a revision check. The UI checks for updates on focus and every 15 seconds outside forms. Idea preferences, personal rankings and individual sprint estimates merge with the latest plan and retain other users’ contributions. For competing plan or override changes, the stale write receives HTTP 409. The UI reloads the team and asks the editor to reapply their change. This design favors small teams and modest plan sizes. A full plan edit sends the selected quarter. Estimate-only edits send the item ID and estimate. The server rewrites one team record per save.

## Continuous integration and releases

[Build and release](.github/workflows/ci.yml) runs on pull requests, pushes to `main`, version tags and manual runs. It tests the frontend and backend against SQLite and a disposable PostgreSQL service, builds the UI once, then compiles and tests the embedded application on native runners. The Linux AMD64 and Apple silicon packages are available as workflow artifacts for seven days. Use **Actions → Build and release → Run workflow** to build packages without publishing.

To publish a release, tag a tested commit and push that tag. For example, from the commit you want to release, run

```sh
git tag -a v1.2.3 -m "Release v1.2.3"
git push origin v1.2.3
```

Choose an unused version. A tag such as `v1.2.3-rc.1` publishes a prerelease. A tag such as `v1.2.3` publishes a stable release. After all packages succeed, the publish job uses GitHub’s built-in token to create the release with generated notes, both archives and `SHA256SUMS`. Only this job has write permission. Keep tag creation restricted to trusted maintainers. No personal access token or OIDC credentials are needed.

## Tests

Run `make test` to install locked frontend dependencies, build the UI, run the tests and verify that the embedded planner works from an empty directory. To run individual checks during development, use

```sh
go test ./...
go vet ./...
npm test --prefix web
npm run build --prefix web
```

The tests run a local OIDC provider with signed tokens. They require no external account or credentials. Set `TEST_POSTGRES_URL` to a disposable PostgreSQL database when running `go test ./...` to include the PostgreSQL API and session tests. SQLite tests use isolated databases.
