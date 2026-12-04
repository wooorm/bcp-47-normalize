/**
 * @import {Message, Options} from 'bcp-47-normalize'
 */

import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import test from 'node:test'
import {bcp47Normalize as normalize} from 'bcp-47-normalize'

test('bcp-47-normalize (basic)', async function (t) {
  await t.test('should throw without a value', async function () {
    assert.throws(function () {
      // @ts-expect-error: check that the runtime throws.
      normalize()
    }, /Unexpected `tag` `undefined`, expected `string`/)
  })

  await t.test('should not fail on an empty string', async function () {
    assert.equal(normalize(''), '')
  })

  await t.test('should normalize', async function () {
    assert.equal(normalize('en-us'), 'en')
  })

  await t.test('should fix casing', async function () {
    assert.equal(normalize('EN-CYRL-gb'), 'en-Cyrl-GB')
  })

  await t.test(
    'should return empty if the tag is invalid by default',
    async function () {
      assert.equal(normalize('en-gb-abcdefghi'), '')
    }
  )

  await t.test(
    'should ignore trailing stuff in forgiving mode',
    async function () {
      assert.equal(normalize('en-gb-abcdefghi', {forgiving: true}), 'en-GB')
    }
  )

  await t.test('should emit messages from `bcp-47`', async function () {
    /** @type {Array<Message>} */
    const messages = []

    normalize('en-aaa-bbb-ccc-ddd', {
      onmessage(message) {
        messages.push(message)
      }
    })

    assert.deepEqual(messages, [
      {
        actual: 'ddd',
        fatal: true,
        range: [15, 18],
        reason:
          'Unexpected extended language subtag `ddd`, expected at most 3 extended language subtags',
        ruleId: 'extended-language-subtags-too-many',
        source: 'bcp-47'
      }
    ])
  })

  await t.test(
    'should emit if deprecated regions can’t be fixed',
    async function () {
      /** @type {Array<Message>} */
      const messages = []

      normalize('pap-AN', {
        onmessage(message) {
          messages.push(message)
        }
      })

      assert.deepEqual(messages, [
        {
          actual: 'AN',
          expected: ['CW', 'SX', 'BQ'],
          fatal: false,
          range: [4, 6],
          reason:
            'Unexpected deprecated region `AN`, expected one of `CW`, `SX`, `BQ`',
          ruleId: 'region-deprecated',
          source: 'bcp-47-normalize'
        }
      ])
    }
  )

  await t.test(
    'should emit the range of a deprecated region',
    async function () {
      /** @type {Array<Message>} */
      const messages = []
      /** @type {Options} */
      const options = {
        onmessage(message) {
          messages.push(message)
        }
      }

      normalize('an-an', options)
      normalize('SR-Latn-YU', options)

      assert.deepEqual(
        messages.map((d) => d.range),
        [
          [3, 5],
          [8, 10]
        ]
      )
    }
  )

  await t.test(
    'should not emit if there are no deprecated regions',
    async function () {
      /** @type {Array<Message>} */
      const messages = []

      normalize('pap-cw', {
        onmessage(message) {
          messages.push(message)
        }
      })

      assert.deepEqual(messages, [])
    }
  )
})

