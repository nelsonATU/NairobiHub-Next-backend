# NairobiHub Backend

NestJS REST API for the NairobiHub Next.js frontend.

## Stack
- NestJS 11 / TypeScript
- PostgreSQL / Prisma ORM
- JWT sessions in HttpOnly cookies
- bcrypt password hashing
- Role-based authorization
- Helmet security headers and configurable CORS

## Local setup
1. Copy `.env.example` to `.env` and configure `DATABASE_URL` and `JWT_SECRET`.
2. Run `npm install`.
3. Start PostgreSQL: `docker compose up -d postgres`.
4. Generate the Prisma client: `npm run prisma:generate`.
5. Apply migrations: `npm run prisma:deploy` (or `npm run prisma:migrate` for local schema development).
6. Start the API: `npm run start:dev`.

The default local port is 3001 when `PORT=3001` is set in `.env`; Vercel supplies its own port.

## Authentication endpoints
All endpoints use the `/api/v1` prefix.

- `POST /api/v1/auth/register` — create a member account (name, email, password, optional phone).
- `POST /api/v1/auth/login` — sign in with email and password.
- `GET /api/v1/auth/me` — return the current authenticated account.
- `POST /api/v1/auth/logout` — clear the HttpOnly session cookie.
- `GET /api/v1/health` — health check.

Passwords are hashed with bcrypt. Successful registration and login issue a seven-day JWT in the HttpOnly `nh_session` cookie. The API also accepts a Bearer token for trusted server-to-server clients.

## Roles
- `USER`: default role for every public registration.
- `MODEL`: advertiser/model role, assigned after review.
- `AGENCY_ADMIN`: manages agency listings.
- `SUPER_ADMIN`: platform administration.

Users cannot choose their role during registration. Only a `SUPER_ADMIN` can list users (`GET /api/v1/users`) and change a role (`PATCH /api/v1/users/:id/role`, body: `{"role":"MODEL"}`). The guard loads the current role from PostgreSQL on each protected request, so role changes and account deactivation take effect immediately.

The first super administrator must be promoted directly in PostgreSQL after their account is registered and the email is confirmed. For example, run `UPDATE "User" SET "role" = 'SUPER_ADMIN' WHERE "email" = 'admin@example.com';` in the database console. Do not expose a public endpoint for first-admin bootstrap.

## Database
The initial PostgreSQL migration is in `prisma/migrations`. Run `npm run prisma:deploy` once a database is connected.

## Deployment
Vercel detects the NestJS entry point in `src/main.ts`. Configure:
- `DATABASE_URL` — pooled PostgreSQL connection string for application queries.
- `DATABASE_URL_UNPOOLED` — direct PostgreSQL connection string for Prisma migrations.
- `JWT_SECRET` — random secret with at least 32 characters.
- `CORS_ORIGINS` — comma-separated frontend origins.

The Vercel project should use the NestJS framework preset and automatic build settings.
