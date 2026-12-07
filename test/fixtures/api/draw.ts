/**
 * The colour every outline takes
 *
 * @category Drawing
 */
export const INK = '#000'

/**
 * Draws a graph's
 * shapes
 *
 * @category Drawing
 */
export const draw = (shapes: string[], scale: number) => shapes.length * scale

export interface Layout {
  /** What to draw */
  shapes: string[]
  /**
   * The box round everything drawn
   *
   * Measured after padding
   */
  bounds: number[]
  undocumented: number
}
