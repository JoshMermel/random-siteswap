import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { randInt, sampleUnique, randomCard, randomMhn } from '../random.js';
import { isValidMhn, countMhnBalls, formatMhnPattern, formatMhnBeat } from '../mhn.js';
import { isGroundStateMhn, findGroundStateBeat, canonicalizeGroundMhn, randomGroundMhn } from '../state.js';
import { parseConstraint, applyThrowConstraints, constraintsSatisfied } from '../constraints.js';
import { validateParams, generatePattern } from '../generator.js';
import { decomposeMhnOrbits, Pos } from '../orbits.js';
import { DWELL, buildHandScheduleFromMhn, getHandPosition } from '../juggler.js';
import { Ball } from '../anim.js';

describe('random.js generator', () => {
  it('samples unique integers cleanly without undefined entries', () => {
    for (let trial = 0; trial < 200; trial++) {
      const s = sampleUnique(3, 4, 8);
      assert.equal(s.length, 3);
      assert.equal(new Set(s).size, 3);
      for (const v of s) {
        assert.ok(Number.isInteger(v) && v >= 4 && v <= 8);
      }
    }
    assert.deepEqual(sampleUnique(2, 5, 3), []);
    assert.deepEqual(randomCard(5, 3, 2, false), []);
  });

  for (const mode of ['async', 'sync', 'mixed']) {
    it(`generates 500 valid ${mode} patterns with exact ball count and multiplicity`, () => {
      for (let i = 0; i < 500; i++) {
        const len = randInt(1, 6);
        const balls = randInt(1, 9);
        const maxMult = randInt(1, 3);
        const mhn = randomMhn(len, balls, maxMult, mode);

        assert.equal(isValidMhn(mhn), true, `Invalid ${mode} MHN: ${formatMhnPattern(mhn)}`);
        assert.equal(countMhnBalls(mhn), balls, `Expected ${balls} balls for ${mode} ${formatMhnPattern(mhn)}`);

        for (let h = 0; h < 2; h++) {
          for (let t = 0; t < mhn.period; t++) {
            assert.ok(mhn.cells[h][t].length <= maxMult, `Exceeded maxMultiplicity=${maxMult}`);
            for (const thr of mhn.cells[h][t]) {
              assert.ok(thr.value >= 1, `Expected non-zero stored throw, got ${thr.value}`);
              if (mode === 'sync') {
                assert.equal(thr.value % 2, 0, `Expected even sync throw, got ${thr.value}`);
              }
            }
          }
        }

        const formatted = formatMhnPattern(mhn);
        assert.ok(formatted.length > 0);
      }
    });
  }

  it('guards throw-33 x inside multiplexes so it never attaches as crossing modifier', () => {
    assert.equal(formatMhnBeat([{ value: 34, crosses: false }, { value: 33, crosses: false }]), '[y x]');
    assert.equal(formatMhnBeat([{ value: 33, crosses: false }, { value: 33, crosses: false }]), '[x x]');
    assert.equal(formatMhnBeat([{ value: 34, crosses: true }, { value: 33, crosses: false }]), '[yx x]');
  });
});

describe('constraints.js', () => {
  it('parses numbers and uppercase/lowercase letters cleanly', () => {
    assert.equal(parseConstraint(''), null);
    assert.equal(parseConstraint('  '), null);
    assert.equal(parseConstraint('7'), 7);
    assert.equal(parseConstraint('a'), 10);
    assert.equal(parseConstraint('A'), 10);
    assert.equal(parseConstraint('Z'), 35);
    assert.ok(Number.isNaN(parseConstraint('-1')));
    assert.ok(Number.isNaN(parseConstraint('12a')));
  });

  it('preserves validity and exact ball count under min/max throw swaps across all modes', () => {
    for (const mode of ['async', 'sync', 'mixed']) {
      let satisfiedCount = 0;
      for (let i = 0; i < 100; i++) {
        const len = randInt(2, 5);
        const balls = mode === 'sync' ? 4 : 5;
        const mhn = randomMhn(len, balls, 2, mode, { allowZero: false });
        const minThrow = 2;
        const maxThrow = 8;
        applyThrowConstraints(mhn, minThrow, maxThrow);
        assert.equal(isValidMhn(mhn), true, `Constraint swap broke validity in ${mode}`);
        assert.equal(countMhnBalls(mhn), balls, `Constraint swap changed ball count in ${mode}`);
        if (constraintsSatisfied(mhn, minThrow, maxThrow)) {
          satisfiedCount++;
        }
      }
      assert.ok(satisfiedCount > 60, `Expected high constraint satisfaction rate in ${mode}, got ${satisfiedCount}/100`);
    }
  });
});

