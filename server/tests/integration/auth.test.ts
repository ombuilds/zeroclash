import request from 'supertest';
import { app, auth, registerCustomer } from '../helpers/api';
import { clearTestDatabase, closeTestDatabase, connectTestDatabase } from '../helpers/db';

beforeAll(async () => {
  await connectTestDatabase();
});

afterEach(async () => {
  await clearTestDatabase();
});

afterAll(async () => {
  await closeTestDatabase();
});

describe('auth', () => {
  it('registers a customer, sets the session cookie, and returns a bearer token', async () => {
    const response = await request(app).post('/api/v1/auth/register').send({
      name: 'Riya Sharma',
      email: 'Riya@Example.com',
      password: 'Password123!',
      role: 'customer',
    });

    expect(response.status).toBe(201);
    expect(response.body.user).toMatchObject({
      name: 'Riya Sharma',
      email: 'riya@example.com',
      role: 'customer',
    });
    expect(response.body.user.passwordHash).toBeUndefined();
    expect(typeof response.body.token).toBe('string');

    const cookies = response.headers['set-cookie'] as unknown as string[];
    expect(cookies.join(';')).toContain('zc_session=');
    expect(cookies.join(';')).toContain('HttpOnly');

    const me = await request(app)
      .get('/api/v1/auth/me')
      .set(auth(response.body.token));
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('riya@example.com');
  });

  it('creates an empty provider profile for a new provider account', async () => {
    const response = await request(app).post('/api/v1/auth/register').send({
      name: 'Dr. Maya Chen',
      email: 'maya@example.com',
      password: 'Password123!',
      role: 'provider',
    });

    expect(response.status).toBe(201);
    expect(response.body.user.role).toBe('provider');

    const profile = await request(app)
      .get('/api/v1/providers/me/profile')
      .set(auth(response.body.token));

    expect(profile.status).toBe(200);
    expect(profile.body.profile).toMatchObject({
      name: 'Dr. Maya Chen',
      email: 'maya@example.com',
      specialty: '',
      timezone: 'UTC',
      slotDurationMinutes: 30,
      bufferMinutes: 0,
      minNoticeMinutes: 60,
      weeklyAvailability: [],
      gridLocked: false,
      profileComplete: false,
    });
  });

  it('rejects duplicate emails regardless of casing', async () => {
    await registerCustomer({ email: 'same@example.com' });

    const response = await request(app).post('/api/v1/auth/register').send({
      name: 'Someone Else',
      email: 'SAME@example.com',
      password: 'Password123!',
      role: 'customer',
    });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('EMAIL_IN_USE');
  });

  it('validates registration fields and rejects unknown fields', async () => {
    const response = await request(app).post('/api/v1/auth/register').send({
      name: 'A',
      email: 'not-an-email',
      password: 'short',
      role: 'admin',
      admin: true,
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details.length).toBeGreaterThanOrEqual(4);
  });

  it('signs in with valid credentials and rejects bad credentials uniformly', async () => {
    await registerCustomer({ email: 'login@example.com', password: 'Password123!' });

    const success = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'LOGIN@example.com', password: 'Password123!' });
    expect(success.status).toBe(200);
    expect(success.body.user.email).toBe('login@example.com');
    expect(typeof success.body.token).toBe('string');

    const wrongPassword = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'login@example.com', password: 'WrongPassword1!' });
    expect(wrongPassword.status).toBe(401);
    expect(wrongPassword.body.error.code).toBe('INVALID_CREDENTIALS');

    const unknownEmail = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'nobody@example.com', password: 'Password123!' });
    expect(unknownEmail.status).toBe(401);
    expect(unknownEmail.body.error.message).toBe(wrongPassword.body.error.message);
  });

  it('supports cookie sessions and clears the cookie on logout', async () => {
    const agent = request.agent(app);

    const register = await agent.post('/api/v1/auth/register').send({
      name: 'Cookie User',
      email: 'cookie@example.com',
      password: 'Password123!',
      role: 'customer',
    });
    expect(register.status).toBe(201);

    const me = await agent.get('/api/v1/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('cookie@example.com');

    const logout = await agent.post('/api/v1/auth/logout');
    expect(logout.status).toBe(204);

    const afterLogout = await agent.get('/api/v1/auth/me');
    expect(afterLogout.status).toBe(401);
  });

  it('rejects missing and tampered tokens', async () => {
    const missing = await request(app).get('/api/v1/auth/me');
    expect(missing.status).toBe(401);
    expect(missing.body.error.code).toBe('UNAUTHENTICATED');

    const tampered = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer not.a.real-token');
    expect(tampered.status).toBe(401);
    expect(tampered.body.error.code).toBe('INVALID_TOKEN');
  });

  it('reports health including database connectivity', async () => {
    const response = await request(app).get('/health');
    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ok');
    expect(response.body.database).toBe('connected');
  });

  it('returns JSON 404 for unknown API routes', async () => {
    const response = await request(app).get('/api/v1/does-not-exist');
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('ROUTE_NOT_FOUND');
  });
});
