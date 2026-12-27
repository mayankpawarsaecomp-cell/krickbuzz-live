# KrickBuzz Live - Architecture

## Overview

The React and TypeScript frontend consumes an Express REST API and WebSocket
updates. Prisma persists matches, innings, deliveries, predictions, chat,
users, engine leases and push subscriptions in PostgreSQL.

## Live scoring

The demo simulator runs on the API server. A database lease elects a scoring
leader. Each delivery and the updated innings totals are committed in one
transaction before broadcasting. Deliveries have a match-wide sequence
number used for WebSocket replay. The client deduplicates deliveries by
sequence number and caches recent data for offline viewing.

## Player scorecard

The demo uses fixed fictional squads for India and Australia. India bats in
odd-numbered innings and Australia in even-numbered innings. The simulator
continues to start a new innings after 120 legal balls or ten wickets.

New deliveries are marked as player-tracked. The server reconstructs the
current pair and bowling figures from those deliveries in sequence order.
Odd running runs change ends, the end of an over changes ends again, and a
wicket replaces the striker. The simulator currently only generates wickets
on legal dot balls. Bowlers rotate in a fixed five-player order by over.
Player figures begin at the first tracked delivery, including when tracking
starts partway through an existing innings. Earlier deliveries remain
unassigned. This is a demo lineup, not a real player roster.

The scorecard is returned by GET /api/matches/:id/scorecard, sent on
WebSocket connection after replay, and attached to new ball messages.
The frontend accepts snapshots in sequence order and caches the latest
snapshot for offline use. Existing ball fields and replay messages remain
available.

## Other services

REST routes provide authentication, predictions, leaderboard, moderated chat,
Ask the Match and push subscriptions. Gemini generates asynchronous
commentary and supports moderation and grounded Q&A with local fallbacks.
The service worker supports offline use and push notifications. Browser
speech APIs provide voice input and answer playback.

## Testing and configuration

Vitest covers scoring and API behavior. Player scorecard tests exercise
rotation, extras, wickets, innings and reconstruction. Run npm test,
npm run typecheck, npm run build and npm run build:api from the repository
root. Some integration tests require a development database.

See apps/api/.env.example for configuration names. Keep credentials out of
source control.
