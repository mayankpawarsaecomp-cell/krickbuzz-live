async function main() {
  const base = 'http://localhost:4000/api';

  const signup = await fetch(base + '/auth/signup', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({
      name: 'Rate Limit Test Fan',
      email: `rate-test-${Date.now()}@example.com`,
      password: require('node:crypto').randomBytes(18).toString('hex')
    })
  });

  if (!signup.ok) throw new Error('Signup failed');

  const { token } = await signup.json();

  const results = await Promise.all(
    Array.from({length: 6}, (_, i) =>
      fetch(base + '/matches/demo/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          text: `Great cricket match! Message ${i + 1}`
        })
      }).then(res => res.status)
    )
  );

  console.log('Response codes:', results);
  console.log('Accepted:', results.filter(x => x === 201).length);
  console.log('Rate limited:', results.filter(x => x === 429).length);
  console.log('Test passed:',
    results.filter(x => x === 201).length === 5 &&
    results.filter(x => x === 429).length === 1
  );
}

main().catch(console.error);