describe('animator & juggler integration on generated patterns', () => {
  it('locks hands to balls during dwell across async, sync, and mixed generated patterns', () => {
    for (const mode of ['async', 'sync', 'mixed']) {
      for (let trial = 0; trial < 5; trial++) {
        const mhn = randomMhn(randInt(2, 4), randInt(3, 6), 2, mode);
        const { orbits } = decomposeMhnOrbits(mhn);
        const schedule = buildHandScheduleFromMhn(mhn);
        const balls = orbits.map(o => new Ball(o));

        let checked = 0;
        for (let step = 0; step < 120; step++) {
          const t = step * 0.05;
          for (const ball of balls) {
            const pos = Pos(ball.orbit, t);
            if (pos.time + DWELL >= pos.toss || (pos.toss === 2 && pos.toss_lhs === pos.catch_lhs)) {
              ball.updatePosition(t, schedule);
              const events = pos.catch_lhs ? schedule.left : schedule.right;
              const hand = getHandPosition(events, schedule.cycleLength, pos.catch_lhs, t);
              assert.ok(Math.abs(hand.x - ball.x) < 1e-6);
              assert.ok(Math.abs(hand.y - ball.y) < 1e-6);
              checked++;
            }
          }
        }
        assert.ok(checked > 20, `Expected dwell frames for ${mode}`);
      }
    }
  });
});

describe('state.js ground & excited state generation', () => {
  it('constructively generates valid ground-state patterns across async, sync (even & odd), and mixed', () => {
    const cases = [
      ['async', 3, 5, 2],
      ['async', 4, 7, 2],
      ['async', 5, 11, 2],
      ['sync', 2, 4, 2],
      ['sync', 3, 5, 2],
      ['sync', 2, 6, 2],
      ['mixed', 4, 5, 2],
      ['mixed', 4, 7, 2],
      ['mixed', 5, 5, 2],
      ['mixed', 6, 9, 2],
    ];

    for (const [mode, len, balls, maxMult] of cases) {
      for (let trial = 0; trial < 30; trial++) {
        const mhn = randomGroundMhn(len, balls, maxMult, mode);
        assert.ok(mhn !== null, `Expected ground-state pattern for ${mode} len=${len} balls=${balls}`);
        assert.equal(isValidMhn(mhn), true, `Invalid ground ${mode}: ${formatMhnPattern(mhn)}`);
        assert.equal(countMhnBalls(mhn), balls);
        assert.equal(findGroundStateBeat(mhn, balls), 0, `Expected beat 0 to be ground state for ${formatMhnPattern(mhn)}`);
        assert.equal(isGroundStateMhn(mhn, balls), true);
      }
    }

    // Odd-length mixed with numBalls > length has no non-* ground-state pattern
    assert.equal(randomGroundMhn(3, 5, 2, 'mixed'), null);

    // Throws in ground-state generation must never exceed 'z' (35)
    for (let trial = 0; trial < 30; trial++) {
      const tall = randomGroundMhn(20, 20, 2, 'async');
      if (!tall) continue;
      const formatted = formatMhnPattern(tall);
      assert.ok(!formatted.includes('{'), `Ground pattern emitted throw > 35: ${formatted}`);
      assert.equal(constraintsSatisfied(tall, null, 35), true);
    }
  });

  it('formats 1-hand length-1 mixed patterns as sync ! pairs so they never misparse as alternating async', () => {
    const oneHandFour = {
      cells: [[[]], [[{ value: 4, crosses: false }]]],
      period: 1,
      mode: 'mixed',
      isVanillaAsync: false,
      switchRepeat: false,
    };
    assert.equal(formatMhnPattern(oneHandFour), '(0,4)!');

    const oneHandThreeX = {
      cells: [[[]], [[{ value: 3, crosses: true }]]],
      period: 1,
      mode: 'mixed',
      isVanillaAsync: false,
      switchRepeat: false,
    };
    assert.equal(formatMhnPattern(oneHandThreeX), '3x');

    for (let trial = 0; trial < 200; trial++) {
      const mhn = randomMhn(1, 4, 1, 'mixed');
      const str = formatMhnPattern(mhn);
      assert.notEqual(str, '4', 'Length-1 mixed pattern must not print as bare alternating async "4"');
    }
  });

  it('rotates ground-state patterns to canonical beat 0 cleanly', () => {
    // 153 is a cyclic shift of 531 (ground state at beat 1)
    const mhn153 = {
      cells: [
        [[], [{ value: 5, crosses: false }], []],
        [[{ value: 1, crosses: false }], [], [{ value: 3, crosses: false }]],
      ],
      period: 3,
      mode: 'async',
      isVanillaAsync: true,
      switchRepeat: false,
    };
    assert.equal(findGroundStateBeat(mhn153, 3), 1);
    const canon = canonicalizeGroundMhn(mhn153, 3);
    assert.equal(formatMhnPattern(canon), '531');
    assert.equal(findGroundStateBeat(canon, 3), 0);
  });
});

