const base = 'http://localhost:4000/api';

async function post(path, body, token) {
  return fetch(base + path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: JSON.stringify(body)
  });
}

async function main() {
  const signup = await post('/auth/signup', {
    name: 'Prediction Test Fan',
    email: `test-${Date.now()}@example.com`,
    password: require('node:crypto').randomBytes(18).toString('hex')
  });

  if (!signup.ok) throw new Error('Test signup failed');

  const { token } = await signup.json();

  const response = await fetch(base + '/matches');
  const { matches } = await response.json();
  const match = matches.find(m => m.id === 'demo');

  const res = await fetch(
    base + '/matches/demo/balls?since=' + (match.lastBallSeq - 1)
  );

  const { balls } = await res.json();
  const ball = balls.at(-1);

  const prediction = {
    innings: ball.innings,
    over: ball.overNumber + 1,
    bucket: '6-10'
  };

  console.log('Testing:', prediction);

  const first = await post(
    '/matches/demo/predictions', prediction, token
  );

  console.log('Valid prediction:', first.status, 'Expected: 201');

  const duplicate = await post(
    '/matches/demo/predictions', prediction, token
  );

  console.log('Duplicate prediction:', duplicate.status, 'Expected: 409');

  const late = await post(
    '/matches/demo/predictions',
    { ...prediction, over: ball.overNumber },
    token
  );

  console.log('Late prediction:', late.status, 'Expected: 409');
}

main().catch(console.error);
