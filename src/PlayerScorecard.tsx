export type Batter = {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  out: boolean;
  strikeRate: number;
};

export type PlayerScorecard = {
  seq: number;
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  trackedDeliveries: number;
  striker: Batter | null;
  nonStriker: Batter | null;
  bowler: {
    name: string;
    legalBalls: number;
    runs: number;
    wickets: number;
    overs: string;
    economy: number;
  } | null;
  batters: Batter[];
};

export function PlayerScorecardView({ card }: { card: PlayerScorecard | null }) {
  return (
    <section className="rounded-2xl border border-white/10 bg-[#111a2a] p-5 sm:p-6">
      <h3 className="text-lg font-black">Player scorecard</h3>
      {!card ? (
        <p className="mt-3 text-sm text-slate-400">Waiting for player tracking data.</p>
      ) : (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl bg-emerald-400/10 p-4">
              <p className="text-xs text-emerald-300">Batting</p>
              <p className="mt-1 font-bold">{card.battingTeam}</p>
            </div>
            <div className="rounded-xl bg-white/[0.04] p-4">
              <p className="text-xs text-slate-400">Bowling</p>
              <p className="mt-1 font-bold">{card.bowlingTeam}</p>
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-400">
            Demo squad � Player figures cover tracked deliveries only.
          </p>
          {card.striker && card.nonStriker && (
            <div className="mt-5 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <caption className="mb-2 text-left font-bold">At the crease</caption>
                <thead className="text-xs text-slate-400">
                  <tr>{['Batter', 'R', 'B', '4s', '6s', 'SR'].map(label => <th key={label} className="px-2 py-2">{label}</th>)}</tr>
                </thead>
                <tbody>
                  {[card.striker, card.nonStriker].map((batter, index) => (
                    <tr key={batter.name} className="border-t border-white/10">
                      <th scope="row" className="px-2 py-3 font-semibold">{batter.name}{index === 0 && <span className="text-emerald-300"> *</span>}</th>
                      {[batter.runs, batter.balls, batter.fours, batter.sixes, batter.strikeRate.toFixed(1)].map((value, i) => <td key={i} className="px-2 py-3 tabular-nums">{value}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-xs text-slate-500">* Striker</p>
            </div>
          )}
          {card.bowler ? (
            <div className="mt-5 rounded-xl bg-white/[0.04] p-4">
              <p className="text-xs text-slate-400">Current bowler</p>
              <p className="mt-1 font-bold">{card.bowler.name}</p>
              <dl className="mt-3 grid grid-cols-4 gap-2 text-sm">
                {[
                  ['O', card.bowler.overs], ['R', card.bowler.runs],
                  ['W', card.bowler.wickets], ['Econ', card.bowler.legalBalls ? card.bowler.economy.toFixed(2) : '�'],
                ].map(([label, value]) => (
                  <div key={label}><dt className="text-xs text-slate-400">{label}</dt><dd className="font-bold tabular-nums">{value}</dd></div>
                ))}
              </dl>
            </div>
          ) : <p className="mt-4 text-sm text-slate-400">Innings complete.</p>}
          {card.batters.length > 0 && (
            <details className="mt-5">
              <summary className="cursor-pointer text-sm font-bold text-emerald-300">All tracked batters</summary>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs text-slate-400"><tr>{['Batter', 'R', 'B', '4s', '6s', 'SR'].map(label => <th key={label} className="px-2 py-2">{label}</th>)}</tr></thead>
                  <tbody>{card.batters.map(b => (
                    <tr key={b.name} className="border-t border-white/10">
                      <th scope="row" className="px-2 py-2">{b.name}{b.out && <span className="ml-1 text-xs text-slate-400">out</span>}</th>
                      {[b.runs, b.balls, b.fours, b.sixes, b.strikeRate.toFixed(1)].map((v, i) => <td key={i} className="px-2 py-2">{v}</td>)}
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </details>
          )}
        </>
      )}
    </section>
  );
}
