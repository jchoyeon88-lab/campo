import { strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  buildNodeIndex,
  buildPreview,
  countDecisions,
  decideAll,
  decisionWarnings,
  fitInside,
  headingOf,
  ID_MAX,
  isHeicInput,
  nodeIndexFromMapFiles,
  objectPathOf,
  photoIdOf,
  planSurvey,
  qualitySteps,
  readSurveyZip,
  sha1Hex,
  sha256Hex,
  sniffImage,
  storagePaths,
  uploadSteps,
  wantedZipEntry,
  type ExistingRow,
  type PhotoWithSha,
} from '../src/lib/surveyPhotos.ts';

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const heicBytes = (brand = 'heic') => new Uint8Array([0, 0, 0, 24, ...strToU8('ftyp'), ...strToU8(brand), 0, 0, 0, 0, ...strToU8('mif1'), ...strToU8(brand)]);
const survey = (attachments: unknown, id = 'sv-20261120-x') => ({ format: 'campo-survey', version: 1, id, attachments, vertical: [] });
const fakeSha = async (b: Uint8Array) => (await sha256Hex(b));

describe('sha1Hex (stands in for node:crypto in the browser)', () => {
  it('matches the standard test vectors', () => {
    expect(sha1Hex('')).toBe('da39a3ee5e6b4b0d3255bfef95601890afd80709');
    expect(sha1Hex('abc')).toBe('a9993e364706816aba3e25717850c26c9cd0d89d');
    expect(sha1Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')).toBe('84983e441c3bd26ebaae4aa1f95129e5e54670f1');
    expect(sha1Hex('a'.repeat(1000))).toBe('291e9a6c66994949b57ba5e650361e98fc36b1ba');
    expect(sha1Hex('한글 경로|photos/x.jpg')).toBe('14b345bbab778965758fba274eaf4ea677b9bbb1');
  });
});

describe('photoIdOf: same ids as supabase/photo-pipeline (values taken from the pipeline)', () => {
  it('keeps a clean ASCII id as it is, lowercased', () => {
    expect(photoIdOf('n_ENG1_3_door_k7x2qa', 'photos/n_ENG1_3_door_k7x2qa-1.jpg')).toBe('n_eng1_3_door_k7x2qa-n_eng1_3_door_k7x2qa-1');
    expect(photoIdOf('n_a', 'photos/x-1.jpg')).toBe('n_a-x-1');
  });

  it('adds the same 8-char hash as the pipeline when the slug is lossy', () => {
    expect(photoIdOf('강의실 앞', 'photos/a1.jpg')).toBe('a1-636ee63b');
    expect(photoIdOf('N_A', 'photos/X 1.jpg')).toBe('n_a-x-1-ba4d5967');
    const long = photoIdOf(`n_${'x'.repeat(120)}`, 'photos/p-1.jpg');
    expect(long).toBe(`n_${'x'.repeat(69)}-c6a07e11`);
    expect(long.length).toBeLessThanOrEqual(ID_MAX);
  });
});

describe('headingOf / buildNodeIndex', () => {
  it('heading only in [0, 360)', () => {
    expect(headingOf(0)).toBe(0);
    expect(headingOf(359.9)).toBe(359.9);
    expect(headingOf(360)).toBeNull();
    expect(headingOf(-1)).toBeNull();
    expect(headingOf('90')).toBeNull();
  });

  it('reads nodes only, skips level 0, ignores broken map files', () => {
    const index = nodeIndexFromMapFiles([
      { path: 'campus.json', text: '{"id":"hanyang-seoul"}' },
      { path: 'outdoor.geojson', text: JSON.stringify({ type: 'FeatureCollection', features: [
        { type: 'Feature', id: 'n_out', properties: { kind: 'node', building_id: null, level: null } },
        { type: 'Feature', id: 'e_1', properties: { kind: 'edge' } },
      ] }) },
      { path: 'buildings/B1/L1.geojson', text: JSON.stringify({ type: 'FeatureCollection', features: [
        { type: 'Feature', id: 'n_B1_1', properties: { kind: 'node', building_id: 'B1', level: 1 } },
        { type: 'Feature', id: 'n_bad', properties: { kind: 'node', building_id: ' ', level: 0 } },
      ] }) },
      { path: 'buildings/B1/L2.geojson', text: '{ broken' },
    ]);
    expect([...index.keys()].sort()).toEqual(['n_B1_1', 'n_bad', 'n_out']);
    expect(index.get('n_B1_1')).toEqual({ building_id: 'B1', level: 1 });
    expect(index.get('n_bad')).toEqual({ building_id: null, level: null });
    expect(buildNodeIndex([null, { features: 'x' }]).size).toBe(0);
  });
});

describe('planSurvey', () => {
  const nodes = buildNodeIndex([{ type: 'FeatureCollection', features: [
    { type: 'Feature', id: 'n_A_1_main', properties: { kind: 'node', building_id: 'bldg_A', level: 1 } },
  ] }]);

  it('fills building/level from the map and photo_meta values that are valid', () => {
    const plan = planSurvey(survey({
      n_A_1_main: {
        photos: ['photos/a-1.jpg'],
        photo_meta: { 'photos/a-1.jpg': { heading_deg: 90, heading_source: 'dial', hfov_deg: 65, direction_hint: ' 오른쪽 문 ' } },
      },
      n_unknown: { photos: ['photos/b-1.heic'], photo_meta: { 'photos/b-1.heic': { heading_deg: 400, heading_source: 'gps', hfov_deg: 200 } } },
    }), 'sv', nodes, () => true);
    expect(plan.warnings).toEqual([]);
    expect(plan.photos).toHaveLength(2);
    expect(plan.photos[0]).toMatchObject({
      id: 'n_a_1_main-a-1', campus_id: 'hanyang-seoul', node_id: 'n_A_1_main', building_id: 'bldg_A', level: 1,
      heading_deg: 90, heading_source: 'dial', hfov_deg: 65, direction_hint: '오른쪽 문',
    });
    expect(plan.photos[1]).toMatchObject({ building_id: null, level: null, heading_deg: null, heading_source: null, hfov_deg: null, direction_hint: null });
  });

  it('warns about bad paths and missing files, and skips them', () => {
    const plan = planSurvey(survey({ n_A_1_main: { photos: ['../etc/passwd', 'photos/a.gif', 'photos/gone.jpg'] } }), 'sv', nodes, (p) => p !== 'photos/gone.jpg');
    expect(plan.photos).toHaveLength(0);
    expect(plan.warnings).toHaveLength(3);
  });

  it('a survey that is not an object is one warning', () => {
    expect(planSurvey(null, 'sv', nodes, () => true).warnings).toEqual(['sv: survey.json을 읽을 수 없습니다.']);
  });
});

describe('readSurveyZip', () => {
  it('reads survey.json at the root; id from survey.json', () => {
    const r = readSurveyZip({
      'survey.json': strToU8(JSON.stringify(survey({}, 'sv-root'))),
      'photos/a-1.jpg': JPEG,
      'photos/sub/deep.jpg': JPEG,
      '__MACOSX/photos/._a-1.jpg': JPEG,
    }, 'export.zip');
    if ('error' in r) throw new Error(r.error);
    expect(r.surveys).toHaveLength(1);
    expect(r.surveys[0]!.id).toBe('sv-root');
    expect(r.surveys[0]!.prefix).toBe('');
    expect([...r.surveys[0]!.photos.keys()]).toEqual(['photos/a-1.jpg']);
  });

  it('falls back to the zip name when survey.json has no id', () => {
    const r = readSurveyZip({ 'survey.json': strToU8('﻿{"attachments":{}}') }, 'my-survey.ZIP');
    if ('error' in r) throw new Error(r.error);
    expect(r.surveys[0]!.id).toBe('my-survey');
    expect(r.surveys[0]!.json).toEqual({ attachments: {} });
  });

  it('reads {id}/survey.json one folder down, one survey per folder', () => {
    const r = readSurveyZip({
      'sv-b/survey.json': strToU8('{}'),
      'sv-b/photos/x.jpg': JPEG,
      'sv-a/survey.json': strToU8('{}'),
      'sv-a/photos/y.jpg': JPEG,
      'deep/er/survey.json': strToU8('{}'),
    }, 'two.zip');
    if ('error' in r) throw new Error(r.error);
    expect(r.surveys.map((s) => s.id)).toEqual(['sv-a', 'sv-b']);
    expect([...r.surveys[0]!.photos.keys()]).toEqual(['photos/y.jpg']);
  });

  it('refuses a zip without survey.json', () => {
    expect(readSurveyZip({ 'photos/a.jpg': JPEG }, 'x.zip')).toHaveProperty('error');
  });

  it('only unpacks what it needs', () => {
    expect(wantedZipEntry('survey.json')).toBe(true);
    expect(wantedZipEntry('sv/photos/a.jpg')).toBe(true);
    expect(wantedZipEntry('elevation_store.json')).toBe(false);
    expect(wantedZipEntry('photos/')).toBe(false);
    expect(wantedZipEntry('a/b/survey.json')).toBe(false);
    expect(wantedZipEntry('photos/../x.jpg')).toBe(false);
  });
});

describe('HEIC is decided by bytes first', () => {
  it('sniffs jpeg / heic / avif and falls back to the extension', () => {
    expect(sniffImage(JPEG)).toBe('jpeg');
    expect(sniffImage(heicBytes())).toBe('heic');
    expect(sniffImage(heicBytes('avif'))).toBe('avif');
    expect(isHeicInput(heicBytes(), 'photos/x.jpg')).toBe(true);
    expect(isHeicInput(JPEG, 'photos/x.heic')).toBe(false);
    expect(isHeicInput(new Uint8Array(), 'photos/x.heic')).toBe(true);
  });
});

describe('image sizes', () => {
  it('fits inside without enlarging', () => {
    expect(fitInside(4032, 3024, 1280)).toEqual({ width: 1280, height: 960 });
    expect(fitInside(100, 50, 1280)).toEqual({ width: 100, height: 50 });
    expect(qualitySteps(0.8)).toEqual([0.8, 0.7, 0.6, 0.5]);
    expect(qualitySteps(0.75)).toEqual([0.75, 0.7, 0.6, 0.5]);
  });
});

const photo = (id: string, sha: string, over: Partial<PhotoWithSha> = {}): PhotoWithSha => ({
  surveyId: 'sv', photoPath: `photos/${id}.jpg`, id, campus_id: 'hanyang-seoul', node_id: 'n_a', building_id: null, level: null,
  heading_deg: 90, heading_source: null, hfov_deg: null, direction_hint: null, sha256: sha, heic: false, ...over,
});
const row = (id: string, sha: string | null, over: Partial<ExistingRow> = {}): ExistingRow => ({
  id, node_id: 'n_a', heading_deg: 90, sha256: sha,
  thumb_url: `https://x.supabase.co/storage/v1/object/public/campus-photos/thumbs/${id}.webp`,
  full_url: `https://x.supabase.co/storage/v1/object/public/campus-photos/full/${id}.webp`, ...over,
});

describe('decideAll', () => {
  it('new / same / kept / overwrite', () => {
    const photos = [photo('p1', 'a'.repeat(64)), photo('p2', 'b'.repeat(64)), photo('p3', 'c'.repeat(64))];
    const existing = [row('p2', 'b'.repeat(64)), row('p3', 'd'.repeat(64))];
    const keep = decideAll(photos, existing, 'keep').map((i) => i.decision);
    expect(keep[0]).toEqual({ action: 'upload', reason: 'new' });
    expect(keep[1]).toEqual({ action: 'skip', reason: 'same' });
    expect(keep[2]).toEqual({ action: 'skip', reason: 'kept' });
    const over = decideAll(photos, existing, 'overwrite');
    expect(over[2]!.decision).toEqual({ action: 'replace', existing: existing[1] });
    expect(countDecisions(over)).toEqual({ upload: 1, replace: 1, same: 1, kept: 0, duplicate: 0 });
  });

  it('same content under another id: skip, warn only when node or heading differ', () => {
    const existing = [row('old', 's'.repeat(64))];
    const quiet = decideAll([photo('new', 's'.repeat(64))], existing, 'overwrite');
    expect(quiet[0]!.decision).toEqual({ action: 'skip', reason: 'same' });
    expect(decisionWarnings(quiet)).toEqual([]);
    const loud = decideAll([photo('new', 's'.repeat(64), { node_id: 'n_b' })], existing, 'overwrite');
    expect(loud[0]!.decision).toEqual({ action: 'skip', reason: 'duplicate-elsewhere', otherId: 'old' });
    expect(decisionWarnings(loud)).toHaveLength(1);
  });

  it('never makes two rows from one zip: repeated id or repeated content', () => {
    const items = decideAll([
      photo('p1', 'a'.repeat(64)),
      photo('p1', 'b'.repeat(64), { photoPath: 'photos/p1.png' }),
      photo('p9', 'a'.repeat(64), { node_id: 'n_z' }),
    ], [], 'overwrite');
    expect(items.map((i) => i.decision.action)).toEqual(['upload', 'skip', 'skip']);
    expect(items[1]!.decision).toEqual({ action: 'skip', reason: 'duplicate-in-zip' });
    expect(items[2]!.decision).toEqual({ action: 'skip', reason: 'duplicate-elsewhere', otherId: 'p1' });
  });
});

describe('buildPreview', () => {
  it('counts photos, matched nodes, HEIC and unlisted files', async () => {
    const nodes = buildNodeIndex([{ features: [{ id: 'n_A', properties: { kind: 'node', building_id: 'A', level: 2 } }] }]);
    const zip = readSurveyZip({
      'survey.json': strToU8(JSON.stringify(survey({
        n_A: { photos: ['photos/a-1.jpg', 'photos/a-2.heic'] },
        n_Q: { photos: ['photos/q-1.jpg', 'photos/missing.jpg'] },
      }))),
      'photos/a-1.jpg': JPEG,
      'photos/a-2.heic': heicBytes(),
      'photos/q-1.jpg': new Uint8Array([0xff, 0xd8, 0xff, 9]),
      'photos/extra.jpg': JPEG,
    }, 'x.zip');
    if ('error' in zip) throw new Error(zip.error);
    const p = await buildPreview(zip.surveys, nodes, 'hanyang-seoul', fakeSha);
    expect(p.listed).toBe(4);
    expect(p.photos.map((x) => x.id)).toEqual(['n_a-a-1', 'n_a-a-2', 'n_q-q-1']);
    expect(p.photos[0]).toMatchObject({ building_id: 'A', level: 2, heic: false });
    expect(p.photos[1]!.heic).toBe(true);
    expect(p.photos[0]!.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(p).toMatchObject({ nodes: 2, matchedNodes: 1, unmatchedNodes: ['n_Q'], heic: 1, unlisted: ['photos/extra.jpg'] });
    expect(p.warnings.some((w) => w.includes('missing.jpg'))).toBe(true);
    expect(p.warnings.some((w) => w.includes('HEIC'))).toBe(true);
  });
});

describe('uploadSteps', () => {
  const url = (path: string) => `https://x.supabase.co/storage/v1/object/public/campus-photos/${path}`;

  it('a new photo uses the pipeline paths and writes every column', () => {
    const [item] = decideAll([photo('p1', 'a'.repeat(64))], [], 'keep');
    const steps = uploadSteps(item!, url)!;
    expect(steps.uploads.map((u) => u.path)).toEqual([storagePaths('p1').full, storagePaths('p1').thumb]);
    expect(steps.row).toEqual({
      id: 'p1', campus_id: 'hanyang-seoul', node_id: 'n_a', building_id: null, level: null, heading_deg: 90, heading_source: null,
      hfov_deg: null, direction_hint: null, thumb_url: url('thumbs/p1.webp'), full_url: url('full/p1.webp'), sha256: 'a'.repeat(64),
    });
    expect(steps.removeAfter).toEqual([]);
  });

  it('a replacement gets fingerprinted names and removes the old files afterwards', () => {
    const [item] = decideAll([photo('p1', 'abcdef12'.repeat(8))], [row('p1', 'f'.repeat(64))], 'overwrite');
    const steps = uploadSteps(item!, url)!;
    expect(steps.uploads.map((u) => u.path)).toEqual(['full/p1-abcdef12.webp', 'thumbs/p1-abcdef12.webp']);
    expect(steps.removeAfter).toEqual(['full/p1.webp', 'thumbs/p1.webp']);
  });

  it('nothing for a skipped photo', () => {
    const [item] = decideAll([photo('p1', 'a'.repeat(64))], [row('p1', 'a'.repeat(64))], 'overwrite');
    expect(uploadSteps(item!, url)).toBeNull();
  });

  it('objectPathOf reads the bucket path back', () => {
    expect(objectPathOf(url('full/a%20b.webp?t=1'))).toBe('full/a b.webp');
    expect(objectPathOf('https://elsewhere/x.webp')).toBeNull();
  });
});
