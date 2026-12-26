# Krikbuzz Live

A mobile-first, real-time cricket fan application built for
the full-stack developer competition.

## Features

- Live cricket scoreboard with runs, wickets, overs and run rate.
- Automatic demo match simulator running on a three-second interval.
- Ball-by-ball feed with persistent delivery sequence numbers.
- WebSocket updates with reconnection and missed-ball replay.
- Next-over predictions and points-based leaderboard.
- Fan authentication and role-based access control.
- Fan chat with AI moderation and rate limiting.
- Asynchronous AI-generated ball commentary.
- Ask the Match: AI answers grounded in recorded match data.
- Responsive dark interface with accessibility improvements.

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React, TypeScript, Vite, Tailwind CSS |
| Backend | Node.js, Express, TypeScript |
| Real-time communication | WebSocket (ws) |
| Database | Supabase PostgreSQL |
| ORM | Prisma |
| Authentication | JWT, bcrypt |
| AI | Google Gemini 3.5 Flash Lite |

## Architecture

Frontend communicates with Express through REST APIs and
WebSockets. Prisma connects the backend to PostgreSQL.

The simulator stores each delivery in a database transaction
before broadcasting it to connected viewers.

AI commentary runs separately from ball generation so that
AI response times do not block the live scoreboard.

## Local Setup

Install dependencies:

    npm ci

Configure the backend environment variables:

- DATABASE_URL: PostgreSQL connection string.
- JWT_SECRET: strong random authentication secret.
- GEMINI_API_KEY: Google Gemini API key.
- PORT: backend port, defaults to 4000.

Set VITE_API_URL in the frontend environment when the backend
is hosted at a different address.

Generate the Prisma client and prepare a fresh database:

    npm run db:generate --workspace @krikbuzz/api
    npm run db:deploy --workspace @krikbuzz/api
    npm run db:seed --workspace @krikbuzz/api

Start the backend:

    npm run dev:api

In a separate terminal, start the frontend:

    npm run dev -- --host 0.0.0.0

## API Reference

| Method | Endpoint | Purpose |
|---|---|---|
| GET | /api/health | Health check |
| POST | /api/auth/signup | Create fan account |
| POST | /api/auth/login | Authenticate user |
| GET | /api/matches | List matches |
| GET | /api/matches/:id/balls?since=seq | Delivery history |
| POST | /api/matches/:id/predictions | Submit prediction |
| GET | /api/matches/:id/leaderboard | Prediction rankings |
| GET | /api/matches/:id/chat | Chat history |
| POST | /api/matches/:id/chat | Send moderated message |
| POST | /api/matches/:id/ask | Ask a match question |
| POST | /api/matches/:id/simulate | Admin-only simulation |

Protected endpoints use Bearer JWT authentication.

WebSocket endpoint:

    /ws?matchId=demo&since=0

Ball messages contain an increasing integer sequence number.
Clients reconnect using their latest received sequence.

## Prediction Rules

Fans predict the next over using one of three buckets:
0-5, 6-10 or 11+ runs.

Predictions are locked when the relevant over begins.

- Exact bucket: 10 points.
- Adjacent bucket: 3 points.
- Other bucket: 0 points.

Duplicate predictions are rejected.

## AI Integration

### Commentary

Gemini generates short commentary using recorded delivery
facts. Commentary is stored in PostgreSQL and broadcast
as a separate WebSocket update.

### Chat Moderation

Gemini classifies submitted messages before storage.
Abusive messages are rejected with HTTP 422.
Users are limited to five submissions per ten seconds.

### Ask the Match

Gemini receives recorded match context and is instructed
to refuse questions unsupported by that data.

## Integration Tests

Run these against a running development backend:

    node tests/websocket-replay.cjs
    node tests/websocket-latency.cjs
    node tests/predictions.cjs
    node tests/chat-rate-limit.cjs
    node tests/admin-auth.cjs
    node tests/admin-success.cjs

The admin success test also requires DATABASE_URL.

These tests create test data and should be run against
a development database, not a production database.

## Observed Test Results

- WebSocket reconnection: ordered replay without gaps or duplicates
  in the observed test.
- Broadcast latency: 451, 455, 447, 747 and 451 milliseconds
  across five local samples.
- Prediction validation: valid submission accepted,
  duplicate and late submissions rejected.
- Prediction scoring: adjacent bucket awarded three points.
- Chat rate limiting: five accepted requests, sixth rejected.
- AI moderation: friendly message accepted, threatening message rejected.
- AI grounding: unsupported personal question refused.
- Admin access: anonymous 401, fan 403, authorized admin 201.
- Frontend and backend production builds passed.

## AI-Assisted Development

ChatGPT assisted with implementation, debugging, test scripts,
accessibility improvements and documentation.

Gemini is used inside the application for commentary,
moderation and grounded match Q&A.

Development decisions were checked through compilation,
API testing, database queries and browser previews.

## Known Limitations

- Free Gemini quotas limit continuous commentary coverage.
- Commentary is asynchronous and may arrive after a delay.
- The simulator and rate limiter currently use a single
  backend instance.
- Local latency measurements do not guarantee production latency.
- Complete mobile and screen-reader testing remains pending.
- Dependency audit reports four high-severity findings in the
  Prisma configuration dependency chain. A breaking major
  upgrade has been deferred pending compatibility testing.
- Production hosting and continuous uptime remain to be verified.

## Deployment

Production deployment is pending.
