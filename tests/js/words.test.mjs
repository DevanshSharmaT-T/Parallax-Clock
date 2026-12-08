// Runs against the compiled modules: npm test builds first.
import assert from 'node:assert/strict';
import {test} from 'node:test';

import {partOfDay, timeInWords} from '../../dist/lib/words.js';

test('hours use the 12-hour clock', () => {
    assert.equal(timeInWords(0, 30)[0], 'twelve');
    assert.equal(timeInWords(12, 30)[0], 'twelve');
    assert.equal(timeInWords(13, 30)[0], 'one');
    assert.equal(timeInWords(23, 30)[0], 'eleven');
});

test('minutes read the way they are spoken', () => {
    assert.deepEqual(timeInWords(20, 0), ['eight', "o'clock"]);
    assert.deepEqual(timeInWords(9, 5), ['nine', 'oh five']);
    assert.deepEqual(timeInWords(9, 10), ['nine', 'ten']);
    assert.deepEqual(timeInWords(9, 19), ['nine', 'nineteen']);
    assert.deepEqual(timeInWords(9, 20), ['nine', 'twenty']);
    assert.deepEqual(timeInWords(20, 42), ['eight', 'forty-two']);
    assert.deepEqual(timeInWords(9, 59), ['nine', 'fifty-nine']);
});

test('every minute of the day has words', () => {
    for (let hour = 0; hour < 24; hour++) {
        for (let minute = 0; minute < 60; minute++) {
            const [hours, minutes] = timeInWords(hour, minute);
            assert.ok(hours && minutes && !minutes.includes('undefined'), `${hour}:${minute}`);
        }
    }
});

test('the part of the day changes at 5, 12, 17 and 21', () => {
    const parts = Array.from({length: 24}, (_, hour) => partOfDay(hour));
    assert.deepEqual(parts.slice(0, 5), Array(5).fill('night'));
    assert.deepEqual(parts.slice(5, 12), Array(7).fill('morning'));
    assert.deepEqual(parts.slice(12, 17), Array(5).fill('afternoon'));
    assert.deepEqual(parts.slice(17, 21), Array(4).fill('evening'));
    assert.deepEqual(parts.slice(21), Array(3).fill('night'));
});
