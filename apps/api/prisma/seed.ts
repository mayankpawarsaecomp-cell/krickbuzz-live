// Seeds a demo match with a fixed id of "demo" so the frontend and tests
// always have something to show. Safe to run repeatedly: it upserts.
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// A short realistic first innings: 4 overs, wickets on balls 7 and 19,
// a wide on ball 13. seq counts every delivery from 0 within the innings.
const demoBalls = [
  { seq: 0, overNumber: 1, ballNumber: 1, runs: 1 },
  { seq: 1, overNumber: 1, ballNumber: 2, runs: 4 },
  { seq: 2, overNumber: 1, ballNumber: 3, runs: 0 },
  { seq: 3, overNumber: 1, ballNumber: 4, runs: 2 },
  { seq: 4, overNumber: 1, ballNumber: 5, runs: 1 },
  { seq: 5, overNumber: 1, ballNumber: 6, runs: 1 },
  { seq: 6, overNumber: 2, ballNumber: 1, runs: 0, wickets: 1 },
  { seq: 7, overNumber: 2, ballNumber: 2, runs: 0 },
  { seq: 8, overNumber: 2, ballNumber: 3, runs: 6 },
  { seq: 9, overNumber: 2, ballNumber: 4, runs: 1 },
  { seq: 10, overNumber: 2, ballNumber: 5, runs: 2 },
  { seq: 11, overNumber: 2, ballNumber: 6, runs: 1 },
  { seq: 12, overNumber: 3, ballNumber: 1, runs: 0, extras: 'wide' },
  { seq: 13, overNumber: 3, ballNumber: 1, runs: 4 },
  { seq: 14, overNumber: 3, ballNumber: 2, runs: 1 },
  { seq: 15, overNumber: 3, ballNumber: 3, runs: 0 },
  { seq: 16, overNumber: 3, ballNumber: 4, runs: 2 },
  { seq: 17, overNumber: 3, ballNumber: 5, runs: 1 },
  { seq: 18, overNumber: 3, ballNumber: 6, runs: 0, wickets: 1 },
  { seq: 19, overNumber: 4, ballNumber: 1, runs: 3 },
  { seq: 20, overNumber: 4, ballNumber: 2, runs: 1 },
  { seq: 21, overNumber: 4, ballNumber: 3, runs: 4 },
  { seq: 22, overNumber: 4, ballNumber: 4, runs: 0 },
  { seq: 23, overNumber: 4, ballNumber: 5, runs: 1 },
  { seq: 24, overNumber: 4, ballNumber: 6, runs: 2 },
];

export async function seed() {
  const totalRuns = demoBalls.reduce((sum, b) => sum + b.runs + (b.extras === 'wide' ? 1 : 0), 0);
  const totalWickets = demoBalls.reduce((sum, b) => sum + (b.wickets ?? 0), 0);
  const legalBalls = demoBalls.filter((b) => b.extras !== 'wide').length;

  // `upsert` means "create if missing, update if present" — so re-running
  // the seed never fails on a duplicate id.
  const match = await prisma.match.upsert({
    where: { id: 'demo' },
    update: { name: 'India vs Australia — T20 Demo', status: 'live', lastBallSeq: demoBalls.length - 1 },
    create: { id: 'demo', name: 'India vs Australia — T20 Demo', status: 'live', lastBallSeq: demoBalls.length - 1 },
  });

  const innings = await prisma.innings.upsert({
    where: { matchId_inningsNumber: { matchId: match.id, inningsNumber: 1 } },
    update: { runs: totalRuns, wickets: totalWickets, legalBalls },
    create: {
      match: { connect: { id: match.id } },
      inningsNumber: 1,
      runs: totalRuns,
      wickets: totalWickets,
      legalBalls,
    },
  });

  // Balls are replaced wholesale so the demo always matches the script above.
  await prisma.ball.deleteMany({ where: { inningsId: innings.id } });
  await prisma.ball.createMany({
    data: demoBalls.map((b) => ({ ...b, matchId: match.id, inningsId: innings.id })),
  });

  console.log(
    `Seeded match "${match.id}": innings 1, ${totalRuns}/${totalWickets} after ${legalBalls} legal balls, ${demoBalls.length} balls.`,
  );
}

// When run directly (`npm run db:seed`), execute and clean up.
if (process.argv[1] && process.argv[1].endsWith('seed.ts')) {
  seed()
    .catch((err) => {
      console.error(err);
      process.exit(1);
    })
    .finally(() => prisma.$disconnect());
}
