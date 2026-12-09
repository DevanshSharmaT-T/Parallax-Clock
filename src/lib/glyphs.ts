// Digit shapes and number systems for the drawn faces. No GNOME imports, so
// tests can run it under Node.

/**
 * The lit segments of each digit on a seven-segment display: a is the top,
 * then clockwise b to f, and g the middle.
 */
export const SEGMENTS: Record<string, string> = {
    '0': 'abcdef',
    '1': 'bc',
    '2': 'abdeg',
    '3': 'abcdg',
    '4': 'bcfg',
    '5': 'acdfg',
    '6': 'acdefg',
    '7': 'abc',
    '8': 'abcdefg',
    '9': 'abcdfg',
};

/** Each digit on a 5 by 7 dot matrix, top row first; 1 is a lit dot. */
export const DOT_GLYPHS: Record<string, string[]> = {
    '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
    '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
    '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
    '3': ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
    '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
    '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
    '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
    '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
    '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
    '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
    ':': ['0', '0', '1', '0', '1', '0', '0'],
};

/** The lowest `count` bits of `value`, lowest first. */
export function bits(value: number, count: number): boolean[] {
    return Array.from({length: count}, (_, bit) => (value >> bit & 1) === 1);
}

const ROMAN: [number, string][] = [
    [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'],
    [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
];

/** `value` in Roman numerals; 0, which they lack, is N for nulla. */
export function roman(value: number): string {
    if (value === 0)
        return 'N';
    let text = '';
    for (const [amount, numeral] of ROMAN) {
        for (; value >= amount; value -= amount)
            text += numeral;
    }
    return text;
}
