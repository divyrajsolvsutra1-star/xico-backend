# Xico Backend

Express API using MongoDB through Mongoose.

## Setup

1. Copy `.env.example` to `.env` and set `MONGODB_URI` and a random
   `AUTH_SESSION_SECRET` (at least 32 characters).
2. Install dependencies with `npm install`.
3. Start the development server with `npm run dev`.

To create or update the initial login user, temporarily set `AUTH_EMAIL` and
`AUTH_PASSWORD` in the backend environment and run `npm run provision-user`.
The command stores only a salted password hash in MongoDB. Remove those two
temporary variables afterward; login reads the account from MongoDB.

The API listens on `http://localhost:4000` by default. `CLIENT_ORIGIN` is a
comma-separated allowlist of frontend origins and defaults to
`http://localhost:3000`.

On Render, leave `PORT` to the platform. Do not set it to a frontend URL; an
invalid custom value is ignored with a warning and the server falls back to 4000.

The API uses an HTTP-only, signed session cookie for login. All business API
routes require an authenticated session; `/api/health` and `/api/auth/*` remain
available for health checks and sign-in.

## Health check

`GET /api/health` returns the API and MongoDB connection status. It responds
with HTTP 503 when MongoDB is disconnected.
