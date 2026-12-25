
import { useEffect, useState } from 'react';

type LiveBall = {
  seq: number;
  innings: number;
  overNumber: number;
  ballNumber: number;
  runs: number;
  wickets: number;
  extras?: string | null;
  createdAt: string;
};

type LiveScore = {
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
};

const initialDeliveries: LiveBall[] = [];

const initialScore: LiveScore = {
  runs: 0,
  wickets: 0,
  legalBalls: 0,
  overs: '0.0',
};

const tabs = ['Overview', 'Predictions', 'Leaderboard', 'Fan Chat'];

function App() {
  const [activeTab, setActiveTab] = useState('Overview');
  const [selectedBucket, setSelectedBucket] = useState('');
  const [predictionSubmitted, setPredictionSubmitted] = useState(false);

  const [deliveries, setDeliveries] = useState<LiveBall[]>(initialDeliveries);
  const [score, setScore] = useState<LiveScore>(initialScore);
  const [connectionStatus, setConnectionStatus] = useState('Connecting');

  useEffect(() => {
    const API_BASE = 'https://urban-enigma-5vq9qv7rpjrxcvg49-4000.app.github.dev';
    const WS_BASE = 'wss://urban-enigma-5vq9qv7rpjrxcvg49-4000.app.github.dev/ws?matchId=demo';
    const allBalls = new Map<number, LiveBall>();

    let socket: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;

    const mergeBalls = (incoming: LiveBall[]) => {
      incoming.forEach((ball) => allBalls.set(ball.seq, ball));
      const sorted = Array.from(allBalls.values()).sort((a, b) => a.seq - b.seq);

      setDeliveries(sorted.slice(-12).reverse());

      const currentInnings = Math.max(1, ...sorted.map((ball) => ball.innings));
      const inningsBalls = sorted.filter((ball) => ball.innings === currentInnings);
      const runs = inningsBalls.reduce(
        (total, ball) => total + ball.runs + (ball.extras === 'wide' ? 1 : 0),
        0
      );
      const wickets = inningsBalls.reduce(
        (total, ball) => total + (ball.wickets ?? 0),
        0
      );
      const legalBalls = inningsBalls.filter((ball) => ball.extras !== 'wide').length;

      setScore({
        runs,
        wickets,
        legalBalls,
        overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`,
      });
    };

    const connect = () => {
      if (disposed) return;

      const lastSeq = allBalls.size
        ? Math.max(...allBalls.keys())
        : -1;

      socket = new WebSocket(`${WS_BASE}&since=${lastSeq}`);

      socket.onopen = () => setConnectionStatus('Connected');

      socket.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data);
          if (message.type === 'ball') {
            mergeBalls([message.ball as LiveBall]);
          }
        } catch (error) {
          console.error('Could not process live match update:', error);
        }
      };

      socket.onerror = () => setConnectionStatus('Connection error');

      socket.onclose = () => {
        if (disposed) return;
        setConnectionStatus('Disconnected');
        reconnectTimer = setTimeout(connect, 1500);
      };
    };

    fetch(`${API_BASE}/api/matches/demo/balls`)
      .then((response) => {
        if (!response.ok) throw new Error('Could not load match history');
        return response.json();
      })
      .then((data: { balls: LiveBall[] }) => {
        if (disposed) return;
        mergeBalls(data.balls);
        connect();
      })
      .catch((error) => {
        console.error('Could not load match history:', error);
        connect();
      });

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, []);

  return (
    <div className="min-h-screen bg-[#080d18] text-white">
      <header className="border-b border-white/10 bg-[#0d1423]">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-400 text-xl font-black text-[#07120e]">
              K
            </div>
            <div>
              <h1 className="text-xl font-black tracking-tight">
                KRIK<span className="text-emerald-400">BUZZ</span>
              </h1>
              <p className="text-[10px] font-semibold uppercase tracking-[0.25em] text-slate-400">
                Live cricket. Every moment.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-2 text-xs font-bold text-emerald-300">
            <span
              className={`h-2 w-2 animate-pulse rounded-full ${
                connectionStatus === 'Connected'
                  ? 'bg-emerald-400'
                  : 'bg-yellow-400'
              }`}
            />
            {connectionStatus.toUpperCase()}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-400">
              Match centre
            </p>
            <h2 className="mt-1 text-2xl font-black sm:text-3xl">
              The action, live.
            </h2>
          </div>
          <span className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-slate-300">
            International · Demo match
          </span>
        </div>

        <section className="overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#17283a] to-[#101827] shadow-2xl">
          <div className="flex items-center justify-between border-b border-white/10 px-5 py-4 sm:px-8">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-slate-400">
                India vs Australia
              </p>
              <p className="mt-1 text-sm text-slate-300">
                Demo innings · Live scoreboard
              </p>
            </div>
            <span className="rounded-full bg-red-500/15 px-3 py-1.5 text-xs font-bold text-red-300">
              ● LIVE DEMO
            </span>
          </div>

          <div className="grid gap-8 px-5 py-7 sm:grid-cols-[1fr_auto] sm:items-center sm:px-8 sm:py-9">
            <div>
              <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
                <span className="text-6xl font-black tracking-tight sm:text-7xl">
                  {score.runs}
                  <span className="text-3xl text-slate-400">
                    /{score.wickets}
                  </span>
                </span>
                <span className="pb-2 text-sm text-slate-400">
                  {score.overs} overs
                </span>
              </div>

              <p className="mt-3 text-sm text-slate-300">
                Live demo score · Updates with every delivery
              </p>

              <div className="mt-5 flex flex-wrap gap-5 text-sm">
                <div>
                  <span className="text-slate-400">Run rate</span>
                  <p className="mt-1 font-bold">
                    {score.legalBalls > 0
                      ? (score.runs / (score.legalBalls / 6)).toFixed(2)
                      : '0.00'}
                  </p>
                </div>
                <div>
                  <span className="text-slate-400">Total balls</span>
                  <p className="mt-1 font-bold">{score.legalBalls}</p>
                </div>
                <div>
                  <span className="text-slate-400">Wickets</span>
                  <p className="mt-1 font-bold">{score.wickets}</p>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-black/20 p-5 sm:min-w-56">
              <p className="text-xs font-bold uppercase tracking-widest text-slate-400">
                Match status
              </p>
              <div className="mt-4 text-sm">
                <p className="font-semibold text-emerald-300">
                  {connectionStatus}
                </p>
                <p className="mt-2 text-slate-400">
                  Match ID: demo
                </p>
                <p className="mt-2 text-slate-400">
                  Live delivery simulator
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-white/10 bg-black/15 px-5 py-4 sm:px-8">
            <span className="mr-2 text-xs font-semibold text-slate-400">
              RECENT BALLS
            </span>

            {deliveries.slice(0, 6).reverse().map((ball) => (
              <span
                key={ball.seq}
                className={`flex h-9 w-9 items-center justify-center rounded-full text-sm font-black ${
                  ball.runs === 4 || ball.runs === 6
                    ? 'bg-emerald-400 text-slate-950'
                    : ball.wickets > 0
                      ? 'bg-red-500 text-white'
                      : 'bg-white/10 text-white'
                }`}
              >
                {ball.wickets > 0 ? 'W' : ball.runs}
              </span>
            ))}

            <span className="ml-auto text-sm font-bold text-emerald-300">
              {deliveries.length > 0
                ? `${deliveries.slice(0, 6).reduce((total, ball) => total + ball.runs, 0)} recent runs`
                : 'Waiting for first ball'}
            </span>
          </div>
        </section>

        <nav className="my-6 flex gap-2 overflow-x-auto border-b border-white/10 pb-3">
          {tabs.map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-bold transition ${
                activeTab === tab
                  ? 'bg-emerald-400 text-slate-950'
                  : 'bg-white/5 text-slate-400 hover:bg-white/10 hover:text-white'
              }`}
            >
              {tab}
            </button>
          ))}
        </nav>

        {activeTab === 'Overview' && (
          <div className="grid gap-6 lg:grid-cols-[1.3fr_0.7fr]">
            <section className="rounded-2xl border border-white/10 bg-[#111a2a] p-5 sm:p-6">
              <div className="mb-5 flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-black">Ball-by-ball</h3>
                  <p className="mt-1 text-xs text-slate-400">
                    Recent live deliveries
                  </p>
                </div>
                <span className="text-xs font-bold text-emerald-400">
                  LIVE INNINGS
                </span>
              </div>

              <div className="space-y-3">
                {deliveries.length === 0 ? (
                  <p className="rounded-xl bg-white/[0.04] p-4 text-sm text-slate-400">
                    Waiting for live deliveries from the server...
                  </p>
                ) : (
                  deliveries.map((ball) => (
                    <div
                      key={ball.seq}
                      className="flex items-center gap-3 rounded-xl bg-white/[0.04] p-3"
                    >
                      <span className="w-10 text-xs font-bold text-slate-400">
                        {ball.overNumber}.{ball.ballNumber}
                      </span>

                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-black ${
                          ball.wickets > 0
                            ? 'bg-red-500 text-white'
                            : ball.runs === 4 || ball.runs === 6
                              ? 'bg-emerald-400 text-slate-950'
                              : 'bg-white/10 text-white'
                        }`}
                      >
                        {ball.wickets > 0 ? 'W' : ball.runs}
                      </span>

                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold">
                          {ball.wickets > 0
                            ? 'WICKET!'
                            : ball.runs === 4
                              ? 'FOUR!'
                              : ball.runs === 6
                                ? 'SIX!'
                                : ball.runs === 0
                                  ? 'DOT BALL'
                                  : `${ball.runs} run${ball.runs === 1 ? '' : 's'}`}
                        </p>
                        <p className="truncate text-xs text-slate-400">
                          Delivery sequence #{ball.seq}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>

            <section className="rounded-2xl border border-white/10 bg-[#111a2a] p-5 sm:p-6">
              <h3 className="text-lg font-black">Match pulse</h3>
              <p className="mt-1 text-xs text-slate-400">
                A quick look at the live demo
              </p>

              <div className="mt-5 space-y-4">
                <div className="rounded-xl bg-white/[0.04] p-4">
                  <p className="text-xs text-slate-400">Total deliveries</p>
                  <p className="mt-1 text-2xl font-black">
                    {score.legalBalls}
                  </p>
                </div>

                <div className="rounded-xl bg-white/[0.04] p-4">
                  <p className="text-xs text-slate-400">Boundaries in recent feed</p>
                  <p className="mt-1 text-2xl font-black">
                    {deliveries.filter(
                      (ball) => ball.runs === 4 || ball.runs === 6,
                    ).length}
                    <span className="text-sm font-medium text-slate-400">
                      {' '}fours & sixes
                    </span>
                  </p>
                </div>

                <div className="rounded-xl bg-emerald-400/10 p-4">
                  <p className="text-xs font-bold text-emerald-300">
                    Live match insight
                  </p>
                  <p className="mt-2 text-sm leading-6 text-slate-200">
                    The score and delivery feed are being received directly
                    from the backend WebSocket simulator.
                  </p>
                  <p className="mt-2 text-[10px] text-slate-500">
                    Live simulator data, not an AI-generated response.
                  </p>
                </div>
              </div>
            </section>
          </div>
        )}

        {activeTab === 'Predictions' && (
          <section className="rounded-2xl border border-white/10 bg-[#111a2a] p-5 sm:p-7">
            <h3 className="text-xl font-black">Predict the next over</h3>
            <p className="mt-2 text-sm text-slate-400">
              How many runs will the team score in the next over?
            </p>

            <div className="mt-6 grid grid-cols-3 gap-3">
              {['0-5', '6-10', '11+'].map((bucket) => (
                <button
                  key={bucket}
                  onClick={() => {
                    setSelectedBucket(bucket);
                    setPredictionSubmitted(false);
                  }}
                  className={`rounded-xl border p-4 text-center font-black transition ${
                    selectedBucket === bucket
                      ? 'border-emerald-400 bg-emerald-400/15 text-emerald-300'
                      : 'border-white/10 bg-white/5 text-white hover:border-white/30'
                  }`}
                >
                  {bucket}
                </button>
              ))}
            </div>

            <button
              disabled={!selectedBucket}
              onClick={() => setPredictionSubmitted(true)}
              className="mt-5 w-full rounded-xl bg-emerald-400 px-5 py-3 font-black text-slate-950 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto"
            >
              Submit prediction
            </button>

            {predictionSubmitted && (
              <p className="mt-4 text-sm font-semibold text-emerald-300">
                Demo selection saved on this screen: {selectedBucket} runs.
                Backend submission is not connected yet.
              </p>
            )}
          </section>
        )}

        {activeTab === 'Leaderboard' && (
          <section className="rounded-2xl border border-white/10 bg-[#111a2a] p-5 sm:p-7">
            <h3 className="text-xl font-black">Fan leaderboard</h3>
            <p className="mt-1 text-sm text-slate-400">Demo rankings</p>

            {['CricketKing', 'BoundaryHunter', 'SixMachine'].map(
              (name, index) => (
                <div
                  key={name}
                  className="mt-4 flex items-center justify-between rounded-xl bg-white/[0.04] p-4"
                >
                  <span className="font-bold">
                    <span className="mr-3 text-emerald-400">
                      #{index + 1}
                    </span>
                    {name}
                  </span>
                  <strong>{120 - index * 25} pts</strong>
                </div>
              ),
            )}
          </section>
        )}

        {activeTab === 'Fan Chat' && (
          <section className="rounded-2xl border border-white/10 bg-[#111a2a] p-5 sm:p-7">
            <h3 className="text-xl font-black">Fan chat</h3>
            <p className="mt-1 text-sm text-slate-400">
              Match conversation preview
            </p>

            <div className="mt-5 space-y-3">
              <p className="rounded-xl bg-white/[0.05] p-4 text-sm">
                <strong className="text-emerald-300">CricketFan:</strong>{' '}
                What a shot! That six was huge!
              </p>
              <p className="rounded-xl bg-white/[0.05] p-4 text-sm">
                <strong className="text-sky-300">CoverDrive:</strong>{' '}
                India are building a great finish.
              </p>
              <p className="text-xs text-slate-500">
                Chat is a preview. Sending and moderation will be connected
                to the backend later.
              </p>
            </div>
          </section>
        )}

        <footer className="py-8 text-center text-xs text-slate-500">
          KRIKBUZZ LIVE · Built for cricket fans · Live simulator data
        </footer>
      </main>
    </div>
  );
}

export default App;
