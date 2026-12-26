const base = 'http://localhost:4000/api';

async function main() {
  const endpoint = base + '/matches/demo/simulate';

  const anonymous = await fetch(endpoint, {
    method: 'POST'
  });

  console.log('Without login:', anonymous.status, 'Expected: 401');

  const signup = await fetch(base + '/auth/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Authorization Test Fan',
      email: `auth-test-${Date.now()}@example.com`,
      password: require('node:crypto').randomBytes(18).toString('hex')
    })
  });

  if (!signup.ok) throw new Error('Test signup failed');

  const { token } = await signup.json();

  const fan = await fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` }
  });

  console.log('Regular fan:', fan.status, 'Expected: 403');
}

main().catch(console.error);
