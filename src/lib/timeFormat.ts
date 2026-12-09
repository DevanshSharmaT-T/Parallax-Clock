// Time text shared by the faces. No GNOME imports, so tests can run it under Node.

export interface ClockTime {
    /** 0 to 23, whatever the time format. */
    hour: number;
    minute: number;
    use24h: boolean;
}

/** The hour as the time format shows it: 0 to 23, or 1 to 12. */
export function displayHour({hour, use24h}: ClockTime): number {
    return use24h ? hour : hour % 12 || 12;
}

export function pad(value: number): string {
    return `${value}`.padStart(2, '0');
}

/** The time on one line: 20:42 on a 24-hour clock, 8:42 on a 12-hour one. */
export function timeText(time: ClockTime, padHour = time.use24h): string {
    const hour = displayHour(time);
    return `${padHour ? pad(hour) : hour}:${pad(time.minute)}`;
}

/** The digits as rows: hours above minutes when stacked, else the time on one line. */
export function digitRows(time: ClockTime, stacked: boolean): string[] {
    return stacked ? [pad(displayHour(time)), pad(time.minute)] : [timeText(time)];
}

/** 'AM' or 'PM' on a 12-hour clock; empty on a 24-hour one. */
export function meridiem({hour, use24h}: ClockTime): string {
    return use24h ? '' : hour < 12 ? 'AM' : 'PM';
}

/** Something with GLib.DateTime's format(). */
interface Formattable {
    format(pattern: string): string | null;
}

/** The date in the chosen pattern, or in the face's own when none is chosen. */
export function formatDate(now: Formattable, pattern: string, facePattern: string): string {
    return now.format(pattern || facePattern) ?? '';
}