test('bcp-47-normalize (normalize)', async function (t) {
  await t.test(
    'should normalize a deprecated regular language',
    async function () {
      assert.equal(normalize('art-lojban'), 'jbo')
    }
  )

  await t.test(
    'should normalize a deprecated irregular language',
    async function () {
      assert.equal(normalize('i-klingon'), 'tlh')
    }
  )

  await t.test(
    'should normalize a deprecated language (two-letter)',
    async function () {
      assert.equal(normalize('in'), 'id')
    }
  )

  await t.test(
    'should normalize a deprecated language (three-letter)',
    async function () {
      assert.equal(normalize('krm'), 'bmf')
    }
  )

  await t.test('should normalize a deprecated variant', async function () {
    assert.equal(normalize('no-bokmal'), 'nb')
  })

  await t.test('should normalize to add a script', async function () {
    assert.equal(normalize('pa-pk'), 'pa-PK')
  })

  await t.test('should normalize to remove a script', async function () {
    assert.equal(normalize('ha-latn-gh'), 'ha-GH')
  })

  await t.test('should normalize overlong language codes', async function () {
    assert.equal(normalize('nld'), 'nl')
  })

  await t.test('should normalize macrolanguages codes', async function () {
    assert.equal(normalize('aju'), 'jrb')
  })

  await t.test('should normalize bibliographic codes', async function () {
    assert.equal(normalize('alb'), 'sq')
  })

  await t.test('should normalize scripts', async function () {
    assert.equal(normalize('en-qaai'), 'en-Zinh')
  })

  await t.test('should normalize deprecated regions', async function () {
    assert.equal(normalize('en-bu'), 'en-MM')
  })

  await t.test('should normalize overlong regions', async function () {
    assert.equal(normalize('en-784'), 'en-AE')
  })

  await t.test('should normalize legacy variants (1)', async function () {
    assert.equal(normalize('sv-aaland'), 'sv-AX')
  })

  await t.test('should normalize legacy variants (2)', async function () {
    assert.equal(normalize('el-polytoni'), 'el-polyton')
  })

  await t.test('should normalize legacy variants (3)', async function () {
    assert.equal(normalize('hy-arevela'), 'hy')
  })

  await t.test('should normalize legacy variants (4)', async function () {
    assert.equal(normalize('hy-arevmda'), 'hyw')
  })

  await t.test('should not duplicate new variants (1)', async function () {
    assert.equal(normalize('el-polytoni-polyton'), 'el-polyton')
  })

  await t.test('should not duplicate new variants (2)', async function () {
    assert.equal(normalize('el-polyton-polytoni'), 'el-polyton')
  })

  await t.test('should normalize default regions', async function () {
    assert.equal(normalize('nl-nl'), 'nl')
  })

  await t.test('should canonicalize extension sequences', async function () {
    assert.equal(normalize('en-b-warble-a-warble'), 'en-a-warble-b-warble')
  })
})

test('fixtures', async function (t) {
  /** @type {Record<string, string>} */
  const fixtures = {
    afb: 'afb',
    'ar-afb': 'ar-afb',
    'art-lojban': 'jbo',
    ast: 'ast',
    'az-arab-x-aze-derbend': 'az-IR-x-aze-derbend',
    'az-latn': 'az',
    'cel-gaulish': 'cel-gaulish',
    'cmn-hans-cn': 'zh',
    'de-de-1901': 'de-1901',
    'de-de-x-goethe': 'de-x-goethe',
    'de-deva': 'de-Deva',
    'de-deva-de': 'de-Deva',
    'de-latf-de': 'de-Latf',
    'de-ch-x-phonebk': 'de-CH-x-phonebk',
    'de-de-u-co-phonebk': 'de-u-co-phonebk',
    'de-de': 'de',
    'de-qaaa': 'de-Qaaa',
    de: 'de',
    'eng-840': 'en',
    'en-840': 'en',
    'pt-pt': 'pt-PT',
    'pt-br': 'pt',
    'az-arab-ir': 'az-IR',
    'sl-cyrl-yu-rozaj-solba-1994-b-1234-a-Foobar-x-b-1234-a-Foobar':
      'sl-Cyrl-YU-1994-rozaj-solba-a-foobar-b-1234-x-b-1234-a-foobar',
    'en-gb-oed': 'en-GB-oxendict',
    'en-us-u-islamcal': 'en-u-islamcal',
    'en-us': 'en',
    'en-gb': 'en-GB',
    'en-us-x-twain': 'en-x-twain',
    'en-a-ext1-a-ext2': 'en-a-ext1-a-ext2',
    'en-a-myext-b-another': 'en-a-myext-b-another',
    'en-bu': 'en-MM',
    en: 'en',
    'es-005': 'es-005',
    'es-419': 'es-419',
    'fr-ca': 'fr-CA',
    fr: 'fr',
    hak: 'hak',
    'hy-latn-it-arevela': 'hy-Latn-IT',
    'i-ami': 'ami',
    'i-bnn': 'bnn',
    'i-default': 'i-default',
    'i-enochian': 'i-enochian',
    'i-hak': 'hak',
    'i-klingon': 'tlh',
    'i-lux': 'lb',
    'i-mingo': 'i-mingo',
    'i-navajo': 'nv',
    'i-pwn': 'pwn',
    'i-tao': 'tao',
    'i-tay': 'tay',
    'i-tsu': 'tsu',
    ja: 'ja',
    mas: 'mas',
    'no-bok': 'nb',
    'no-nyn': 'nn',
    'qaa-qaaa-qm-x-southern': 'qaa-Qaaa-QM-x-southern',
    'sgn-be-fr': 'sfb',
    'sgn-be-nl': 'vgt',
    'sgn-ch-de': 'sgg',
    'sl-it-nedis': 'sl-IT-nedis',
    'sl-nedis': 'sl-nedis',
    'sl-rozaj-biske': 'sl-biske-rozaj',
    'sl-rozaj': 'sl-rozaj',
    'sr-cyrl': 'sr',
    'sr-latn-qm': 'sr-Latn-QM',
    'sr-latn-rs': 'sr-Latn',
    'sr-latn': 'sr-Latn',
    'sr-qaaa-rs': 'sr-Qaaa',
    und: 'en',
    'und-GB': 'en-GB',
    'und-arab-cc': 'ms-CC',
    'x-whatever': 'x-whatever',
    'yue-hk': 'yue',
    'zh-cn-a-myext-x-private': 'zh-a-myext-x-private',
    'zh-hans-cn': 'zh',
    'zh-hans': 'zh',
    'zh-hant-hk': 'zh-HK',
    'zh-hant': 'zh-TW',
    'zh-cmn-hans-cn': 'zh',
    'zh-guoyu': 'zh',
    'zh-hakka': 'hak',
    'zh-min-nan': 'nan',
    'zh-min': 'zh-min',
    'zh-xiang': 'hsn',
    'zh-yue-hk': 'yue',
    'zh-yue': 'yue',
    'zh-hans-tw': 'zh-Hans-TW',
    'zh-tw': 'zh-TW'
  }
  /** @type {string} */
  let from

  for (from in fixtures) {
    if (Object.hasOwn(fixtures, from)) {
      const to = fixtures[from]

      // eslint-disable-next-line no-await-in-loop -- fixtures are checked in order.
      await t.test('`' + from + '` -> `' + to + '`', async function () {
        assert.equal(normalize(from), to)
      })
    }
  }
})