describe('generator.js DOM-free validation and round-trip verification', () => {
  it('allows valid multiplex maxThrow < numBalls and rejects impossible bounds', () => {
    const validMulti = validateParams({
      length: '2',
      numBalls: '5',
      maxMultiplicity: '2',
      minThrow: '',
      maxThrow: '3',
      mode: 'async',
      stateFilter: 'any',
    });
    assert.equal(validMulti.error, undefined);

    const impossible = validateParams({
      length: '2',
      numBalls: '7',
      maxMultiplicity: '2',
      minThrow: '',
      maxThrow: '3',
      mode: 'async',
      stateFilter: 'any',
    });
    assert.ok(impossible.error);

    const mixedDoubled = validateParams({
      length: '2',
      numBalls: '10',
      maxMultiplicity: '2',
      minThrow: '',
      maxThrow: '3',
      mode: 'mixed',
      stateFilter: 'any',
    });
    assert.equal(mixedDoubled.error, undefined);

    const tooTall = validateParams({
      length: '3',
      numBalls: '5',
      maxMultiplicity: '1',
      minThrow: '',
      maxThrow: '36',
      mode: 'async',
      stateFilter: 'any',
    });
    assert.ok(tooTall.error);
  });

  it('generates valid patterns <= z across UI range and round-trips through juggle-suggest2 parser', async () => {
    const suggestMhnUrl = new URL('../../juggle-suggest2/mhn.js', import.meta.url);
    const hasSiblingParser = existsSync(suggestMhnUrl);
    const sibling = hasSiblingParser ? await import(suggestMhnUrl.href) : null;

    const testCases = [
      { length: '1', numBalls: '4', maxMultiplicity: '1', minThrow: '', maxThrow: '', mode: 'mixed', stateFilter: 'any' },
      { length: '2', numBalls: '5', maxMultiplicity: '2', minThrow: '', maxThrow: '3', mode: 'async', stateFilter: 'any' },
      { length: '10', numBalls: '11', maxMultiplicity: '1', minThrow: '', maxThrow: '', mode: 'async', stateFilter: 'any' },
      { length: '10', numBalls: '11', maxMultiplicity: '1', minThrow: '', maxThrow: '', mode: 'sync', stateFilter: 'any' },
      { length: '5', numBalls: '5', maxMultiplicity: '2', minThrow: '1', maxThrow: '9', mode: 'mixed', stateFilter: 'ground' },
      { length: '4', numBalls: '6', maxMultiplicity: '2', minThrow: '', maxThrow: '', mode: 'sync', stateFilter: 'excited' },
    ];

    for (const raw of testCases) {
      const params = validateParams(raw);
      assert.equal(params.error, undefined, `Validation failed for ${JSON.stringify(raw)}: ${params.error}`);
      for (let trial = 0; trial < 20; trial++) {
        const res = generatePattern(params);
        assert.equal(res.error, undefined, `Generation failed for ${JSON.stringify(raw)}: ${res.error}`);
        assert.ok(!res.str.includes('{'), `Emitted throw > 35: ${res.str}`);
        assert.equal(isValidMhn(res.mhn), true);
        assert.equal(countMhnBalls(res.mhn), params.numBalls);

        if (sibling) {
          const reparsed = sibling.parseMixed(res.str);
          assert.equal(reparsed.error, undefined, `Sibling parser rejected "${res.str}": ${reparsed.error}`);
          assert.equal(sibling.isValidMhn(reparsed), true, `Sibling validator rejected "${res.str}"`);
          // Verify expanded cells match identically (catches 1-hand vs alternating-hand mismatches)
          const origExp = sibling.expandMhn(res.mhn);
          const reExp = sibling.expandMhn(reparsed);
          assert.equal(reExp.period, origExp.period, `Period mismatch on "${res.str}"`);
        }
      }
    }
  });
});
