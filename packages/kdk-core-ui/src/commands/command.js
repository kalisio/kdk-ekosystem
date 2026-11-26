import { assert, is, conform, optional } from '@kalisio/common-core/predicates'

const COMMAND_OPTIONS_SCHEMA = {
  execute: optional(is.function),
  canExecute: optional(is.function)
}

export class Command {
  constructor (options = {}) {
    assert.that(
      options,
      v => conform.schema(v, COMMAND_OPTIONS_SCHEMA),
      'options must be a valid command options object'
    )
    const {
      execute,
      canExecute
    } = options
    if (execute !== undefined) this.execute = execute
    if (canExecute !== undefined) this.canExecute = canExecute
  }

  canExecute (params, context) {
    return true
  }

  async execute (params, context) {
    throw new Error('Command.execute() must be implemented')
  }
}
