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

// how mobx-state-tree 7 types a compose: one mapped type over both models
type Compose<A, B> = {
  [K in keyof (A & B)]: K extends keyof B
    ? B[K]
    : K extends keyof A
      ? A[K]
      : never
}

const base = model({
  /**
   * #property
   * a short toolbar, in the base
   * @deprecated only in the base
   */
  embedded: false,
  /** the base's own */
  zoom: optional(0, 1),
  /**
   * shown in the header
   * @deprecated use title
   */
  label: '',
})

// a model a package publishes: its .d.ts declares members as signatures
declare const published: {
  /**
   * #property
   * id of any view
   */
  id: string
}

const composed = model({
  /** id of this view */
  id: '',
  /**
   * #property
   * a short toolbar, in the view
   */
  embedded: true,
  label: 'view',
})

export type Composed = Compose<
  Compose<typeof published, typeof base>,
  typeof composed
>

export type Restated = typeof base & { zoom: number }

export interface Spec {
  /** a highlight as "start-end" or a number */
  highlights?: (string | number)[]
  query?: string
}
