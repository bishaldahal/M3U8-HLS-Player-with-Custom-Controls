import { describe, expect, it } from 'vitest';
import { applyPreferredQuality } from '../../src/pages/player/quality';

describe('preferred video quality', () => {
  it.each([
    ['auto', -1],
    ['highest', 0],
    ['lowest', 1],
    ['1080p', 0],
    ['720p', 3],
    ['480p', -1],
    ['360p', 1],
  ] as const)('selects %s from an unordered list', (quality, expected) => {
    const list = Object.assign(
      [{ height: 1080 }, { height: 360 }, { height: 720, bitrate: 1 }, { height: 720, bitrate: 2 }],
      { selectedIndex: -1 },
    );
    applyPreferredQuality({ videoRenditions: list }, quality);
    expect(list.selectedIndex).toBe(expected);
  });

  it('selects 1440p when available and leaves a 1080p stream on Auto', () => {
    const apple = Object.assign([{ height: 2160 }, { height: 1440 }, { height: 1080 }], {
      selectedIndex: -1,
    });
    const hd = Object.assign([{ height: 1080 }, { height: 720 }], { selectedIndex: -1 });
    applyPreferredQuality({ videoRenditions: apple }, '1440p');
    applyPreferredQuality({ videoRenditions: hd }, '1440p');
    expect(apple.selectedIndex).toBe(1);
    expect(hd.selectedIndex).toBe(-1);
  });

  it('prefers SDR over a higher bitrate HDR encode at the requested resolution', () => {
    const videoRenditions = Object.assign(
      [
        { height: 1440, bitrate: 20 },
        { height: 1440, bitrate: 26 },
      ],
      { selectedIndex: -1 },
    );
    const api = { levels: [{ videoRange: 'SDR' }, { videoRange: 'PQ' }] };
    applyPreferredQuality({ videoRenditions, api }, '1440p');
    expect(videoRenditions.selectedIndex).toBe(0);
  });

  it.each(['360p', '1080p'] as const)(
    'keeps Auto when %s is outside the available range',
    (quality) => {
      const list = Object.assign([{ height: 480 }, { height: 720 }], { selectedIndex: -1 });
      applyPreferredQuality({ videoRenditions: list }, quality);
      expect(list.selectedIndex).toBe(-1);
    },
  );

  it('uses bitrate for highest and lowest when resolutions are missing', () => {
    const list = Object.assign([{ bitrate: 2 }, { bitrate: 1 }], { selectedIndex: -1 });
    applyPreferredQuality({ videoRenditions: list }, '720p');
    expect(list.selectedIndex).toBe(-1);
    applyPreferredQuality({ videoRenditions: list }, 'highest');
    expect(list.selectedIndex).toBe(0);
    list.selectedIndex = -1;
    applyPreferredQuality({ videoRenditions: list }, 'lowest');
    expect(list.selectedIndex).toBe(1);
  });

  it('applies once when the manifest arrives and leaves manual Auto alone', () => {
    const list = new (class extends EventTarget {
      [index: number]: { height: number };
      length = 0;
      selectedIndex = -1;
    })();
    applyPreferredQuality({ videoRenditions: list }, 'highest');
    Object.assign(list, { 0: { height: 360 }, 1: { height: 720 }, length: 2 });
    list.dispatchEvent(new Event('addrendition'));
    expect(list.selectedIndex).toBe(1);
    list.selectedIndex = -1;
    list.dispatchEvent(new Event('addrendition'));
    expect(list.selectedIndex).toBe(-1);
  });
});
