const url = 'ws://localhost:4000/ws?matchId=demo';

async function collect(since, duration) {
  return new Promise((resolve, reject) => {
    const sequences = [];
    const ws = new WebSocket(`${url}&since=${since}`);

    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.type === 'ball') {
        sequences.push(msg.ball.seq);
      }
    };

    ws.onerror = () => reject(new Error('WebSocket failed'));

    setTimeout(() => {
      ws.close();
      resolve(sequences);
    }, duration);
  });
}

async function main() {
  const response = await fetch(
    'http://localhost:4000/api/matches/demo/balls?since=0'
  );
  const data = await response.json();
  const latest = data.balls.at(-1).seq;

  const first = await collect(latest, 7000);
  if (!first.length) throw new Error('No live balls received');

  const last = first.at(-1);
  console.log('Last received sequence:', last);
  console.log('Disconnecting for 10 seconds...');

  await new Promise(r => setTimeout(r, 10000));

  const replay = await collect(last, 7000);

  console.log('Received after reconnect:', replay);
  console.log('No duplicates:', new Set(replay).size === replay.length);
  console.log('No gaps and correct order:',
    replay.length > 0 &&
    replay.every((seq, i) => seq === last + i + 1)
  );
}

main().catch(console.error);
