import type { ReactNode } from "react"
import { View, type ViewStyle } from "react-native"
import Svg, { Path } from "react-native-svg"

import tokens from "../../tokens"

export type Corner = "tl" | "tr" | "br" | "bl"

// Where each corner's block sits, its padding and rounded inner corner, and its two fillets: where each sits and
// which way its curve faces (the web's radial-gradient centres, as flips of one shape).
const corners = (r: number, g: number): Record<Corner, { box: ViewStyle; fillets: [ViewStyle, string][] }> => {
  const flip = { tr: "", tl: `translate(${r} 0) scale(-1 1)`, br: `translate(0 ${r}) scale(1 -1)`, bl: `translate(${r} ${r}) scale(-1 -1)` }
  return {
    tl: { box: { top: 0, left: 0, borderBottomRightRadius: r, paddingRight: g, paddingBottom: g }, fillets: [[{ top: 0, right: -r }, flip.tl], [{ left: 0, bottom: -r }, flip.tl]] },
    tr: { box: { top: 0, right: 0, borderBottomLeftRadius: r, paddingLeft: g, paddingBottom: g }, fillets: [[{ top: 0, left: -r }, flip.tr], [{ right: 0, bottom: -r }, flip.tr]] },
    br: { box: { bottom: 0, right: 0, borderTopLeftRadius: r, paddingLeft: g, paddingTop: g }, fillets: [[{ right: 0, top: -r }, flip.br], [{ bottom: 0, left: -r }, flip.br]] },
    bl: { box: { bottom: 0, left: 0, borderTopRightRadius: r, paddingRight: g, paddingTop: g }, fillets: [[{ left: 0, top: -r }, flip.bl], [{ bottom: 0, right: -r }, flip.bl]] },
  }
}

/** A cut-out in a panel's corner, in the colour of what sits behind the panel, holding controls. */
export function Notch({ corner, r = 32, gap = 8, bg = tokens.canvas, children }: { corner: Corner; r?: number; gap?: number; bg?: string; children: ReactNode }) {
  const { box, fillets } = corners(r, gap)[corner]
  return (
    <View style={[{ position: "absolute", backgroundColor: bg, zIndex: 5 }, box]}>
      {children}
      {fillets.map(([pos, transform], i) => (
        <Svg key={i} width={r} height={r} pointerEvents="none" style={[{ position: "absolute" }, pos]}>
          {/* The square outside a quarter circle centred on its bottom-left corner. */}
          <Path d={`M0 0H${r}V${r}A${r} ${r} 0 0 0 0 0Z`} fill={bg} transform={transform} />
        </Svg>
      ))}
    </View>
  )
}
