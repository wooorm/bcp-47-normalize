/**
 * @import {
 *   Extension,
 *   LanguageSchema,
 *   Message as Bcp47Message
 * } from 'bcp-47'
 */

/**
 * @typedef DeprecatedRegionMessage
 *   Message about a deprecated region that cannot be replaced automatically,
 *   because it was split into multiple regions.
 * @property {string} actual
 *   Region in the tag, such as `AN`.
 * @property {Array<string>} expected
 *   Regions to choose from, such as `CW`, `SX`, and `BQ`.
 * @property {false} fatal
 *   Whether the tag could not be normalized (never).
 * @property {[start: number, end: number]} range
 *   Offsets of the region in the tag
 *   (0-indexed start, and the index after the end).
 * @property {string} reason
 *   Reason for the message, in English (uses markdown).
 * @property {'region-deprecated'} ruleId
 *   Category of the message.
 * @property {'bcp-47-normalize'} source
 *   Namespace of the message.
 */

/**
 * @typedef {Bcp47Message | DeprecatedRegionMessage} Message
 *   Message about a problem in a tag.
 */

/**
 * @callback OnMessage
 *   Called when a problem is found.
 * @param {Message} message
 *   Message about a problem in a tag.
 * @returns {undefined}
 *   Nothing.
 */

/**
 * @typedef Options
 *   Configuration for `bcp47Normalize`.
 * @property {boolean | null | undefined} [forgiving=false]
 *   Keep what was found before a fatal problem,
 *   instead of returning an empty string (default: `false`);
 *   passed to `bcp-47` as `options.forgiving`.
 * @property {OnMessage | null | undefined} [onmessage]
 *   Called when a problem is found (optional);
 *   passed to `bcp-47` as `options.onmessage`;
 *   additionally called for deprecated regions that cannot be replaced
 *   automatically.
 */

import {parse, stringify} from 'bcp-47'
import {extendedFilter} from 'bcp-47-match'
import {matches} from './matches.js'
import {fields} from './fields.js'
import {many} from './many.js'
import {likely} from './likely.js'

const own = {}.hasOwnProperty

/**
 * Mostly like:
 * <https://github.com/formatjs/formatjs/blob/a15e757/packages/intl-locale/index.ts#L254>
 * But doesn’t crash.
 *
 * @param {LanguageSchema} schema
 *   Schema to change.
 * @returns {string}
 *   Maximized tag.
 */
function addLikelySubtags(schema) {
  const {language, script, region} = schema
  /** @type {string|undefined} */
  let match

  if (
    script &&
    region &&
    (match = likely[stringify({language, region, script, type: 'language'})])
  ) {
    schema.script = undefined
    schema.region = undefined
  } else if (
    script &&
    (match = likely[stringify({language, script, type: 'language'})])
  ) {
    schema.script = undefined
  } else if (
    region &&
    (match = likely[stringify({language, region, type: 'language'})])
  ) {
    schema.region = undefined
  } else {
    match = likely[language]
  }

  if (match) {
    const changes = parseLanguage(match)
    schema.language = changes.language
    schema.script ||= changes.script
    schema.region ||= changes.region
    schema.variants.push(...changes.variants)
  }

  return stringify(schema)
}

/**
 * Remove likely subtags.
 *
 * @param {LanguageSchema} schema
 *   Schema to change.
 * @returns {LanguageSchema}
 *   `schema`.
 */
function removeLikelySubtags(schema) {
  addLikelySubtags(schema)

  const {language, script, region} = schema
  const maxLocale = stringify({language, region, script, type: 'language'})

  if (maxLocale === addLikelySubtags(parseLanguage(language))) {
    schema.script = undefined
    schema.region = undefined
  } else if (
    region &&
    maxLocale === addLikelySubtags(parseLanguage(language + '-' + region))
  ) {
    schema.script = undefined
  } else if (
    script &&
    maxLocale === addLikelySubtags(parseLanguage(language + '-' + script))
  ) {
    schema.region = undefined
  }

  return schema
}

/**
 * Normalize the given BCP 47 tag according to Unicode CLDR suggestions.
 *
 * @param {string} tag
 *   BCP 47 tag.
 * @param {Options | null | undefined} [options]
 *   Configuration (optional).
 * @returns {string}
 *   Normal, canonical, and pretty BCP 47 tag.
 */
