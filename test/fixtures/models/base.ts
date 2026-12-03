const types = {
  model: (props: object) => props,
  compose: (...models: object[]) => models,
}

/**
 * #stateModel BaseModel
 * the members every view has
 */
export function BaseModel() {
  return types.model({
    /**
     * #property
     * id of the view
     */
    id: 'view',
  })
}
