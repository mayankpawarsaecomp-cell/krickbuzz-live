# KrickBuzz Live - Architecture

## 1. Overview
KrickBuzz Live is a real-time cricket platform providing live scores, ball-by-ball commentary, fan predictions, chat and match updates.

## 2. Technology Stack
- Frontend: React, TypeScript, Vite
- Backend: Node.js, Express
- Database: PostgreSQL
- ORM: Prisma
- Real-time: WebSockets
- AI: Google Gemini with local fallback
- Testing: Vitest and Supertest

## 3. System Architecture
Frontend communicates with the Express REST API and WebSocket server. The backend uses Prisma to access PostgreSQL. Gemini AI provides commentary with local fallback.

## 4. Data Model
Core entities include User, Match, Innings, Ball, Prediction and Chat. See apps/api/prisma/schema.prisma.

## 5. Communication Flow
1. Frontend requests data through REST APIs.
2. Express handles authentication and validation.
3. Prisma communicates with PostgreSQL.
4. WebSockets broadcast live match updates.
5. Frontend updates the scoreboard.
6. AI generates commentary where configured.

## 6. Design Trade-offs
- PostgreSQL provides persistent relational storage.
- Prisma provides type-safe database access.
- WebSockets provide low-latency updates.
- REST APIs simplify standard operations.
- Local fallbacks improve resilience when AI services are unavailable.
- Database transactions protect scoring and prediction consistency.

## 7. Testing
Automated tests cover cricket logic, predictions, concurrency, chat, moderation, security, health and commentary.

## 8. Environment Configuration
See apps/api/.env.example. Never commit passwords, tokens or API keys.
