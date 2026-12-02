import { assert, is } from '@kalisio/common-core/predicates'
import { Store } from '@kalisio/kdk-core-ui'

export class Layer {
  constructor (id) {
    this.id = id
    this.path = Layer.getPath(id)
  }

  static getPath (id) {
    assert.that(id, is.safePropertyName, 'id must be a valid layer identifier')
    return /^[\w-]+$/.test(id)
      ? `layers.${id}`
      : `layers[${JSON.stringify(id)}]`
  }

  get state () {
    return Store.get(this.path)
  }

  get (path) {
    return Store.get(`${this.path}.${path}`)
  }

  set (path, value) {
    Store.set(`${this.path}.${path}`, value)
  }

  // Metadata

  get name () {
    return this.get('name')
  }

  get scope () {
    return this.get('scope')
  }

  get label () {
    return this.get('label')
  }

  setLabel (locale, value) {
    this.setTranslation(this.label, locale, value)
  }

  get description () {
    return this.get('description')
  }

  setDescription (locale, value) {
    this.setTranslation(this.description, locale, value)
  }

  get i18n () {
    return this.get('i18n') ?? {}
  }

  setTranslation (key, locale, value) {
    assert.that(key, is.nonEmptyString, 'Missing translation key')
    this.set(`i18n.${locale}.${key}`, value)
  }

  get tags () {
    return this.get('tags') ?? []
  }

  setTags (tags) {
    this.set('tags', tags)
  }

  get attributions () {
    return this.get('attributions') ?? []
  }

  setAttributions (attributions) {
    this.set('attributions', attributions)
  }

  get bounds () {
    return this.get('bounds')
  }

  setBounds (bounds) {
    this.set('bounds', bounds)
  }

  // Source

  get source () {
    return this.get('source')
  }

  setSource (source) {
    this.set('source', source)
  }

  get variables () {
    return this.get('source.variables') ?? []
  }

  // Representation

  get representation () {
    return this.get('representation')
  }

  setRepresentation (representation) {
    this.set('representation', representation)
  }

  get variants () {
    return this.get('representation.variants') ?? {}
  }

  getVariant (id) {
    assert.that(id, is.safePropertyName, 'id must be a valid variant identifier')
    return this.variants[id]
  }
}
