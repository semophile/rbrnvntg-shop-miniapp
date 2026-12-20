# rbrnvntg PostgreSQL / private media

Production: Vercel api/index.mjs -> shared HTTP handler -> PostgresDatabase + SupabaseMediaStorage. Local SQLite, D1 and ImageKit adapters remain for tests; they are not Vercel production dependencies.

Namespace: rbrnvntg; 13 tables rbrnvntg.rbrnvntg_*; application role rbrnvntg_app; private bucket rbrnvntg-product-images. src/shared/deployment.ts is the single source for runtime SQL and browser/server bucket validation. DATABASE_URL refuses postgres or another store's application role. No existing project secrets or Vercel attachment were copied.

## Before deployment

Use only the new store's Supabase and Vercel environments. The .env.example values are deliberately empty. Do not reuse another store's bot, IDs, webhook secret, role password, bucket or settings.

Perform a read-only inventory of schema, roles/grants/RLS and buckets. Confirm rbrnvntg schema, rbrnvntg_app role and rbrnvntg-product-images bucket are absent. Apply only migrations/20260930000000_rbrnvntg.sql as its explicit transaction; it is additive and does not alter public/other store tables or policies. Assign LOGIN and a strong generated password to the new role through a secure channel. Use Supabase's transaction pooler and its dedicated rbrnvntg_app.PROJECT_REF username in DATABASE_URL; keep its TLS certificate validation enabled. Verify the new role cannot select or mutate other schemas (including any default public grants) before deployment.

The migration enables RLS with access only for rbrnvntg_app and creates the private bucket. A Supabase service-role key is project-wide and bypasses Storage RLS: the hardcoded bucket and UUID-only object paths limit this application, but do not narrow the credential's project-wide authority. Strong credential-level Storage isolation requires a separate project or a separately verified scoped storage design. Never expose the service key or DATABASE_URL to frontend env.

Supabase direct upload authorization returns only anon key, signed token and path. The admin browser rejects other buckets or noncanonical HTTPS Supabase origins. Server upload/inspection still validates actual bytes, MIME, size, dimensions, ownership and path; delivery signs private images. Current delivery signs original images for all requested sizes; native Supabase transformations are not assumed.

## Import concurrency and limits

Forwarded imports remain DRAFT until admin confirmation. PostgreSQL uses a transaction-scoped advisory lock keyed by rbrnvntg:forwarded-import, shared across independent Vercel instances. A separate coordination connection holds the lock while ordinary receipt writes and atomic photo batches remain durable, preserving retries when Telegram delivery fails. Pool max=2 is required; the transaction pooler must have enough underlying connections for the coordination transaction plus its data queries.

Lock wait timeout is 8 seconds; SQL statement timeout in the coordination transaction is 45 seconds. Idle coordination sessions terminate after 65 seconds, exceeding Vercel's configured 60-second invocation limit, so terminated invocations cannot hold the lock indefinitely. Existing transport timeouts still apply. Large/slow albums can require Telegram retries; process-local serialization remains for SQLite only. Advisory behavior, permissions, pool capacity and multi-instance album retries require verification against the actual PostgreSQL project before production readiness is claimed.

Local tests cover namespace SQL translation, rejection of privileged/wrong database roles, browser/server bucket agreement, local D1 safety, advisory lock transaction lifecycle, durable writes after transport failure, and existing import/idempotency contracts. They do not establish real Supabase/Vercel/Telegram connectivity. No remote migration, deployment or webhook change has been performed.