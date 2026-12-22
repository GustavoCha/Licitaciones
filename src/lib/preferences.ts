/**
 * Preferencias de interfaz guardadas en cookie para que el servidor las respete desde el primer
 * render (sin parpadeo). No identifican a nadie ni se usan para seguimiento.
 */
export const AGENDA_COOKIE = "lf-agenda";
export const AGENDA_HIDDEN = "oculta";
/** Un año. */
export const PREFERENCE_MAX_AGE = 60 * 60 * 24 * 365;
