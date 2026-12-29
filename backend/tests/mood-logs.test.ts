import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { createAuthedUser, resetDatabase } from './helpers';

type Authed = Awaited<ReturnType<typeof createAuthedUser>>;

let user: Authed;
let other: Authed;

beforeEach(async () => {
  await resetDatabase();
  user = await createAuthedUser();
  other = await createAuthedUser();
});

afterAll(() => prisma.$disconnect());

const list = (query: Record<string, string | string[]> = {}, as = user) =>
  request(app).get('/api/mood-logs').query(query).set(as.auth);

const post = (body: object, as = user) =>
  request(app).post('/api/mood-logs').set(as.auth).send(body);

const patch = (id: string, body: object, as = user) =>
  request(app).patch(`/api/mood-logs/${id}`).set(as.auth).send(body);

const remove = (id: string, as = user) => request(app).delete(`/api/mood-logs/${id}`).set(as.auth);

const addLog = (loggedAt = '2026-03-10T12:00:00.000Z', as = user) =>
  prisma.moodLog.create({
    data: {
      userId: as.id,
      moodScore: 3,
      energyLevel: 2,
      stressLevel: 4,
      notes: 'Tired',
      loggedAt: new Date(loggedAt),
    },
  });

const setTimezone = (timezone: string) =>
  prisma.user.update({ where: { id: user.id }, data: { timezone } });

/** The `loggedAt` of each log returned for a date range. */
const timesIn = async (query: Record<string, string>) =>
  ((await list(query).expect(200)).body as { loggedAt: string }[]).map((log) => log.loggedAt);

describe('authentication', () => {
  it.each([
    ['get', '/api/mood-logs'],
    ['post', '/api/mood-logs'],
    ['patch', `/api/mood-logs/${randomUUID()}`],
    ['delete', `/api/mood-logs/${randomUUID()}`],
  ] as const)('%s %s requires a token', async (method, url) => {
    const res = await request(app)[method](url);
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Authentication required' });
  });
});

describe('GET /api/mood-logs', () => {
  it('returns an empty list for a user with no logs', async () => {
    const res = await list();
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("returns only the user's logs, newest first", async () => {
    const older = await addLog('2026-03-09T12:00:00.000Z');
    const newer = await addLog('2026-03-10T12:00:00.000Z');
    await addLog(undefined, other);

    const { body } = await list().expect(200);
    expect(body.map((log: { id: string }) => log.id)).toEqual([newer.id, older.id]);
    expect(body[0]).toEqual({
      id: newer.id,
      moodScore: 3,
      energyLevel: 2,
      stressLevel: 4,
      notes: 'Tired',
      loggedAt: '2026-03-10T12:00:00.000Z',
      createdAt: newer.createdAt.toISOString(),
    });
  });

  it('includes both the first and last day of the range', async () => {
    const start = '2026-03-09T00:00:00.000Z';
    const end = '2026-03-10T23:59:59.999Z';
    for (const time of ['2026-03-08T23:59:59.999Z', start, end, '2026-03-11T00:00:00.000Z']) {
      await addLog(time);
    }
    expect(await timesIn({ startDate: '2026-03-09', endDate: '2026-03-10' })).toEqual([end, start]);
    expect(await timesIn({ startDate: '2026-03-10' })).toEqual(['2026-03-11T00:00:00.000Z', end]);
    expect(await timesIn({ endDate: '2026-03-09' })).toEqual([start, '2026-03-08T23:59:59.999Z']);
  });

  it("uses days in the user's time zone, including when the clocks change", async () => {
    await setTimezone('America/New_York');
    // 8 March 2026 has 23 hours there: midnight is 05:00Z, and the next one is 04:00Z.
    const start = '2026-03-08T05:00:00.000Z';
    const end = '2026-03-09T03:59:59.999Z';
    for (const time of ['2026-03-08T04:59:59.999Z', start, end, '2026-03-09T04:00:00.000Z']) {
      await addLog(time);
    }
    expect(await timesIn({ startDate: '2026-03-08', endDate: '2026-03-08' })).toEqual([end, start]);
  });

  it.each([
    ['a malformed date', { startDate: '10/03/2026' }, 'startDate'],
    ['a date that does not exist', { endDate: '2026-02-30' }, 'endDate'],
    ['an unsupported year', { startDate: '0000-01-01' }, 'startDate'],
    ['a repeated parameter', { startDate: ['2026-03-01', '2026-03-02'] }, 'startDate'],
    ['a reversed range', { startDate: '2026-03-10', endDate: '2026-03-09' }, 'endDate'],
    ['an unknown parameter', { from: '2026-03-10' }, ''],
  ])('rejects %s', async (_name, query, field) => {
    const res = await list(query as Record<string, string | string[]>);
    expect(res.status).toBe(400);
    expect(res.body.details).toEqual([{ field, message: expect.any(String) }]);
  });
});

describe('POST /api/mood-logs', () => {
  it('creates a log with every field', async () => {
    const res = await post({
      moodScore: 4,
      energyLevel: 1,
      stressLevel: 5,
      notes: '  Slept well ',
      loggedAt: '2026-03-10T08:30:00+02:00',
    });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(String),
      moodScore: 4,
      energyLevel: 1,
      stressLevel: 5,
      notes: 'Slept well',
      loggedAt: '2026-03-10T06:30:00.000Z',
      createdAt: expect.any(String),
    });
    const row = await prisma.moodLog.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(row.userId).toBe(user.id);
  });

  it('needs only a mood score, and logs it as now', async () => {
    const before = Date.now();
    const res = await post({ moodScore: 1 });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ energyLevel: null, stressLevel: null, notes: null });
    const loggedAt = Date.parse(res.body.loggedAt);
    expect(loggedAt).toBeGreaterThanOrEqual(before);
    expect(loggedAt).toBeLessThanOrEqual(Date.now());
  });

  it('stores blank notes as null', async () => {
    const res = await post({ moodScore: 3, notes: '   ' });
    expect(res.status).toBe(201);
    expect(res.body.notes).toBeNull();
  });

  it.each([
    ['a missing mood score', { energyLevel: 3 }, 'moodScore'],
    ['a null mood score', { moodScore: null }, 'moodScore'],
    ['a mood score below 1', { moodScore: 0 }, 'moodScore'],
    ['a mood score above 5', { moodScore: 6 }, 'moodScore'],
    ['a fractional mood score', { moodScore: 2.5 }, 'moodScore'],
    ['a mood score sent as text', { moodScore: '3' }, 'moodScore'],
    ['an energy level out of range', { moodScore: 3, energyLevel: 6 }, 'energyLevel'],
    ['a stress level out of range', { moodScore: 3, stressLevel: 0 }, 'stressLevel'],
    ['long notes', { moodScore: 3, notes: 'x'.repeat(2001) }, 'notes'],
    ['notes with a null character', { moodScore: 3, notes: 'a\0b' }, 'notes'],
    ['a time without an offset', { moodScore: 3, loggedAt: '2026-03-10T08:30:00' }, 'loggedAt'],
    ['an unsupported year', { moodScore: 3, loggedAt: '0000-01-01T00:00:00Z' }, 'loggedAt'],
    ['an unknown field', { moodScore: 3, userId: randomUUID() }, ''],
  ])('rejects %s', async (_name, body, field) => {
    const res = await post(body);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: 'Validation failed',
      details: [{ field, message: expect.any(String) }],
    });
    expect(await prisma.moodLog.count()).toBe(0);
  });

  it('rejects a request with no body', async () => {
    await request(app).post('/api/mood-logs').set(user.auth).expect(400);
  });
});

