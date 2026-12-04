/**
 * @import {Extension, LanguageSchema, OnMessage} from 'bcp-47'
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
 *   passed to `bcp-47` as `options.onmessage`.
 */

import {parse, stringify} from 'bcp-47'
import {extendedFilter} from 'bcp-47-match'
import {legacy} from './legacy.js'
import {matches} from './matches.js'
import {fields} from './fields.js'
import {many} from './many.js'
import {likely} from './likely.js'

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
  // 1. Parse.
  let schema = parse(tag, {
    forgiving: settings.forgiving,
    normalize: false,
    onmessage: settings.onmessage
  })

  // Replace legacy tags (`cel-gaulish` -> `xtg`).
  if (schema && (schema.type === 'irregular' || schema.type === 'regular')) {
    schema = parse(legacy[schema.value])
  }

  if (!schema || schema.type !== 'language') {
    return stringify(schema)
  }

  let value = stringify(schema)
  /** @type {string} */
  let previous

  // Replace until done: `sgn-076` -> `sgn-BR` -> `bzs`.
  do {
    previous = value
    let index = -1

    // 2. Do fancy, expensive replaces (`ha-Latn-GH` -> `ha-GH`).
    while (++index < matches.length) {
      let {from} = matches[index]

      if (from.slice(0, 4) === 'und-') {
        from = schema.language + from.slice(3)
      }

      if (extendedFilter(value, from).length > 0) {
        replace(schema, from, matches[index].to)
      }
    }

    // 3. Do basic field replaces (`en-840` -> `en-US`).
    index = -1

    while (++index < fields.length) {
      if (remove(schema, fields[index].from.field, fields[index].from.value)) {
        add(schema, fields[index].to.field, fields[index].to.value)
      }
    }

    // Replace a region that was split with the likely one if it is among the
    // replacements, or with the first one (`und-062` -> `und-034`).
    if (schema.region && Object.hasOwn(many.region, schema.region)) {
      const replacements = many.region[schema.region]
      const {region} = parseLanguage(
        addLikelySubtags(
          parseLanguage(
            schema.script
              ? schema.language + '-' + schema.script
              : schema.language
          )
        )
      )
      schema.region =
        region && replacements.includes(region) ? region : replacements[0]
    }

    value = stringify(schema)
  } while (value !== previous)

  // 4. Minimize.
  removeLikelySubtags(schema)

  // 5. Sort variants, and sort extensions on singleton.
  schema.variants.sort()
  schema.extensions.sort(compareSingleton)

  return stringify(schema)
}

/**
 * Parse a language tag from the data.
 *
 * @param {string} tag
 *   BCP 47 language tag.
 * @returns {LanguageSchema}
 *   Schema.
 */
function parseLanguage(tag) {
  return /** @type {LanguageSchema} */ (parse(tag))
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
  const rule = parse(from, {normalize: false})
  /** @type {LanguageSchema} */
  let left

  if (rule?.type === 'regular') {
    const [language, variant] = rule.value.split('-', 2)
    left = parseLanguage(language)
    left.variants.push(variant)
  } else {
    left = parseLanguage(from)
  }

  const right = parseLanguage(to)
  /** @type {Array<string>} */
  const removed = []
  const lang = left.language
  /** @type {keyof LanguageSchema} */
  let key

  // Remove values from `from`:
  for (key in left) {
    if (key !== 'type' && Object.hasOwn(left, key)) {
      const value = left[key]
      if (value && remove(schema, key, value)) {
        removed.push(key)
      }
    }
  }

  // Add values from `to`:
  for (key in right) {
    if (key !== 'type' && Object.hasOwn(right, key)) {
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
 * @param {Array<Extension> | Array<string> | string} value
 *   Value or values to remove.
 * @returns {boolean}
 *   Whether something was removed.
 */
function remove(object, key, value) {
  let removed = false
  /** @type {Array<Extension> | Array<string> | string | undefined} */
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
 * @param {Array<Extension> | Array<string> | string} value
 *   Value or values to add.
 * @returns {undefined}
 *   Nothing.
 */
function add(object, key, value) {
  /** @type {Array<Extension> | Array<string> | string | undefined} */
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
