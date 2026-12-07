import type { ReactNode } from "react"
import Svg, { Circle, Path, Rect } from "react-native-svg"

import tokens from "../../tokens"

type IconProps = { size?: number; color?: string }

// The web app's line icons (apps/web/components/app/icons.tsx): 24px grid, 1.8 stroke, round ends.
function Icon({ size = 18, color = tokens.ink, children }: IconProps & { children: ReactNode }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      {children}
    </Svg>
  )
}

export const MicIcon = (p: IconProps) => (
  <Icon {...p}>
    <Rect x="9" y="2" width="6" height="12" rx="3" />
    <Path d="M5 10a7 7 0 0 0 14 0M12 17v5" />
  </Icon>
)
export const EyeIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
    <Circle cx="12" cy="12" r="3" />
  </Icon>
)
export const EyeOffIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M3 3l18 18M10.6 5.1A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.2M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7c1.9 0 3.5-.6 4.9-1.4M9.9 9.9a3 3 0 0 0 4.2 4.2" />
  </Icon>
)
export const BackIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M15 18l-6-6 6-6" />
  </Icon>
)
