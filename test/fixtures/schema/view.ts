function optional<T>(type: T, _fallback: T) {
  return type
}

function model<T>(props: T) {
  return props
}

/** where a highlight sits */
export interface Highlight {
  /** first column, 1-based */
  start: number
  end: number
  mark?: 'band' | 'bracket'
}

const props = model({
  /** height of the view, px */
  height: optional(0, 550),
  /** whether the legend shows */
  showLegend: true,
  name: '',
})

export interface View {
  /** labeled highlights */
  highlights?: Highlight[]
  fields?: Record<string, number>
  onClick?: () => void
  title: string
}

export type Props = typeof props

export interface Spec {
  /** a highlight as "start-end" or a number */
  highlights?: (string | number)[]
  query?: string
}
