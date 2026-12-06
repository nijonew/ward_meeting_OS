# Ward OS

Run the TanStack Start app locally with Node 24 and npm 11.

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Set `SUPABASE_URL` and `SUPABASE_ANON_KEY` to a test Supabase project. Set `APP_URL` to the address Vite prints if you’re testing email links. The optional settings in `.env.example` enable the announcement job and reminder emails.

```sh
npm run test:start
npm run test:oracles
npm run typecheck
npm run lint
```

Run `npm run build` and `npm start` to serve the production build locally. Run `npm run test:vercel` to build and smoke-test the Vercel package. See the [migration guide](docs/tanstack-start-migration.md) for database migrations and deployment checks.

GitHub Actions runs the app checks and PostgreSQL fixtures on pull requests. To run every SQL fixture locally, use `bash scripts/test-sql.sh <disposable-postgres-database>`.
