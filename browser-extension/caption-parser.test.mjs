import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const parser = require('./caption-parser.js');
const {
  decodeHtmlEntities,
  parseJson3Captions,
  parseXmlCaptions,
  parseVttCaptions,
  pickBestCaptionTrack,
} = parser;

test('exports parser on both module.exports and globalThis.VerseCaptionParser', () => {
  assert.ok(globalThis.VerseCaptionParser);
  assert.equal(globalThis.VerseCaptionParser.decodeHtmlEntities, decodeHtmlEntities);
  assert.equal(globalThis.VerseCaptionParser.parseJson3Captions, parseJson3Captions);
  assert.equal(globalThis.VerseCaptionParser.parseXmlCaptions, parseXmlCaptions);
  assert.equal(globalThis.VerseCaptionParser.parseVttCaptions, parseVttCaptions);
  assert.equal(globalThis.VerseCaptionParser.pickBestCaptionTrack, pickBestCaptionTrack);
});

test('decodeHtmlEntities decodes named, decimal, hex entities and collapses whitespace', () => {
  assert.equal(
    decodeHtmlEntities('Tom &amp; Jerry\r\n&lt;tag&gt; &quot;hi&quot; &#39;yo&#x27; &apos;ok&apos;'),
    'Tom & Jerry <tag> "hi" \'yo\' \'ok\''
  );
  assert.equal(decodeHtmlEntities('Rock&#8217;n&#x2019;Roll&nbsp;&nbsp;live'), 'Rock’n’Roll live');
  assert.equal(decodeHtmlEntities('&amp;lt;literal&amp;gt;'), '&lt;literal&gt;');
  assert.equal(decodeHtmlEntities('   \n\r  '), '');
  assert.equal(decodeHtmlEntities(null), '');
});

test('parseJson3Captions parses word-level ASR events and skips empty/newline events', () => {
  const json = {
    events: [
      { tStartMs: 0, dDurationMs: 1000, aAppend: 1, segs: [{ utf8: '\n' }] },
      { tStartMs: 500, dDurationMs: 800, segs: [{ utf8: '   \r\n ' }] },
      {
        tStartMs: 1000,
        dDurationMs: 2000,
        segs: [
          { utf8: 'I ' },
          { utf8: 'keep ', tOffsetMs: 400 },
          { utf8: 'singing &#39;oh&#39;', tOffsetMs: 900 },
        ],
      },
    ],
  };

  const cues = parseJson3Captions(JSON.stringify(json));
  assert.equal(cues.length, 1);
  assert.equal(cues[0].start_ms, 1000);
  assert.equal(cues[0].end_ms, 3000);
  assert.equal(cues[0].text, "I keep singing 'oh'");
  assert.equal(cues[0].words.length, 4);
  assert.deepEqual(cues[0].words[0], { text: 'I', start_ms: 1000, end_ms: 1400 });
  assert.deepEqual(cues[0].words[1], { text: 'keep', start_ms: 1400, end_ms: 1900 });
  assert.equal(cues[0].words[2].text, 'singing');
  assert.equal(cues[0].words[2].start_ms, 1900);
  assert.equal(cues[0].words[3].text, "'oh'");
  assert.equal(cues[0].words[3].end_ms, 3000);
});

test('parseJson3Captions handles line-only events and clamps overlapping ASR cues', () => {
  const cues = parseJson3Captions({
    events: [
      { tStartMs: 1000, dDurationMs: 4000, segs: [{ utf8: 'First line' }] },
      { tStartMs: 2500, dDurationMs: 2000, segs: [{ utf8: 'Second line' }] },
      { tStartMs: 2550, dDurationMs: 1000, segs: [{ utf8: 'Very close cue' }] },
    ],
  });

  assert.equal(cues.length, 3);
  assert.deepEqual(cues[0], { start_ms: 1000, end_ms: 2500, text: 'First line', words: [] });
  // Next cue starts only 50ms later, so minimum duration of 120ms is preserved.
  assert.deepEqual(cues[1], { start_ms: 2500, end_ms: 2620, text: 'Second line', words: [] });
  assert.deepEqual(cues[2], { start_ms: 2550, end_ms: 3550, text: 'Very close cue', words: [] });
  assert.deepEqual(parseJson3Captions('{not json'), []);
});

test('parseJson3Captions caps output at 10,000 cues', () => {
  const events = Array.from({ length: 10050 }, (_, i) => ({
    tStartMs: i * 1000,
    dDurationMs: 800,
    segs: [{ utf8: `Line ${i}` }],
  }));
  const cues = parseJson3Captions({ events });
  assert.equal(cues.length, 10000);
  assert.equal(cues[0].text, 'Line 0');
  assert.equal(cues[9999].text, 'Line 9999');
});

