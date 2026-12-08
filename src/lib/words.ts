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

/** The part of the day: 'morning' from 5:00, 'afternoon' from 12:00, 'evening' from 17:00, 'night' from 21:00. */
export function partOfDay(hour: number): string {
    if (hour >= 5 && hour < 12)
        return 'morning';
    if (hour >= 12 && hour < 17)
        return 'afternoon';
    return hour >= 17 && hour < 21 ? 'evening' : 'night';
}
