/**
 * @import {Element} from 'xast'
 */

/**
 * @typedef AddOrRemove
 *   Field and value.
 * @property {string} field
 *   Field (such as `region`).
 * @property {string} value
 *   Value.
 */

/**
 * @typedef FieldChange
 *   Change of a field.
 * @property {AddOrRemove} from
 *   Field and value to remove.
 * @property {AddOrRemove} to
 *   Field and value to add.
 */

/**
 * @typedef LikelySubtagsData
 *   Data in `cldr-core/supplemental/likelySubtags.json`.
 * @property {LikelySubtagsSupplemental} supplemental
 *   Likely subtags and version info.
 */

/**
 * @typedef LikelySubtagsSupplemental
 *   Likely subtags and version info.
 * @property {Record<string, string>} likelySubtags
 *   Map of tags to their likely tags.
 * @property {LikelySubtagsVersion} version
 *   Version info.
 */

/**
 * @typedef LikelySubtagsVersion
 *   Version in `cldr-core/supplemental/likelySubtags.json`.
 * @property {string} _cldrVersion
 *   CLDR version (such as `'49'`).
 */

/**
 * @typedef TagChange
 *   Change of a tag.
 * @property {string} from
 *   Tag to match.
 * @property {string} to
 *   Tag to replace with.
 */

import fs from 'node:fs/promises'
import {fromXml} from 'xast-util-from-xml'
import {visit} from 'unist-util-visit'
import {parse, stringify} from 'bcp-47'

/** @type {LikelySubtagsData} */
const data = JSON.parse(
  String(
    await fs.readFile(
      new URL(
        'node_modules/cldr-core/supplemental/likelySubtags.json',
        import.meta.url
      )
    )
  )
)

const {likelySubtags, version} = data.supplemental

/** @type {Record<string, string>} */
const likely = {}
/** @type {string} */
let key

for (key in likelySubtags) {
  if (Object.hasOwn(likelySubtags, key)) {
    likely[stringify(parse(key))] = stringify(parse(likelySubtags[key]))
  }
}

await fs.writeFile(
  new URL('lib/likely.js', import.meta.url),
  [
    '/**',
    ' * @type {Record<string, string>}',
    ' */',
    'export const likely = ' + JSON.stringify(likely, null, 2),
    ''
  ].join('\n')
)

const text = await fetchCldr('common/supplemental/supplementalMetadata.xml')

await fs.mkdir(new URL('test/', import.meta.url), {recursive: true})
await fs.writeFile(
  new URL('test/locale-canonicalization.txt', import.meta.url),
  await fetchCldr(
    'common/testData/localeIdentifiers/localeCanonicalization.txt'
  )
)

/** @type {Array<FieldChange>} */
const fields = []
/** @type {Record<string, string>} */
const legacy = {}
/** @type {Record<string, Record<string, Array<string>>>} */
const many = {}
/** @type {Array<TagChange>} */
const match = []
const suffix = 'Alias'
let seenHeploc = false
const ignore = new Set([
  // Subdivisions (ISO 3166-2) are not used in BCP 47 tags.
  'subdivision',
  // Timezones.
  'zone'
])

visit(fromXml(text), 'element', onelement)

await fs.writeFile(
  new URL('lib/fields.js', import.meta.url),
  [
    '/**',
    " * @typedef {'language' | 'region' | 'script' | 'variants'} Field",
    ' *   Field.',
    ' *',
    ' * @typedef AddOrRemove',
    ' *   Field and value.',
    ' * @property {Field} field',
    ' *   Field.',
    ' * @property {string} value',
    ' *   Value.',
    ' *',
    ' * @typedef FieldChange',
    ' *   Change of a field.',
    ' * @property {AddOrRemove} from',
    ' *   Field and value to remove.',
    ' * @property {AddOrRemove} to',
    ' *   Field and value to add.',
    ' */',
    '',
    '/**',
    ' * @type {Array<FieldChange>}',
    ' */',
    'export const fields = ' + JSON.stringify(fields, null, 2),
    ''
  ].join('\n')
)

await fs.writeFile(
  new URL('lib/many.js', import.meta.url),
  [
    '/**',
    ' * @type {{region: Record<string, Array<string>>}}',
    ' */',
    'export const many = ' + JSON.stringify(many, null, 2),
    ''
  ].join('\n')
)

await fs.writeFile(
  new URL('lib/legacy.js', import.meta.url),
  [
    '/**',
    " * @import {Irregular, Regular} from 'bcp-47'",
    ' */',
    '',
    '/**',
    ' * @type {Record<Irregular | Regular, string>}',
    ' */',
    'export const legacy = ' + JSON.stringify(legacy, undefined, 2),
    ''
  ].join('\n')
)

