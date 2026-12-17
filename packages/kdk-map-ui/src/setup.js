import { assert, is } from '@kalisio/common-core/predicates'
import { setup as setupGeospatial } from '@kalisio/common-geospatial/setup'
import { setup as setupKdkCore } from '@kalisio/kdk-core-ui/setup'

export async function setup (options = {}) {
  assert.that(options, is.plainObject, 'options must be a plain object')
  const { geospatial, ...coreOptions } = options
  assert.that(geospatial, value => value === undefined || is.plainObject(value), 'geospatial must be a plain object')
  // kdk-core-ui sets up the shared services the geospatial setup relies on
  const i18n = await setupKdkCore(coreOptions)
  setupGeospatial(geospatial)
  return i18n
}
