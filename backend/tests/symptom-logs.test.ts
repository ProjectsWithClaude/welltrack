import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { createAuthedUser, resetDatabase } from './helpers';

type Authed = Awaited<ReturnType<typeof createAuthedUser>>;

let user: Authed;
let other: Authed;
let systemId: string;
let customId: string;
let otherCustomId: string;

const addSymptom = async (name: string, userId: string | null) =>
  (await prisma.symptom.create({ data: { name, category: 'pain', userId } })).id;

beforeEach(async () => {
  await resetDatabase();
  user = await createAuthedUser();
  other = await createAuthedUser();
  systemId = await addSymptom('Headache', null);
  customId = await addSymptom('Tinnitus', user.id);
  otherCustomId = await addSymptom('Private', other.id);
});

afterAll(() => prisma.$disconnect());

const list = (query: Record<string, string | string[]> = {}, as = user) =>
  request(app).get('/api/symptom-logs').query(query).set(as.auth);

const post = (body: object, as = user) =>
  request(app).post('/api/symptom-logs').set(as.auth).send(body);

const patch = (id: string, body: object, as = user) =>
  request(app).patch(`/api/symptom-logs/${id}`).set(as.auth).send(body);

const remove = (id: string, as = user) =>
  request(app).delete(`/api/symptom-logs/${id}`).set(as.auth);

const addLog = (loggedAt = '2026-03-10T12:00:00.000Z', as = user) =>
  prisma.symptomLog.create({
    data: {
      userId: as.id,
      symptomId: systemId,
      severity: 6,
      notes: 'After lunch',
      loggedAt: new Date(loggedAt),
    },
  });

/** The `loggedAt` of each log returned for a query. */
const timesIn = async (query: Record<string, string>) =>
  ((await list(query).expect(200)).body.items as { loggedAt: string }[]).map((log) => log.loggedAt);

describe('authentication', () => {
  it.each([
    ['get', '/api/symptom-logs'],
    ['post', '/api/symptom-logs'],
    ['patch', `/api/symptom-logs/${randomUUID()}`],
    ['delete', `/api/symptom-logs/${randomUUID()}`],
  ] as const)('%s %s requires a token', async (method, url) => {
    const res = await request(app)[method](url);
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Authentication required' });
  });
});

