import { assert, is } from '@kalisio/common-core/predicates'
import { Registry } from '@kalisio/common-core/structures'

class EngineRegistry extends Registry {
  constructor () {
    super('engines')
  }

  _validateEntry (type, factory) {
    super._validateEntry(type, factory)
    assert.that(factory, is.function, 'factory must be a function')
  }
}

export const Engines = new EngineRegistry()
