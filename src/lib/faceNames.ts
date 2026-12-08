// Clock face names, shared with the preferences. No GNOME imports.

export type FaceName = 'classic' | 'mixed' | 'outline' | 'words' | 'analog' | 'bold';

/** Faces that show digits, and so follow the time format and stacking. */
export const DIGIT_FACES: readonly FaceName[] = ['classic', 'mixed', 'outline'];
