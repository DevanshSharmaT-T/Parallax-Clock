// Clock face names, shared with the preferences. No GNOME imports.

export type FaceName = 'classic' | 'mixed' | 'outline' | 'words' | 'analog' | 'bold' | 'twotone' | 'poster' | 'script' | 'tech' | 'split' | 'info';

/** Faces that can stack the hours above the minutes. */
export const STACKABLE_FACES: readonly FaceName[] = ['classic', 'mixed', 'outline'];

/** Faces without digits, which ignore the time format. */
export const DIGITLESS_FACES: readonly FaceName[] = ['words', 'analog'];

/** Faces that fade the time towards its bottom. */
export const FADING_FACES: readonly FaceName[] = ['bold', 'poster'];
