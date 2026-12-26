const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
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
  const email = `admin-test-${Date.now()}@example.com`;
  const password = require('node:crypto').randomBytes(18).toString('hex');

  try {
    const signup = await post('/auth/signup', {
      email, password, name: 'Temporary Admin'
    });

    if (!signup.ok) throw new Error('Signup failed');

    await prisma.user.update({
      where: { email },
      data: { role: 'ADMIN' }
    });

    const login = await post('/auth/login', { email, password });
    if (!login.ok) throw new Error('Login failed');

    const { token } = await login.json();
    let result;
    for (let attempt = 1; attempt <= 8; attempt++) {
      result = await post('/matches/demo/simulate', {}, token);
      console.log('Attempt:', attempt, '| Status:', result.status);
      if (result.status !== 409) break;
      await new Promise(resolve => setTimeout(resolve, 700));
    }

    console.log('Admin response:', result.status);
    console.log('Expected: 201');
    console.log('Test passed:', result.status === 201);
    console.log(await result.json());
  } finally {
    await prisma.user.deleteMany({ where: { email } });
    await prisma.$disconnect();
  }
}

main().catch(console.error);