test('cldr', async function (t) {
  // Known differences from CLDR, to fix.
  const differences = new Set([
    'aaa-Adlm-062-fonipa',
    'aaa-Adlm-172-fonipa',
    'aaa-Adlm-200-fonipa',
    'aaa-Adlm-530-fonipa',
    'aaa-Adlm-532-fonipa',
    'aaa-Adlm-536-fonipa',
    'aaa-Adlm-582-fonipa',
    'aaa-Adlm-810-fonipa',
    'aaa-Adlm-830-fonipa',
    'aaa-Adlm-890-fonipa',
    'aaa-Adlm-891-fonipa',
    'aaa-Adlm-AN-fonipa',
    'aaa-Adlm-CS-fonipa',
    'aaa-Adlm-FQ-fonipa',
    'aaa-Adlm-NT-fonipa',
    'aaa-Adlm-PC-fonipa',
    'aaa-Adlm-SU-fonipa',
    'aaa-Adlm-YU-fonipa',
    'aar-Adlm-AC-fonipa-saaho',
    'aar-saaho',
    'arm-Adlm-AC-arevela-arevmda-fonipa',
    'arm-Adlm-AC-arevela-fonipa',
    'arm-Adlm-AC-arevmda-fonipa',
    'arm-arevela',
    'arm-arevela-arevmda',
    'arm-arevmda',
    'art-Adlm-AC-fonipa-lojban',
    'cel-Adlm-AC-fonipa-gaulish',
    'cel-gaulish',
    'chi-Adlm-AC-fonipa-guoyu',
    'chi-Adlm-AC-fonipa-guoyu-hakka-xiang',
    'chi-Adlm-AC-fonipa-hakka',
    'chi-Adlm-AC-fonipa-hakka-xiang',
    'chi-Adlm-AC-fonipa-xiang',
    'chi-guoyu',
    'chi-guoyu-hakka-xiang',
    'chi-hakka',
    'chi-hakka-xiang',
    'chi-xiang',
    'cmn-Adlm-AC-fonipa-guoyu',
    'cmn-Adlm-AC-fonipa-guoyu-hakka-xiang',
    'cmn-Adlm-AC-fonipa-hakka',
    'cmn-Adlm-AC-fonipa-hakka-xiang',
    'cmn-Adlm-AC-fonipa-xiang',
    'cmn-guoyu',
    'cmn-guoyu-hakka-xiang',
    'cmn-hakka',
    'cmn-hakka-xiang',
    'cmn-xiang',
    'eng-840-aaland',
    'eng-Adlm-840-aaland-fonipa',
    'eng-Adlm-AC-aaland-fonipa',
    'eng-Adlm-AC-arevela-arevmda-fonipa',
    'eng-Adlm-AC-arevela-fonipa',
    'eng-Adlm-AC-fonipa-lojban',
    'eng-Adlm-US-aaland-fonipa',
    'eng-US-aaland',
    'eng-aaland',
    'eng-arevela',
    'eng-arevela-arevmda',
    'eng-lojban',
    'hy-Adlm-AC-arevela-arevmda-fonipa',
    'hy-arevmda-arevela',
    'hye-Adlm-AC-arevela-arevmda-fonipa',
    'hye-Adlm-AC-arevela-fonipa',
    'hye-Adlm-AC-arevmda-fonipa',
    'hye-arevela',
    'hye-arevela-arevmda',
    'hye-arevmda',
    'nor-Adlm-AC-bokmal-fonipa',
    'nor-Adlm-AC-bokmal-fonipa-nynorsk',
    'nor-Adlm-AC-fonipa-nynorsk',
    'nor-bokmal',
    'nor-bokmal-nynorsk',
    'nor-nynorsk',
    'sgn-076',
    'sgn-170',
    'sgn-208',
    'sgn-249',
    'sgn-250',
    'sgn-276',
    'sgn-278',
    'sgn-280',
    'sgn-300',
    'sgn-372',
    'sgn-380',
    'sgn-392',
    'sgn-484',
    'sgn-528',
    'sgn-558',
    'sgn-578',
    'sgn-620',
    'sgn-710',
    'sgn-724',
    'sgn-752',
    'sgn-826',
    'sgn-840',
    'sgn-Adlm-076-fonipa',
    'sgn-Adlm-170-fonipa',
    'sgn-Adlm-208-fonipa',
    'sgn-Adlm-249-fonipa',
    'sgn-Adlm-250-fonipa',
    'sgn-Adlm-276-fonipa',
    'sgn-Adlm-278-fonipa',
    'sgn-Adlm-280-fonipa',
    'sgn-Adlm-300-fonipa',
    'sgn-Adlm-372-fonipa',
    'sgn-Adlm-380-fonipa',
    'sgn-Adlm-392-fonipa',
    'sgn-Adlm-484-fonipa',
    'sgn-Adlm-528-fonipa',
    'sgn-Adlm-558-fonipa',
    'sgn-Adlm-578-fonipa',
    'sgn-Adlm-620-fonipa',
    'sgn-Adlm-710-fonipa',
    'sgn-Adlm-724-fonipa',
    'sgn-Adlm-752-fonipa',
    'sgn-Adlm-826-fonipa',
    'sgn-Adlm-840-fonipa',
    'sgn-Adlm-DD-fonipa',
    'sgn-Adlm-FX-fonipa',
    'sgn-Adlm-UK-fonipa',
    'sgn-DD',
    'sgn-FX',
    'sgn-UK',
    'und-062',
    'und-172',
    'und-200',
    'und-530',
    'und-532',
    'und-536',
    'und-582',
    'und-810',
    'und-830',
    'und-890',
    'und-891',
    'und-AN',
    'und-CS',
    'und-FQ',
    'und-NT',
    'und-PC',
    'und-SU',
    'und-YU',
    'zh-Adlm-AC-fonipa-guoyu',
    'zh-Adlm-AC-fonipa-guoyu-hakka-xiang',
    'zh-Adlm-AC-fonipa-hakka',
    'zh-Adlm-AC-fonipa-hakka-xiang',
    'zh-Adlm-AC-fonipa-xiang',
    'zh-guoyu-hakka-xiang',
    'zh-hakka-xiang',
    'zho-Adlm-AC-fonipa-guoyu',
    'zho-Adlm-AC-fonipa-guoyu-hakka-xiang',
    'zho-Adlm-AC-fonipa-hakka',
    'zho-Adlm-AC-fonipa-hakka-xiang',
    'zho-Adlm-AC-fonipa-xiang',
    'zho-guoyu',
    'zho-guoyu-hakka-xiang',
    'zho-hakka',
    'zho-hakka-xiang',
    'zho-xiang'
  ])
  const document = String(
    await fs.readFile(new URL('locale-canonicalization.txt', import.meta.url))
  )

  for (const line of document.split('\n')) {
    if (!line || line.charAt(0) === '#') continue

    const [from, to] = line.split(';').map((d) => d.trim().replaceAll('_', '-'))

    // eslint-disable-next-line no-await-in-loop -- cases are checked in order.
    await t.test(
      '`' + from + '` -> `' + to + '`',
      {todo: differences.has(from)},
      async function () {
        // Compare normalized, as `bcp47Normalize` also removes likely subtags.
        assert.equal(normalize(from), normalize(to))
      }
    )
  }
})
