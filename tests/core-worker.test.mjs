import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';
import { createLocalDB } from '../scripts/local-db.mjs';

const J = globalThis.JBTICore, Q = globalThis.JBTIQuestions.questions;
const token = () => crypto.randomUUID().replaceAll('-', '');
const profile = { p: 'GMSI', n: '朋友', jb: 46, d: '技术研发', l: [6, 4, 8, 2] };
function call(path, body, env = {}) {
  return worker.fetch(new Request('https://test.local' + path, { method: 'POST', body: JSON.stringify(body) }), env, { waitUntil() {} });
}
test('tied axes use the matching answer, with the original verdict retained for older reports', async () => {
  const answers=[3,1,1,3,0,2,2,2,0,2,1,2,1,3,2];
  const result=J.scorePersona(answers);
  assert.equal(result.code,'GMTI');
  assert.equal(result.ax.S,result.ax.T);
  assert.deepEqual(result.tieQuestions.filter(Boolean),[1,3,8]);
  for(const qv of [2,3]){
    assert.equal(J.scorePersona(answers,qv).code,'GMSI');
    assert.equal((await call('/report',{qv,answers})).status,200);
  }
});
test('hidden cards follow the new boundary and require consistent application behaviour', () => {
  const satellite=[3,2,1,1,3,3,1,0,2,1,2,1,2,0,1];
  assert.equal(J.scorePersona(satellite).d,14);
  assert.equal(J.scorePersona(satellite).code,'X_SAT');
  assert.equal(J.scorePersona(satellite,3).code,'LMTI');
  const stalled=[2,0,0,3,3,2,0,3,0,0,2,1,2,1,0];
  assert.equal(J.scorePersona(stalled).d,8);
  assert.equal(J.scorePersona(stalled).code,'X_DIM');
  for(const index of [4,5,12]){
    const answers=stalled.slice();
    answers[index]=0;
    assert.notEqual(J.scorePersona(answers).code,'X_DIM');
  }
  const higher=stalled.slice();higher[13]=3;
  assert.equal(J.scorePersona(higher).d,9);
  assert.notEqual(J.scorePersona(higher).code,'X_DIM');
  const active=[0,1,3,0,0,0,1,2,3,3,1,4,3,2,0];
  assert.equal(J.scorePersona(active,3).code,'X_DIM');
  assert.equal(J.scorePersona(active).code,'LPTI');
});
test('all four routes follow explicit answers and every evidence quote comes from the questionnaire', () => {
  const a = Array(15).fill(0); a[12] = 1; a[14] = 3;
  assert.equal(J.analyze(a, '开发').route, 'match');
  a[4] = 2; assert.equal(J.analyze(a, '开发').route, 'radar');
  a[12] = 2; assert.equal(J.analyze(a, '开发').route, 'resume');
  a[14] = 1; assert.equal(J.analyze(a, '开发').route, 'odyssey');
  for (let n = 0; n < 3000; n++) {
    const ans = Q.map(q => Math.floor(Math.random() * q.o.length));
    const r = J.analyze(ans, '程序员');
    assert.ok(J.actions[r.route]);
    for (const e of r.evidence) assert.equal(e.answer, Q[e.q - 1].o[ans[e.q - 1]].t);
  }
  assert.throws(() => J.analyze([99]));
});
test('rivalry is symmetric, same-career similarity can mean rivalry, unknown careers never get invented scores', () => {
  assert.equal(J.rival(profile, profile).title, '头号 offer 对家');
  const b = { ...profile, l: [-8, -6, -7, -8], d: '教育' };
  const ab = J.rival(profile, b), ba = J.rival(b, profile);
  assert.equal(ab.score, ba.score); assert.equal(ab.title, ba.title);
  assert.equal(ab.title, '互相捞人的交情');
  assert.equal(J.rival(profile, { ...b, d: '未归类' }).score, null);
  assert.equal(J.publicProfile({ ...profile, l: [NaN, 0, 0, 0] }), null);
  assert.equal(J.publicProfile({ ...profile, dream: 'private', custom: 'private' }).dream, undefined);
});
test('AI cannot change action/evidence and malformed reports fall back', async () => {
  const answers = Array(15).fill(0), base = J.analyze(answers, '开发');
  assert.equal(J.validateAI({ headline: '这里是一句判词', insight: '不足', evidence: [5, 13] }, base), null);
  assert.equal(J.validateAI({ headline: '这里是一句判词', insight: '认真解释'.repeat(15), evidence: [99, 13] }, base), null);
  let r = await call('/report', { qv: 1, answers }); assert.equal(r.status, 400);
  r = await call('/report', { qv: J.version, answers, dream: '开发' });
  const j = await r.json(); assert.equal(j.mode, 'local'); assert.deepEqual(j.evidence, base.evidence);
  const nativeFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response(JSON.stringify({ choices: [{ message: { content: '{"headline":"编造","evidence":[99]}' } }] }));
    r = await call('/report', { qv: J.version, answers }, { DEEPSEEK_KEY: 'test-only' });
    assert.equal((await r.json()).mode, 'local');
  } finally { globalThis.fetch = nativeFetch; }
});
test('social loop uses real SQLite: retry-safe creation, private owner access, guest upsert, reactions and expiry', async () => {
  const db = createLocalDB(), env = { JBTI_DB: db };
  try {
    const room = { id: token(), ownerKey: token(), kind: 'duo', profile, headline: '测试判词' };
    for (let n = 0; n < 2; n++) assert.equal((await call('/social/create', room, env)).status, 200);
    const publicRoom = await (await call('/social/read', { id: room.id }, env)).json();
    assert.equal(publicRoom.owner_hash, undefined); assert.equal(publicRoom.ownerKey, undefined);
    assert.equal((await call('/social/status', { id: room.id, ownerKey: token() }, env)).status, 403);
    const actorKey = token();
    for (let n = 0; n < 2; n++) assert.equal((await call('/social/respond', { id: room.id, actorKey, profile }, env)).status, 200);
    let status = await (await call('/social/status', room, env)).json(); assert.equal(status.entries.length, 1);
    assert.equal((await call('/social/respond', { id: room.id, actorKey: room.ownerKey, profile }, env)).status, 409);
    const proof = { ...room, id: token(), kind: 'proof' };
    await call('/social/create', proof, env);
    await call('/social/respond', { id: proof.id, actorKey, reaction: 'accurate' }, env);
    await call('/social/respond', { id: proof.id, actorKey, reaction: 'unfair' }, env);
    status = await (await call('/social/status', proof, env)).json();
    assert.equal(status.entries.length, 1); assert.equal(status.entries[0].reaction, 'unfair');
    await db.prepare('UPDATE social_rooms SET expires_at=0 WHERE id=?').bind(room.id).run();
    assert.equal((await call('/social/read', { id: room.id }, env)).status, 404);
  } finally { db.close(); }
});
test('tracking accepts text/plain, filters unknown keys, rejects oversized batches and stores no raw concerns', async () => {
  const db = createLocalDB(), env = { JBTI_DB: db };
  try {
    const payload = { sid: 'stest', vid: 'vtest', events: [{ seq: 1, t: 10, ev: 'tool_click', p: { tool: 'radar', configured: 0, custom: 'private' } }] };
    const r = await call('/track', payload, env); assert.equal((await r.json()).n, 1);
    const row = await db.prepare('SELECT * FROM events').first(); assert.equal(JSON.parse(row.p).custom, undefined);
    payload.events = Array(51).fill(payload.events[0]); assert.equal((await (await call('/track', payload, env)).json()).n, 0);
    assert.equal((await call('/report', { value: 'a'.repeat(17000) }, env)).status, 413);
  } finally { db.close(); }
});

test('higher JB concentration means shorter distance and legacy profiles migrate only once', () => {
  const meters=jb=>{const value=J.distance(jb);return parseFloat(value)*(value.includes('公里')?1000:1)};
  for(let jb=2;jb<=99;jb++) assert.ok(meters(jb)<=meters(jb-1));
  assert.equal(J.fromLegacyScore(95),5);
  assert.equal(J.fromLegacyScore(8),92);
  const migrated=J.publicProfile({...profile,jb:80});
  assert.equal(migrated.jb,20);assert.equal(migrated.sv,2);
  assert.deepEqual(J.publicProfile(migrated),migrated);
  assert.equal(J.publicProfile({...profile,sv:2,jb:80}).jb,80);
});
