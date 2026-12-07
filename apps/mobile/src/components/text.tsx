import { Text as RNText, type TextProps } from "react-native"

const FACE = {
  light: "font-sans-light",
  regular: "font-sans",
  medium: "font-sans-medium",
  semibold: "font-sans-semibold",
} as const

/** Text in Urbanist. React Native text doesn't inherit a font, so every label goes through this. */
export function Text({ weight = "regular", className = "", ...props }: TextProps & { weight?: keyof typeof FACE }) {
  return <RNText className={`${FACE[weight]} ${className}`} {...props} />
}