test('parseXmlCaptions parses legacy <transcript><text> format', () => {
  const xml = `<?xml version="1.0" encoding="utf-8" ?>
    <transcript>
      <text start="1.25" dur="3.5">Hello &amp; <i>welcome</i></text>
      <text start="3.0" dur="1.5">Don&#39;t &lt;stop&gt;</text>
      <text start="5.0" dur="1.0">   </text>
    </transcript>`;

  const cues = parseXmlCaptions(xml);
  assert.equal(cues.length, 2);
  assert.deepEqual(cues[0], {
    start_ms: 1250,
    end_ms: 3000,
    text: 'Hello & welcome',
    words: [],
  });
  assert.deepEqual(cues[1], {
    start_ms: 3000,
    end_ms: 4500,
    text: "Don't <stop>",
    words: [],
  });
});

test('parseXmlCaptions parses <timedtext format="3"> with word timings and plain <p>', () => {
  const xml = `<?xml version="1.0" encoding="utf-8"?>
    <timedtext format="3">
      <body>
        <p t="1000" d="2500"><s>We </s><s t="500">shine </s><s t="1200">bright</s></p>
        <p t="3500" d="1800">Plain &quot;line&quot;</p>
      </body>
    </timedtext>`;

  const cues = parseXmlCaptions(xml);
  assert.equal(cues.length, 2);
  assert.equal(cues[0].text, 'We shine bright');
  assert.deepEqual(cues[0].words, [
    { text: 'We', start_ms: 1000, end_ms: 1500 },
    { text: 'shine', start_ms: 1500, end_ms: 2200 },
    { text: 'bright', start_ms: 2200, end_ms: 3500 },
  ]);
  assert.deepEqual(cues[1], {
    start_ms: 3500,
    end_ms: 5300,
    text: 'Plain "line"',
    words: [],
  });
});

test('parseVttCaptions parses WebVTT cues, skips metadata blocks, and strips inline tags', () => {
  const vtt = `\uFEFFWEBVTT
Kind: captions
Language: en

STYLE
::cue { color: white; }

NOTE this is a comment

1
00:00:01.000 --> 00:00:04.000 align:start position:0%
<v Singer><c.color>First</c> <00:00:02.000>line &amp; &lt;more&gt;</v>

00:03.200 --> 00:05.000
Second line
wrapped

00:06.000 --> 00:08.000
&amp;lt;literal&amp;gt;
`;

  const cues = parseVttCaptions(vtt);
  assert.equal(cues.length, 3);
  assert.deepEqual(cues[0], {
    start_ms: 1000,
    end_ms: 3200,
    text: 'First line & <more>',
    words: [],
  });
  assert.deepEqual(cues[1], {
    start_ms: 3200,
    end_ms: 5000,
    text: 'Second line wrapped',
    words: [],
  });
  assert.deepEqual(cues[2], {
    start_ms: 6000,
    end_ms: 8000,
    text: '&lt;literal&gt;',
    words: [],
  });
});

test('pickBestCaptionTrack prefers manual over ASR and honors preferredLang with fallbacks', () => {
  const tracks = [
    { languageCode: 'de', kind: 'asr', name: 'German (auto)' },
    { languageCode: 'en', kind: 'asr', name: 'English (auto)' },
    { languageCode: 'en-GB', kind: '', name: 'English (UK)' },
    { languageCode: 'en', kind: '', name: 'English' },
    { languageCode: 'es', kind: 'asr', name: 'Spanish (auto)' },
    { languageCode: 'es-MX', kind: '', name: 'Spanish (Mexico)' },
  ];

  // Auto picks exact manual English over ASR English.
  assert.equal(pickBestCaptionTrack(tracks, 'auto').name, 'English');
  // Preferred exact manual beats base manual.
  assert.equal(pickBestCaptionTrack(tracks, 'en-GB').name, 'English (UK)');
  // Preferred base language picks manual es-MX over ASR es.
  assert.equal(pickBestCaptionTrack(tracks, 'es').name, 'Spanish (Mexico)');
  // Missing preferred language falls back to first manual track.
  assert.equal(pickBestCaptionTrack(tracks, 'fr').name, 'English (UK)');

  // Only ASR tracks: auto prefers English ASR, missing lang falls back to first track.
  const asrOnly = [
    { languageCode: 'ja', kind: 'asr', name: 'Japanese (auto)' },
    { languageCode: 'en', kind: 'asr', name: 'English (auto)' },
  ];
  assert.equal(pickBestCaptionTrack(asrOnly, 'auto').name, 'English (auto)');
  assert.equal(pickBestCaptionTrack(asrOnly, 'fr').name, 'Japanese (auto)');

  assert.equal(pickBestCaptionTrack([], 'auto'), null);
  assert.equal(pickBestCaptionTrack(null, 'en'), null);
});

test('pickBestCaptionTrack respects page documentElement.lang when auto and English absent', () => {
  const prevDoc = globalThis.document;
  globalThis.document = { documentElement: { lang: 'ja-JP' } };
  try {
    const tracks = [
      { languageCode: 'es', kind: '', name: 'Spanish' },
      { languageCode: 'ja', kind: '', name: 'Japanese' },
    ];
    assert.equal(pickBestCaptionTrack(tracks, 'auto').name, 'Japanese');
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }
});