export function bcp47Normalize(tag, options) {
  const settings = options || {}
  const input = String(tag || '').toLowerCase()
  // 1. Parse and normalize legacy tags (`sgn-be-fr` -> `sfb`).
  const schema = parse(input, {
    forgiving: settings.forgiving,
    onmessage: settings.onmessage
  })

  if (!schema || schema.type !== 'language') {
    return stringify(schema)
  }

  if (schema.script) schema.script = schema.script.toLowerCase()
  if (schema.region) schema.region = schema.region.toLowerCase()

  const value = stringify(schema)
  let index = -1

  // 2. Do fancy, expensive replaces (`ha-latn-gh` -> `ha-gh`).
  while (++index < matches.length) {
    let {from} = matches[index]

    if (from.slice(0, 4) === 'und-') {
      from = schema.language + from.slice(3)
    }

    if (extendedFilter(value, from).length > 0) {
      replace(schema, from, matches[index].to)
    }
  }

  // 3. Do basic field replaces (`en-840` -> `en-us`).
  index = -1

  while (++index < fields.length) {
    if (remove(schema, fields[index].from.field, fields[index].from.value)) {
      add(schema, fields[index].to.field, fields[index].to.value)
    }
  }

  // 4. Minimize.
  removeLikelySubtags(schema)

  // 5. Sort variants, and sort extensions on singleton.
  schema.variants.sort()
  schema.extensions.sort(compareSingleton)

  // 6. Warn if a region should be updated but has multiple choices.
  if (
    settings.onmessage &&
    schema.region &&
    own.call(many.region, schema.region)
  ) {
    const expected = many.region[schema.region]
    const subtags = input.split('-')
    const start =
      subtags.slice(0, subtags.indexOf(schema.region, 1)).join('-').length + 1
    const end = start + schema.region.length
    const actual = input.slice(start, end)

    settings.onmessage({
      actual,
      expected,
      fatal: false,
      range: [start, end],
      reason:
        'Unexpected deprecated region `' +
        actual +
        '`, expected one of `' +
        expected.join('`, `') +
        '`',
      ruleId: 'region-deprecated',
      source: 'bcp-47-normalize'
    })
  }

  // 7. Add proper casing back.
  // Format script (ISO 15924) as titlecase (example: `Latn`):
  if (schema.script) {
    schema.script =
      schema.script.charAt(0).toUpperCase() + schema.script.slice(1)
  }

  // Format region (ISO 3166) as uppercase (note: this doesn’t affect numeric
  // codes, which is fine):
  if (schema.region) {
    schema.region = schema.region.toUpperCase()
  }

  return stringify(schema)
}

/**
 * Parse a language tag from the data, in lowercase.
 *
 * @param {string} tag
 *   BCP 47 language tag.
 * @returns {LanguageSchema}
 *   Schema.
 */
function parseLanguage(tag) {
  const schema = /** @type {LanguageSchema} */ (parse(tag))
  if (schema.script) schema.script = schema.script.toLowerCase()
  if (schema.region) schema.region = schema.region.toLowerCase()
  return schema
}

/**
 * Replace `from` with `to` in `schema`.
 *
 * @param {LanguageSchema} schema
 *   Schema to change.
 * @param {string} from
 *   Tag to remove.
 * @param {string} to
 *   Tag to add.
 * @returns {undefined}
 *   Nothing.
 */
function replace(schema, from, to) {
  const left = parseLanguage(from)
  const right = parseLanguage(to)
  /** @type {Array<string>} */
  const removed = []
  const lang = left.language
  /** @type {keyof LanguageSchema} */
  let key

  // Remove values from `from`:
  for (key in left) {
    if (key !== 'type' && own.call(left, key)) {
      const value = left[key]
      if (value && remove(schema, key, value)) {
        removed.push(key)
      }
    }
  }

  // Add values from `to`:
  for (key in right) {
    if (key !== 'type' && own.call(right, key)) {
      const value = right[key]
      // Only add values that are defined on `to`,
      // and that were either removed by `from` or are currently empty.
      if (value && (removed.includes(key) || !schema[key])) {
        add(schema, key, key === 'language' && value === 'und' ? lang : value)
      }
    }
  }
}

/**
 * Remove `value` from `key` in `object`.
 *
 * @param {LanguageSchema} object
 *   Schema to change.
 * @param {keyof LanguageSchema} key
 *   Field.
 * @param {string|Array<string>|Array<Extension>} value
 *   Value or values to remove.
 * @returns {boolean}
 *   Whether something was removed.
 */
function remove(object, key, value) {
  let removed = false
  /** @type {string|Array<string>|Array<Extension>|undefined} */
  let result

  if (value) {
    const current = object[key]
    result = current

    if (Array.isArray(current)) {
      result = []
      let index = -1

      while (++index < current.length) {
        const item = current[index]

        // @ts-expect-error: TS can’t handle the two lists.
        if (value.includes(item)) {
          removed = true
        } else {
          // @ts-expect-error: TS can’t handle the two lists.
          result.push(item)
        }
      }
    } else if (current === value) {
      result = undefined
      removed = true
    }

    // @ts-expect-error: Assume the value matches.
    object[key] = result
  }

  return removed
}

/**
 * Add `value` to `key` in `object`.
 *
 * @param {LanguageSchema} object
 *   Schema to change.
 * @param {keyof LanguageSchema} key
 *   Field.
 * @param {string|Array<string>|Array<Extension>} value
 *   Value or values to add.
 * @returns {undefined}
 *   Nothing.
 */
function add(object, key, value) {
  /** @type {string|Array<string>|Array<Extension>|undefined} */
  const current = object[key]

  if (Array.isArray(current)) {
    const list = Array.isArray(value) ? value : [value]
    /** @type {number} */
    let index = -1

    while (++index < list.length) {
      const item = list[index]

      // @ts-expect-error: TS can’t handle the two lists.
      if (!current.includes(item)) {
        // @ts-expect-error: TS can’t handle the two lists.
        current.push(item)
      }
    }
  } else {
    // @ts-expect-error: Assume the value matches.
    object[key] = value
  }
}

/**
 * Compare extensions on their singleton.
 *
 * @param {Extension} left
 *   Extension.
 * @param {Extension} right
 *   Other extension.
 * @returns {number}
 *   Order.
 */
function compareSingleton(left, right) {
  if (left.singleton > right.singleton) {
    return 1
  }

  if (left.singleton < right.singleton) {
    return -1
  }

  // It is invalid to have more than one extension with the same singleton so
  // we should never reach this code.
  return 0
}
