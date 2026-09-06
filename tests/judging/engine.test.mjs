import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateMatch } from '../../src/lib/judging/engine.ts';
import { canonicalJsonStringify, computeSha256 } from '../../src/lib/judging/rules-contract.ts';

test('canonicalJsonStringify recursively sorts object keys', () => {
  const obj1 = { z: 1, a: { y: 2, b: 3 }, m: [3, 2, 1] };
  const obj2 = { a: { b: 3, y: 2 }, z: 1, m: [3, 2, 1] };
  assert.equal(canonicalJsonStringify(obj1), canonicalJsonStringify(obj2));
  assert.equal(computeSha256(canonicalJsonStringify(obj1)), computeSha256(canonicalJsonStringify(obj2)));
});

test('evaluateMatch produces identical digests and rankings for identical inputs (pure function)', () => {
  const battleId = '10000000-0000-4000-8000-000000000001';
  const seed = '0123456789abcdef0123456789abcdef';
  const entrants = [
    '00000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000002',
    '00000000-0000-4000-8000-000000000003',
  ];
  const actions = [
    {
      userId: entrants[0],
      sequenceNum: 1,
      actionType: 'score',
      payload: { points: 100, penalty: 0 },
      clientTimestamp: 1000,
      serverTimestamp: 1050,
    },
    {
      userId: entrants[1],
      sequenceNum: 1,
      actionType: 'score',
      payload: { points: 80, penalty: 5 },
      clientTimestamp: 1010,
      serverTimestamp: 1060,
    },
  ];

  const res1 = evaluateMatch({ battleId, seed, entrants, actions });
  const res2 = evaluateMatch({ battleId, seed, entrants, actions });

  assert.equal(res1.evidenceDigest, res2.evidenceDigest);
  assert.deepEqual(res1.rankedUsers, res2.rankedUsers);
  assert.equal(res1.rankedUsers[0], entrants[0]); // User 0 has 100 points
  assert.equal(res1.rankedUsers[1], entrants[1]); // User 1 has 80 points
  assert.equal(res1.rankedUsers[2], entrants[2]); // User 2 has 0 points (DNF)
  assert.equal(res1.bundle.outcomes[2].score, 0);
});

test('evaluateMatch handles score ties using completion time tiebreaker', () => {
  const battleId = '10000000-0000-4000-8000-000000000001';
  const seed = '0123456789abcdef0123456789abcdef';
  const u1 = '00000000-0000-4000-8000-000000000001';
  const u2 = '00000000-0000-4000-8000-000000000002';

  const actions = [
    {
      userId: u1,
      sequenceNum: 1,
      actionType: 'score',
      payload: { points: 100, penalty: 0 },
      clientTimestamp: 1000,
      serverTimestamp: 1100, // finished later
    },
    {
      userId: u2,
      sequenceNum: 1,
      actionType: 'score',
      payload: { points: 100, penalty: 0 },
      clientTimestamp: 900,
      serverTimestamp: 1050, // finished earlier
    },
  ];

  const res = evaluateMatch({ battleId, seed, entrants: [u1, u2], actions });
  assert.equal(res.rankedUsers[0], u2);
  assert.equal(res.rankedUsers[1], u1);
  assert.equal(res.bundle.outcomes[1].tieBreakerApplied, 'completion_time');
});

test('evaluateMatch handles score & time ties using penalties tiebreaker', () => {
  const battleId = '10000000-0000-4000-8000-000000000001';
  const seed = '0123456789abcdef0123456789abcdef';
  const u1 = '00000000-0000-4000-8000-000000000001';
  const u2 = '00000000-0000-4000-8000-000000000002';

  const actions = [
    {
      userId: u1,
      sequenceNum: 1,
      actionType: 'score',
      payload: { points: 100, penalty: 2 }, // 2 penalties
      clientTimestamp: 1000,
      serverTimestamp: 1050,
    },
    {
      userId: u2,
      sequenceNum: 1,
      actionType: 'score',
      payload: { points: 100, penalty: 0 }, // 0 penalties
      clientTimestamp: 1000,
      serverTimestamp: 1050,
    },
  ];

  const res = evaluateMatch({ battleId, seed, entrants: [u1, u2], actions });
  assert.equal(res.rankedUsers[0], u2);
  assert.equal(res.rankedUsers[1], u1);
  assert.equal(res.bundle.outcomes[1].tieBreakerApplied, 'fewest_penalties');
});

