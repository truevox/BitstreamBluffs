import { describe, expect, test } from '@jest/globals';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  youtubeArtSources, BillboardArtLoader, GENERIC_ART_URL, trackYoutubeId,
} from '../../src/entities/BillboardArt.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ID = 'dQw4w9WgXcQ';

describe('billboard artwork never contacts YouTube (privacy)', () => {
  test('thumbnail sources are local, relative, and contain no ytimg/youtube host', () => {
    const sources = youtubeArtSources(ID);
    expect(sources).toEqual([`music/thumbnails/${ID}.jpg`]);
    for (const src of sources) {
      expect(src).not.toMatch(/^[a-z]+:\/\//i);
      expect(src).not.toMatch(/^\//);
      expect(src).not.toMatch(/ytimg|youtube/i);
    }
  });

  test('invalid IDs produce no sources at all', () => {
    expect(youtubeArtSources('not-an-id')).toEqual([]);
    expect(youtubeArtSources(undefined)).toEqual([]);
  });

  test('generic fallback card is the local bundled image', () => {
    expect(GENERIC_ART_URL).toBe('music/billboard/generic-now-playing.png');
    expect(existsSync(path.join(ROOT, 'public', GENERIC_ART_URL))).toBe(true);
  });

  test('a failed local thumbnail settles as failed (generic card stays), with no remote attempt', () => {
    const attempted = [];
    const textures = { exists: () => false, addImage: () => {} };
    const loader = new BillboardArtLoader(textures, () => {
      const img = { naturalWidth: 0 };
      Object.defineProperty(img, 'src', {
        set(v) { attempted.push(v); queueMicrotask(() => img.onerror()); },
      });
      return img;
    });
    let result;
    loader.ensure(ID, ok => { result = ok; });
    expect(attempted).toEqual([`music/thumbnails/${ID}.jpg`]);
    return Promise.resolve().then(() => Promise.resolve()).then(() => {
      expect(result).toBe(false);
      expect(loader.status(ID)).toBe('failed');
    });
  });

  test('no runtime source file references the YouTube image CDN', () => {
    const files = ['src/entities/BillboardArt.js', 'src/entities/SongBillboard.js', 'index.html', 'netlify.toml'];
    for (const f of files) {
      const text = readFileSync(path.join(ROOT, f), 'utf8');
      expect({ f, hit: /ytimg/i.test(text) }).toEqual({ f, hit: false });
    }
  });

  test('youtubeId opt-out and ID extraction still work', () => {
    expect(trackYoutubeId({ id: ID })).toBe(ID);
    expect(trackYoutubeId({ id: ID, youtubeId: null })).toBeNull();
  });
});
