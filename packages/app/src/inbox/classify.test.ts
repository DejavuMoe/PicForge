import { describe, expect, it } from 'vitest';
import { classifyFiles } from './classify';

const file = (name: string, body = 'x', type = '') => new File([body], name, { type });
type Read = (file: File) => Promise<string | undefined>;
const noIdentifier: Read = async () => undefined;
const summary = async (files: File[], read: Read = noIdentifier) => {
  const { entries, rejected } = await classifyFiles(files, read);
  return {
    rejected,
    entries: entries.map((entry) => [entry.kind, entry.inputs.map((input) => input.name)]),
  };
};

describe('classifyFiles', () => {
  it('pairs a Live Photo and leaves other images to compression', async () => {
    expect(
      await summary([
        file('IMG_1.HEIC'),
        file('IMG_1.MOV'),
        file('poster.png'),
        file('scan.heic'),
        file('notes.txt'),
      ]),
    ).toEqual({
      rejected: 1,
      entries: [
        ['live', ['IMG_1.HEIC', 'IMG_1.MOV']],
        ['image', ['poster.png']],
        ['image', ['scan.heic']],
      ],
    });
  });

  it('treats a lone video as a Live Photo and a lone HEIC as an image', async () => {
    expect(await summary([file('clip.mov')])).toEqual({
      rejected: 0,
      entries: [['live', ['clip.mov']]],
    });
    expect(await summary([file('IMG_2.HEIC')])).toEqual({
      rejected: 0,
      entries: [['image', ['IMG_2.HEIC']]],
    });
  });

  it('recognises a Motion Photo by its XMP declaration', async () => {
    expect(
      await summary([
        file('PXL_1.MP.jpg', '<x:xmpmeta GCamera:MotionPhoto="1"/>'),
        file('plain.jpg', 'no marker here'),
      ]),
    ).toEqual({
      rejected: 0,
      entries: [
        ['motion', ['PXL_1.MP.jpg']],
        ['image', ['plain.jpg']],
      ],
    });
  });

  it('pairs renamed halves by identifier and refuses a mismatched pair', async () => {
    const ids: Record<string, string> = { 'a.heic': 'ONE', 'b.mov': 'ONE' };
    expect(await summary([file('a.heic'), file('b.mov')], async (f) => ids[f.name])).toEqual({
      rejected: 0,
      entries: [['live', ['a.heic', 'b.mov']]],
    });
    const mixed: Record<string, string> = { 'c.heic': 'ONE', 'c.mov': 'TWO' };
    const result = await summary([file('c.heic'), file('c.mov')], async (f) => mixed[f.name]);
    expect(result.rejected).toBe(1);
    expect(result.entries.some(([kind]) => kind === 'live')).toBe(false);
  });
});