test('evaluateMatch uses seed hash tiebreaker when all metrics are identical', () => {
  const battleId = '10000000-0000-4000-8000-000000000001';
  const seed = '0123456789abcdef0123456789abcdef';
  const u1 = '00000000-0000-4000-8000-000000000001';
  const u2 = '00000000-0000-4000-8000-000000000002';

  const actions = [
    {
      userId: u1,
      sequenceNum: 1,
      actionType: 'score',
      payload: { points: 100, penalty: 0 },
      clientTimestamp: 1000,
      serverTimestamp: 1050,
    },
    {
      userId: u2,
      sequenceNum: 1,
      actionType: 'score',
      payload: { points: 100, penalty: 0 },
      clientTimestamp: 1000,
      serverTimestamp: 1050,
    },
  ];

  const res = evaluateMatch({ battleId, seed, entrants: [u1, u2], actions });
  const hash1 = computeSha256(`${seed}:${u1}`);
  const hash2 = computeSha256(`${seed}:${u2}`);
  const expectedWinner = hash1.localeCompare(hash2) < 0 ? u1 : u2;

  assert.equal(res.rankedUsers[0], expectedWinner);
  assert.equal(res.bundle.outcomes[1].tieBreakerApplied, 'seed_hash');
});

test('evaluateMatch rejects unregistered entrant actions and non-monotonic sequences', () => {
  const battleId = '10000000-0000-4000-8000-000000000001';
  const seed = '0123456789abcdef0123456789abcdef';
  const u1 = '00000000-0000-4000-8000-000000000001';

  assert.throws(
    () => evaluateMatch({
      battleId,
      seed,
      entrants: [u1],
      actions: [{
        userId: '99999999-9999-4999-8999-999999999999',
        sequenceNum: 1,
        actionType: 'score',
        payload: { points: 10 },
        clientTimestamp: 1000,
        serverTimestamp: 1050,
      }],
    }),
    /unregistered_entrant_action/
  );

  assert.throws(
    () => evaluateMatch({
      battleId,
      seed,
      entrants: [u1],
      actions: [
        { userId: u1, sequenceNum: 2, actionType: 'score', payload: {}, clientTimestamp: 1000, serverTimestamp: 1050 },
        { userId: u1, sequenceNum: 1, actionType: 'score', payload: {}, clientTimestamp: 1010, serverTimestamp: 1060 },
      ],
    }),
    /non_monotonic_sequence/
  );
});

test('evaluateMatch supports strongly typed relational actions without JSON payload', () => {
  const battleId = '10000000-0000-4000-8000-000000000001';
  const seed = '0123456789abcdef0123456789abcdef';
  const u1 = '00000000-0000-4000-8000-000000000001';
  const u2 = '00000000-0000-4000-8000-000000000002';

  const actions = [
    {
      userId: u1,
      sequenceNum: 1,
      actionType: 'score',
      points: 75,
      penalties: 0,
      targetSide: 'A',
      clientTimestamp: 1000,
      serverTimestamp: 1050,
    },
    {
      userId: u2,
      sequenceNum: 1,
      actionType: 'score',
      points: 50,
      penalties: 0,
      targetSide: 'B',
      clientTimestamp: 1000,
      serverTimestamp: 1050,
    },
  ];

  const res = evaluateMatch({ battleId, seed, entrants: [u1, u2], actions });
  assert.equal(res.rankedUsers[0], u1);
  assert.equal(res.rankedUsers[1], u2);
  assert.equal(res.bundle.outcomes[0].score, 75);
  assert.equal(res.bundle.outcomes[1].score, 50);
});