describe('PATCH /api/mood-logs/:id', () => {
  it('updates the given fields, leaving omitted ones alone', async () => {
    const { id, createdAt } = await addLog();
    const res = await patch(id, { moodScore: 5, loggedAt: '2026-03-01T09:00:00Z' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id,
      moodScore: 5,
      energyLevel: 2,
      stressLevel: 4,
      notes: 'Tired',
      loggedAt: '2026-03-01T09:00:00.000Z',
      createdAt: createdAt.toISOString(),
    });
    expect((await list()).body).toEqual([res.body]);
  });

  it('clears optional fields set to null', async () => {
    const { id } = await addLog();
    const res = await patch(id, { energyLevel: null, stressLevel: null, notes: null });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      moodScore: 3,
      energyLevel: null,
      stressLevel: null,
      notes: null,
    });
  });

  it("returns 404 for another user's log or an unknown one", async () => {
    const { id } = await addLog(undefined, other);
    const res = await patch(id, { moodScore: 1 });
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Mood log not found' });
    await patch(randomUUID(), { moodScore: 1 }).expect(404);
    expect((await prisma.moodLog.findUniqueOrThrow({ where: { id } })).moodScore).toBe(3);
  });

  it('rejects empty and invalid updates and a malformed id', async () => {
    const { id } = await addLog();
    await patch(id, {}).expect(400);
    await patch(id, { moodScore: 6 }).expect(400);
    await patch(id, { moodScore: null }).expect(400);
    await patch(id, { createdAt: '2026-03-01T09:00:00Z' }).expect(400);
    await patch('not-a-uuid', { moodScore: 1 }).expect(400);
  });
});

describe('DELETE /api/mood-logs/:id', () => {
  it('deletes only the given log', async () => {
    const { id } = await addLog();
    const kept = await addLog();
    const res = await remove(id);
    expect(res.status).toBe(204);
    expect((await list()).body).toEqual([expect.objectContaining({ id: kept.id })]);
    await remove(id).expect(404);
  });

  it("returns 404 for another user's log and keeps it", async () => {
    const { id } = await addLog(undefined, other);
    await remove(id).expect(404);
    expect(await prisma.moodLog.count()).toBe(1);
  });

  it('rejects a malformed id', async () => {
    await remove('not-a-uuid').expect(400);
  });
});
