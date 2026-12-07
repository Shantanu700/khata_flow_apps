import { Easing } from "react-native-reanimated"

// The web app's motion (apps/web/components/app/use-screen-morph.ts): GSAP's power3 is a quartic, power2 a cubic.
export const EASE_IN_OUT = Easing.inOut(Easing.poly(4)) // power3.inOut: things moving on screen
export const EASE_OUT = Easing.out(Easing.poly(4)) // power3.out: things arriving

/** Shapes moving and resizing into place (the tab morph's Flip). */
export const MORPH = { duration: 550, easing: EASE_IN_OUT }
/** The segmented toggle's pill. */
export const SLIDE = { duration: 400, easing: EASE_IN_OUT }
/** Blocks rising in. */
export const ENTER = { duration: 600, easing: EASE_OUT }
export const FADE = 300
/** Between blocks rising in one after another. */
export const STAGGER = 40
