// The time in English words. No GNOME imports, so tests can run it under Node.

const ONES = [
    '', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
    'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen',
];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty'];

/**
 * The time as spoken on a 12-hour clock, one line for the hour and one for
 * the minutes: 20:42 is ['eight', 'forty-two'], 9:05 is ['nine', 'oh five'].
 */
export function timeInWords(hour: number, minute: number): [string, string] {
    return [ONES[hour % 12 || 12], minuteWords(minute)];
}

function minuteWords(minute: number): string {
    if (minute === 0)
        return "o'clock";
    if (minute < 10)
        return `oh ${ONES[minute]}`;
    if (minute < 20)
        return ONES[minute];
    const ones = minute % 10;
    return ones ? `${TENS[Math.floor(minute / 10)]}-${ONES[ones]}` : TENS[minute / 10];
}