describe('GET /api/symptom-logs', () => {
  it('returns an empty page for a user with no logs', async () => {
    const res = await list();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [], total: 0, limit: 50, offset: 0 });
  });

  it("returns only the user's logs, newest first", async () => {
    const older = await addLog('2026-03-09T12:00:00.000Z');
    const newer = await addLog('2026-03-10T12:00:00.000Z');
    await addLog(undefined, other);

    const { body } = await list().expect(200);
    expect(body.total).toBe(2);
    expect(body.items.map((log: { id: string }) => log.id)).toEqual([newer.id, older.id]);
    expect(body.items[0]).toEqual({
      id: newer.id,
      symptomId: systemId,
      symptomName: 'Headache',
      severity: 6,
      notes: 'After lunch',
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

  it("uses days in the user's time zone", async () => {
    await prisma.user.update({
      where: { id: user.id },
      data: { timezone: 'America/New_York' },
    });
    // 10 March 2026 there runs from 04:00Z to 04:00Z.
    const start = '2026-03-10T04:00:00.000Z';
    const end = '2026-03-11T03:59:59.999Z';
    for (const time of ['2026-03-10T03:59:59.999Z', start, end, '2026-03-11T04:00:00.000Z']) {
      await addLog(time);
    }
    expect(await timesIn({ startDate: '2026-03-10', endDate: '2026-03-10' })).toEqual([end, start]);
  });

  it('returns the requested page and the total within the date range', async () => {
    for (const day of ['07', '08', '09', '10']) {
      await addLog(`2026-03-${day}T12:00:00.000Z`);
    }
    const query = { startDate: '2026-03-08', limit: '2' };

    const first = await list(query).expect(200);
    expect(first.body).toMatchObject({ total: 3, limit: 2, offset: 0 });
    expect(await timesIn(query)).toEqual(['2026-03-10T12:00:00.000Z', '2026-03-09T12:00:00.000Z']);
    expect(await timesIn({ ...query, offset: '2' })).toEqual(['2026-03-08T12:00:00.000Z']);

    const past = await list({ ...query, offset: '10' }).expect(200);
    expect(past.body).toEqual({ items: [], total: 3, limit: 2, offset: 10 });
  });

  it('pages through logs with equal times without repeating or skipping any', async () => {
    const at = new Date('2026-03-10T12:00:00.000Z');
    await prisma.symptomLog.createMany({
      data: Array.from({ length: 5 }, () => ({
        userId: user.id,
        symptomId: systemId,
        severity: 5,
        loggedAt: at,
        createdAt: at,
      })),
    });
    const ids = new Set<string>();
    for (const offset of ['0', '1', '2', '3', '4']) {
      const { body } = await list({ limit: '1', offset }).expect(200);
      ids.add(body.items[0].id);
    }
    expect(ids.size).toBe(5);
  });

  it('accepts the largest limit and offset', async () => {
    await list({ limit: '100', offset: '2147483647' }).expect(200);
  });

  it.each([
    ['a malformed date', { startDate: '10/03/2026' }, 'startDate'],
    ['a reversed range', { startDate: '2026-03-10', endDate: '2026-03-09' }, 'endDate'],
    ['a zero limit', { limit: '0' }, 'limit'],
    ['a limit above 100', { limit: '101' }, 'limit'],
    ['a limit that is not a number', { limit: 'ten' }, 'limit'],
    ['an empty limit', { limit: '' }, 'limit'],
    ['a repeated limit', { limit: ['1', '2'] }, 'limit'],
    ['a negative offset', { offset: '-1' }, 'offset'],
    ['a fractional offset', { offset: '1.5' }, 'offset'],
    ['an offset that is too large', { offset: '2147483648' }, 'offset'],
    ['an unknown parameter', { page: '2' }, ''],
  ])('rejects %s', async (_name, query, field) => {
    const res = await list(query as Record<string, string | string[]>);
    expect(res.status).toBe(400);
    expect(res.body.details).toEqual([{ field, message: expect.any(String) }]);
  });
});

describe('POST /api/symptom-logs', () => {
  it('creates a log with every field', async () => {
    const res = await post({
      symptomId: customId,
      severity: 7,
      notes: '  Started after lunch ',
      loggedAt: '2026-03-10T08:30:00+02:00',
    });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(String),
      symptomId: customId,
      symptomName: 'Tinnitus',
      severity: 7,
      notes: 'Started after lunch',
      loggedAt: '2026-03-10T06:30:00.000Z',
      createdAt: expect.any(String),
    });
    const row = await prisma.symptomLog.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(row.userId).toBe(user.id);
  });

  it('needs only a symptom and severity, and logs it as now', async () => {
    const before = Date.now();
    const res = await post({ symptomId: systemId, severity: 1 });
    expect(res.status).toBe(201);
    expect(res.body.notes).toBeNull();
    const loggedAt = Date.parse(res.body.loggedAt);
    expect(loggedAt).toBeGreaterThanOrEqual(before);
    expect(loggedAt).toBeLessThanOrEqual(Date.now());
  });

  it('accepts a symptom the user has hidden', async () => {
    await prisma.hiddenSymptom.create({ data: { userId: user.id, symptomId: systemId } });
    await post({ symptomId: systemId, severity: 10 }).expect(201);
  });

  it("returns 404 for another user's symptom or an unknown one", async () => {
    for (const symptomId of [otherCustomId, randomUUID()]) {
      const res = await post({ symptomId, severity: 5 });
      expect(res.status).toBe(404);
      expect(res.body).toEqual({ error: 'Symptom not found' });
    }
    expect(await prisma.symptomLog.count()).toBe(0);
  });

  it.each([
    ['a missing severity', { severity: undefined }, 'severity'],
    ['a severity below 1', { severity: 0 }, 'severity'],
    ['a severity above 10', { severity: 11 }, 'severity'],
    ['a fractional severity', { severity: 2.5 }, 'severity'],
    ['a severity sent as text', { severity: '3' }, 'severity'],
    ['a missing symptom', { symptomId: undefined }, 'symptomId'],
    ['a malformed symptom id', { symptomId: 'headache' }, 'symptomId'],
    ['long notes', { notes: 'x'.repeat(2001) }, 'notes'],
    ['a time without an offset', { loggedAt: '2026-03-10T08:30:00' }, 'loggedAt'],
    ['an unknown field', { userId: randomUUID() }, ''],
  ])('rejects %s', async (_name, fields, field) => {
    const res = await post({ symptomId: systemId, severity: 5, ...fields });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: 'Validation failed',
      details: [{ field, message: expect.any(String) }],
    });
    expect(await prisma.symptomLog.count()).toBe(0);
  });

  it('rejects a request with no body', async () => {
    await request(app).post('/api/symptom-logs').set(user.auth).expect(400);
  });
});

