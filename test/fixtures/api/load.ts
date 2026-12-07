/**
 * A graph read from text
 *
 * A note for whoever works on it, left off the page
 *
 * @category Loading
 */
export function load(text: string, { strict }: { strict: boolean }) {
  return strict ? text : ''
}

/**
 * Reads graphs one at a time
 *
 * @category Loading
 */
export class Reader {
  next = 0
}

/** Not listed: no category */
export const hidden = 1
