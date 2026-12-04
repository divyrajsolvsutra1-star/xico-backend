# Xico Backend

Express API using MongoDB through Mongoose.

## Setup

1. Copy `.env.example` to `.env` and set `MONGODB_URI`.
2. Install dependencies with `npm install`.
3. Start the development server with `npm run dev`.

The API listens on `http://localhost:4000` by default. `CLIENT_ORIGIN` is a
comma-separated allowlist of frontend origins and defaults to
`http://localhost:3000`.

## Health check

`GET /api/health` returns the API and MongoDB connection status. It responds
with HTTP 503 when MongoDB is disconnected.
