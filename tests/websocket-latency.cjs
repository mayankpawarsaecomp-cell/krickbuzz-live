async function main() {
  const res = await fetch('http://localhost:4000/api/matches');
  const { matches } = await res.json();
  const latest = matches.find(m => m.id === 'demo').lastBallSeq;

  const ws = new WebSocket(
    `ws://localhost:4000/ws?matchId=demo&since=${latest}`
  );

  let count = 0;
  const timeout = setTimeout(() => {
    console.error('Test timed out');
    ws.close();
    process.exitCode = 1;
  }, 25000);

  ws.onmessage = event => {
    const msg = JSON.parse(event.data);
    if (msg.type !== 'ball') return;

    const latency = Date.now() - Date.parse(msg.ball.createdAt);
    const valid = Number.isInteger(msg.seq) &&
      msg.seq === msg.ball.seq;

    console.log(
      'Seq:', msg.seq,
      '| Valid:', valid,
      '| Latency:', latency, 'ms',
      '| Under 1s:', latency >= 0 && latency < 1000
    );

    if (++count === 5) {
      clearTimeout(timeout);
      ws.close();
    }
  };
}

main().catch(console.error);
