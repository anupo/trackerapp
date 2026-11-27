import { mockFetch, makeUser } from './helpers/env.js';
import { makeKey, signToken, inOneHour } from './helpers/jwt.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../src/db.js';
import { verifyJwt } from '../src/auth/jwt.js';
import { verifyIdentity, linkIdentity, signInWithIdentity, createSession, tokenOk, endSession, deleteAccount } from '../src/auth/identity.js';

const key = makeKey('k1');
const APPLE = 'https://appleid.apple.com/auth/keys';
const claims = (o = {}) => ({ iss: 'https://appleid.apple.com', aud: 'com.parcelpal.test', sub: 'apple-sub-1', exp: inOneHour(), email: 'a@b.c', ...o });
const serveKeys = (keys) => mockFetch([['appleid.apple.com/auth/keys', () => ({ keys: keys() })], ['googleapis.com/oauth2/v3/certs', () => ({ keys: [key.jwk] })]]);

test('accepts a valid Apple token', async () => {
  serveKeys(() => [key.jwk]);
  const id = await verifyIdentity('apple', signToken(key, claims()));
  assert.deepEqual(id, { provider: 'apple', sub: 'apple-sub-1', email: 'a@b.c' });
});

test('accepts a valid Google token (either issuer spelling) and checks the client id', async () => {
  serveKeys(() => [key.jwk]);
  const ok = await verifyIdentity('google', signToken(key, claims({ iss: 'accounts.google.com', aud: 'google-client-1', sub: 'g1' })));
  assert.equal(ok.sub, 'g1');
  await assert.rejects(() => verifyIdentity('google', signToken(key, claims({ iss: 'accounts.google.com', aud: 'someone-else' }))), /audience/);
});

test('rejects expired, wrong-issuer, wrong-audience and tampered tokens', async () => {
  serveKeys(() => [key.jwk]);
  const cfg = { jwksUrl: APPLE, issuers: ['https://appleid.apple.com'], audiences: ['com.parcelpal.test'] };
  await assert.rejects(() => verifyJwt(signToken(key, claims({ exp: 1 })), cfg), /expired/);
  await assert.rejects(() => verifyJwt(signToken(key, claims({ iss: 'https://evil.example' })), cfg), /issuer/);
  await assert.rejects(() => verifyJwt(signToken(key, claims({ aud: 'other.app' })), cfg), /audience/);
  const t = signToken(key, claims());
  const [h, , s] = t.split('.');
  const forged = `${h}.${Buffer.from(JSON.stringify(claims({ sub: 'victim' }))).toString('base64url')}.${s}`;
  await assert.rejects(() => verifyJwt(forged, cfg), /signature/);
  await assert.rejects(() => verifyJwt('garbage', cfg), /Malformed/);
});

test('rejects tokens signed with a different key, and non-RS256 algorithms', async () => {
  serveKeys(() => [key.jwk]);
  const other = makeKey('k1'); // same kid, different key material
  const cfg = { jwksUrl: APPLE, issuers: ['https://appleid.apple.com'], audiences: ['com.parcelpal.test'] };
  await assert.rejects(() => verifyJwt(signToken(other, claims()), cfg), /signature/);
  await assert.rejects(() => verifyJwt(signToken(key, claims(), { alg: 'none' }), cfg), /algorithm/);
});

test('picks up a rotated signing key by re-fetching the key set', async () => {
  const k2 = makeKey('k2');
  let keys = [key.jwk];
  serveKeys(() => keys);
  const cfg = { jwksUrl: APPLE, issuers: ['https://appleid.apple.com'], audiences: ['com.parcelpal.test'] };
  await verifyJwt(signToken(key, claims()), cfg);
  keys = [key.jwk, k2.jwk];
  const payload = await verifyJwt(signToken(k2, claims()), cfg); // would throw 'Unknown signing key' without the re-fetch
  assert.equal(payload.sub, 'apple-sub-1');
});

test('unknown provider is a 400', async () => {
  await assert.rejects(() => verifyIdentity('facebook', 'x'), (e) => e.status === 400);
});

test('link, restore on a new device, and conflicts', () => {
  const a = makeUser(db); const b = makeUser(db);
  assert.deepEqual(linkIdentity(a.id, 'apple', 'sub-A'), { status: 'linked' });
  assert.deepEqual(linkIdentity(a.id, 'apple', 'sub-A'), { status: 'already' });
  assert.deepEqual(linkIdentity(b.id, 'apple', 'sub-A'), { status: 'exists' });
  const session = signInWithIdentity('apple', 'sub-A');
  assert.equal(session.userId, a.id);
  assert.notEqual(session.token, a.token);
  assert.equal(signInWithIdentity('apple', 'nobody'), null);
});

test('session tokens authenticate until they are ended; wrong tokens never do', () => {
  const u = makeUser(db);
  const t = createSession(u.id);
  assert.equal(tokenOk(u, u.token), true);
  assert.equal(tokenOk(u, t), true);
  assert.equal(tokenOk(u, 'nope'), false);
  assert.equal(tokenOk(null, t), false);
  assert.equal(tokenOk(makeUser(db), t), false, 'a session belongs to one user');
  endSession(t);
  assert.equal(tokenOk(u, t), false);
});

test('deleteAccount removes the user and everything attached to it', () => {
  const u = makeUser(db);
  linkIdentity(u.id, 'google', 'g-del');
  createSession(u.id);
  db.prepare("INSERT INTO packages (user_id, tracking_number, carrier, created_at) VALUES (?, 'X1', 'ups', 1)").run(u.id);
  deleteAccount(u.id);
  for (const t of ['users', 'identities', 'sessions', 'packages']) {
    const col = t === 'users' ? 'id' : 'user_id';
    assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE ${col} = ?`).get(u.id).n, 0, t);
  }
});
