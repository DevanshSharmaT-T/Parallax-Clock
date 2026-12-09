// Runs against the compiled modules: npm test builds first.
import assert from 'node:assert/strict';
import {test} from 'node:test';

import {bits, DOT_GLYPHS, roman, SEGMENTS} from '../../dist/lib/glyphs.js';
import {digitRows} from '../../dist/lib/timeFormat.js';

test('every digit has segments and a 5 by 7 dot glyph', () => {
    for (const digit of '0123456789') {
        assert.match(SEGMENTS[digit], /^[a-g]+$/);
        assert.equal(DOT_GLYPHS[digit].length, 7);
        assert.ok(DOT_GLYPHS[digit].every(row => /^[01]{5}$/.test(row)), digit);
    }
    assert.equal(SEGMENTS['8'], 'abcdefg');
});

test('bits are listed lowest first', () => {
    assert.deepEqual(bits(5, 4), [true, false, true, false]);
    assert.deepEqual(bits(2, 2), [false, true]);
    assert.deepEqual(bits(0, 3), [false, false, false]);
});

test('Roman numerals', () => {
    assert.equal(roman(0), 'N');
    assert.equal(roman(4), 'IV');
    assert.equal(roman(9), 'IX');
    assert.equal(roman(14), 'XIV');
    assert.equal(roman(23), 'XXIII');
    assert.equal(roman(49), 'XLIX');
    assert.equal(roman(59), 'LIX');
});

test('digit rows follow the time format and stacking', () => {
    assert.deepEqual(digitRows({hour: 20, minute: 5, use24h: true}, false), ['20:05']);
    assert.deepEqual(digitRows({hour: 20, minute: 5, use24h: false}, false), ['8:05']);
    assert.deepEqual(digitRows({hour: 20, minute: 5, use24h: false}, true), ['08', '05']);
    assert.deepEqual(digitRows({hour: 7, minute: 30, use24h: true}, true), ['07', '30']);
});
