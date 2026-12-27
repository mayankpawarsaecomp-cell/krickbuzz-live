import type { Prisma } from '@prisma/client';

const squads = [
  { team: 'India', players: ['Arjun Mehta', 'Dev Sharma', 'Kabir Rao', 'Rohan Patel', 'Vikram Singh', 'Aditya Nair', 'Ishaan Das', 'Neel Kapoor', 'Rahul Verma', 'Aman Joshi', 'Sahil Reddy'] },
  { team: 'Australia', players: ['Jack Taylor', 'Liam Brooks', 'Noah Mitchell', 'Ethan Walker', 'Oliver Hayes', 'Leo Carter', 'Max Wilson', 'Finn Cooper', 'Sam Harris', 'Eli Parker', 'Owen Reed'] },
];

type Delivery = {
  overNumber: number;
  ballNumber: number;
  runs: number;
  wickets: number;
  extras: string | null;
};

export function buildPlayerScorecard(inningsNumber: number, legalBalls: number, deliveries: Delivery[], seq: number, complete = false) {
  const batting = squads[(inningsNumber - 1) % 2];
  const bowling = squads[inningsNumber % 2];
  const batters = batting.players.map(name => ({ name, runs: 0, balls: 0, fours: 0, sixes: 0, out: false }));
  const bowlers = bowling.players.slice(6).map(name => ({ name, legalBalls: 0, runs: 0, wickets: 0 }));
  let striker = 0;
  let nonStriker = 1;
  let next = 2;
  for (const ball of deliveries) {
    const batter = batters[striker];
    const bowler = bowlers[(ball.overNumber - 1) % bowlers.length];
    const illegal = ball.extras === 'wide' || ball.extras === 'noball';
    const batRuns = ball.extras === 'wide' || ball.extras === 'bye' ? 0 : ball.runs;
    if (ball.extras !== 'wide') batter.balls++;
    batter.runs += batRuns;
    if (batRuns === 4) batter.fours++;
    if (batRuns === 6) batter.sixes++;
    bowler.legalBalls += illegal ? 0 : 1;
    bowler.runs += (ball.extras === 'bye' ? 0 : ball.runs) + (illegal ? 1 : 0);
    // The simulator currently generates wickets only on legal, zero-run balls.
    if (ball.wickets) {
      batter.out = true;
      bowler.wickets += ball.wickets;
      striker = next++;
    }
    const runningRuns = ball.extras === 'wide' ? ball.runs : ball.runs;
    if (runningRuns % 2 === 1) [striker, nonStriker] = [nonStriker, striker];
    if (!illegal && ball.ballNumber === 6) [striker, nonStriker] = [nonStriker, striker];
  }
  const batterView = (index: number) => {
    const b = batters[index];
    return b ? { ...b, strikeRate: b.balls ? b.runs * 100 / b.balls : 0 } : null;
  };
  const bowler = bowlers[Math.floor(legalBalls / 6) % bowlers.length];
  return {
    seq, innings: inningsNumber, battingTeam: batting.team, bowlingTeam: bowling.team,
    trackedDeliveries: deliveries.length,
    striker: complete ? null : batterView(striker),
    nonStriker: complete ? null : batterView(nonStriker),
    bowler: complete ? null : {
      ...bowler,
      overs: `${Math.floor(bowler.legalBalls / 6)}.${bowler.legalBalls % 6}`,
      economy: bowler.legalBalls ? bowler.runs * 6 / bowler.legalBalls : 0,
    },
    batters: batters.map((_, index) => batterView(index)!).filter(b => b.balls > 0 || b.out || (!complete && (b.name === batters[striker]?.name || b.name === batters[nonStriker]?.name))),
  };
}

export async function loadPlayerScorecard(db: Prisma.TransactionClient, matchId: string) {
  if (matchId !== 'demo') return null;
  const innings = await db.innings.findFirst({
    where: { matchId },
    orderBy: { inningsNumber: 'desc' },
    include: { balls: { orderBy: { seq: 'asc' }, select: {
      seq: true, playerTracked: true, overNumber: true, ballNumber: true,
      runs: true, wickets: true, extras: true,
    } } },
  });
  if (!innings) return null;
  return buildPlayerScorecard(innings.inningsNumber, innings.legalBalls,
    innings.balls.filter(b => b.playerTracked), innings.balls.at(-1)?.seq ?? -1,
    innings.legalBalls >= 120 || innings.wickets >= 10);
}
