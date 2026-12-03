import { BaseModel } from './base.ts'

const types = {
  model: (props: object) => props,
  compose: (...models: object[]) => models,
}

/**
 * #stateModel ViewModel
 * a view drawing rows
 */
export function ViewModel() {
  return types.compose(
    BaseModel(),
    types.model({
      /**
       * #property
       * height of each row, px
       */
      rowHeight: 20,
    }),
  )
}