describe('PATCH /api/symptom-logs/:id', () => {
  it('updates the given fields, leaving omitted ones alone', async () => {
    const { id, createdAt } = await addLog();
    const res = await patch(id, { severity: 9, loggedAt: '2026-03-01T09:00:00Z' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id,
      symptomId: systemId,
      symptomName: 'Headache',
      severity: 9,
      notes: 'After lunch',
      loggedAt: '2026-03-01T09:00:00.000Z',
      createdAt: createdAt.toISOString(),
    });
    expect((await list()).body.items).toEqual([res.body]);
  });

  it('changes the symptom and clears notes set to null', async () => {
    const { id } = await addLog();
    const res = await patch(id, { symptomId: customId, notes: null });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      symptomId: customId,
      symptomName: 'Tinnitus',
      severity: 6,
      notes: null,
    });
  });

  it("returns 404 when changing to another user's symptom", async () => {
    const { id } = await addLog();
    const res = await patch(id, { symptomId: otherCustomId });
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Symptom not found' });
    const row = await prisma.symptomLog.findUniqueOrThrow({ where: { id } });
    expect(row.symptomId).toBe(systemId);
  });

  it("returns 404 for another user's log or an unknown one", async () => {
    const { id } = await addLog(undefined, other);
    const res = await patch(id, { severity: 1 });
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Symptom log not found' });
    await patch(randomUUID(), { severity: 1 }).expect(404);
    expect((await prisma.symptomLog.findUniqueOrThrow({ where: { id } })).severity).toBe(6);
  });

  it('rejects empty and invalid updates and a malformed id', async () => {
    const { id } = await addLog();
    await patch(id, {}).expect(400);
    await patch(id, { severity: 11 }).expect(400);
    await patch(id, { severity: null }).expect(400);
    await patch(id, { createdAt: '2026-03-01T09:00:00Z' }).expect(400);
    await patch('not-a-uuid', { severity: 1 }).expect(400);
  });
});

describe('DELETE /api/symptom-logs/:id', () => {
  it('deletes only the given log', async () => {
    const { id } = await addLog();
    const kept = await addLog();
    await remove(id).expect(204);
    expect((await list()).body.items).toEqual([expect.objectContaining({ id: kept.id })]);
    await remove(id).expect(404);
  });

  it("returns 404 for another user's log and keeps it", async () => {
    const { id } = await addLog(undefined, other);
    await remove(id).expect(404);
    expect(await prisma.symptomLog.count()).toBe(1);
  });

  it('rejects a malformed id', async () => {
    await remove('not-a-uuid').expect(400);
  });
});