await fs.writeFile(
  new URL('lib/matches.js', import.meta.url),
  [
    '/**',
    ' * @typedef TagChange',
    ' *   Change of a tag.',
    ' * @property {string} from',
    ' *   Tag to match.',
    ' * @property {string} to',
    ' *   Tag to replace with.',
    ' */',
    '',
    '/**',
    ' * @type {Array<TagChange>}',
    ' */',
    'export const matches = ' + JSON.stringify(match, null, 2),
    ''
  ].join('\n')
)

/**
 * Handle an element.
 *
 * @param {Element} node
 *   Element.
 * @returns {undefined}
 *   Nothing.
 */
/* eslint-disable-next-line complexity */
function onelement(node) {
  let {name} = node
  const attributes = node.attributes || {}
  const pos = name.indexOf(suffix)

  if (pos === -1) {
    return
  }

  name = name.slice(0, pos)

  if (name === 'territory') {
    name = 'region'
  }

  if (name === 'variant') {
    name = 'variants'
  }

  if (ignore.has(name)) {
    return
  }

  const allFrom = clean(attributes.type)
  const allTo = clean(attributes.replacement)
  /** @type {string} */
  let from
  /** @type {string} */
  let to

  if (allFrom.length === 1) {
    from = allFrom[0]
  } else {
    throw new Error('Cannot map from many: ' + allFrom)
  }

  if (allTo.length === 1) {
    to = allTo[0]
  } else {
    if (!many[name]) {
      many[name] = {}
    }

    many[name][from.toUpperCase()] = allTo.map((d) => d.toUpperCase())
    return
  }

  if (name === 'region' && from.length === 3 && Number.isNaN(Number(from))) {
    console.log(
      'ISO 3166-1 alpha 3 codes cannot be represented in BCP 47: %s',
      from
    )
    return
  }

  if (name === 'language') {
    const schema = parse(from, {normalize: false})

    if (schema && (schema.type === 'irregular' || schema.type === 'regular')) {
      // Whole legacy tags (`cel-gaulish` -> `xtg`).
      legacy[schema.value] = stringify(parse(to))

      // Regular legacy tags that are a language and a variant are also rules
      // for tags with more subtags (`zh-hakka` -> `hak`).
      if (
        schema.type === 'regular' &&
        schema.value.split('-', 2)[1].length > 4
      ) {
        match.push({from: schema.value, to: stringify(parse(to))})
      }

      return
    }

    match.push({from: stringify(schema), to: stringify(parse(to))})
  } else if (name === 'variants') {
    if (from === 'aaland' && to === 'ax') {
      fields.push({
        from: {field: name, value: from},
        to: {field: 'region', value: cased('region', to)}
      })
    } else if (from === 'heploc' && to === 'alalc97') {
      if (seenHeploc) {
        console.warn('Ignoring double heploc alias')
        return
      }

      seenHeploc = true
      fields.push({
        from: {field: name, value: from},
        to: {field: name, value: to}
      })
    } else if (from === 'polytoni' && to === 'polyton') {
      fields.push({
        from: {field: name, value: from},
        to: {field: name, value: to}
      })
    } else if (
      (from === 'arevela' && to === 'hy') ||
      (from === 'arevmda' && to === 'hyw')
    ) {
      fields.push({
        from: {field: name, value: from},
        to: {field: 'language', value: to}
      })
    } else {
      console.warn('Ignoring unknown variant alias', from, to)
    }
  } else {
    fields.push({
      from: {field: name, value: cased(name, from)},
      to: {field: name, value: cased(name, to)}
    })
  }
}

/**
 * Turn a subtag into its canonical casing.
 *
 * @param {string} field
 *   Field of the subtag.
 * @param {string} value
 *   Lowercase subtag.
 * @returns {string}
 *   Subtag in canonical casing.
 */
function cased(field, value) {
  if (field === 'region') return value.toUpperCase()
  if (field === 'script') return value.charAt(0).toUpperCase() + value.slice(1)
  return value
}

/**
 * Fetch a file from the CLDR release that `cldr-core` is from.
 *
 * @param {string} path
 *   Path in the CLDR repository.
 * @returns {Promise<string>}
 *   File.
 */
async function fetchCldr(path) {
  // `49` -> `release-49`, `48.1` -> `release-48-1`.
  const endpoint =
    'https://raw.githubusercontent.com/unicode-org/cldr/release-' +
    version._cldrVersion.replaceAll('.', '-') +
    '/' +
    path
  const response = await fetch(endpoint)

  if (!response.ok) {
    throw new Error('Cannot fetch `' + endpoint + '`: ' + response.status)
  }

  return response.text()
}

/**
 * Turn a space-separated list of CLDR identifiers into BCP 47 subtags.
 *
 * @param {string|null|undefined} value
 *   Value.
 * @returns {Array<string>}
 *   Subtags.
 */
function clean(value) {
  return String(value || '')
    .toLowerCase()
    .replaceAll('_', '-')
    .replaceAll(/\s+/g, ' ')
    .trim()
    .split(' ')
}
