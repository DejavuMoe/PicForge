/**
 * WebMCP: the inbox as tools for an agent running in the browser.
 *
 * A tool call carries JSON, not files, so these tools work on what the user
 * has already put in the inbox: read it, change how it is processed, wait, and
 * save results to the user's downloads. The same rules as the interface apply,
 * and nothing leaves the device. `window.picforge` remains the way to run a job
 * on a File directly from script.
 *
 * The API is a draft in an origin trial; it is used only where the browser has it.
 */

import type { OutputFormat } from '@pic-forge/codecs';
import { describeExif, readExif } from '@pic-forge/core/metadata';
import { saveAll } from './download';
import { inbox, type InboxItem, type Recipe } from './store';

interface Tool {
  name: string;
  description: string;
  inputSchema: object;
  annotations?: { readOnlyHint?: boolean };
  execute: (input: Record<string, unknown>) => Promise<unknown>;
}
interface ModelContext {
  registerTool(tool: Tool, options?: { signal?: AbortSignal }): Promise<void> | void;
}

const FORMATS: Record<string, OutputFormat> = {
  jpeg: 'mozjpeg',
  webp: 'webp',
  avif: 'avif',
  png: 'oxipng',
};
const formatName = (format: OutputFormat) =>
  Object.keys(FORMATS).find((name) => FORMATS[name] === format)!;

function describe(item: InboxItem) {
  return {
    id: item.id,
    name: item.name,
    kind: item.kind,
    state: item.state,
    sourceBytes: item.bytes,
    ...(item.custom ? { format: formatName(item.custom) } : {}),
    ...(item.live ? { becomes: item.live } : {}),
    ...(item.result
      ? {
          outputs: item.result.outputs.map((output) => ({
            name: output.name,
            bytes: output.blob.size,
            type: output.blob.type,
            ...(output.width ? { width: output.width, height: output.height } : {}),
          })),
        }
      : {}),
    ...(item.error ? { error: item.error } : {}),
  };
}

function settings(recipe: Recipe) {
  return {
    format: formatName(recipe.format),
    quality: recipe.quality,
    scalePercent: recipe.scale,
    longestSide: recipe.maxSide,
    maxBytes: recipe.targetBytes,
    metadata: recipe.metadata,
    livePhoto: {
      becomes: recipe.liveBecomes,
      video: recipe.liveVideo,
      frameRate: recipe.liveFps,
      sound: recipe.liveSound,
    },
  };
}

const overview = () => {
  const { items, recipe } = inbox.snapshot();
  return { settings: settings(recipe), items: items.map(describe) };
};

function find(id: unknown): InboxItem {
  const item = inbox.snapshot().items.find((candidate) => candidate.id === id);
  if (!item) throw new Error(`No item with id ${JSON.stringify(id)}; call picforge_list first.`);
  return item;
}

const between = (value: unknown, min: number, max: number, name: string) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max)
    throw new Error(`${name} must be a number from ${min} to ${max}.`);
  return Math.round(value);
};
const format = (value: unknown) => {
  if (typeof value !== 'string' || !(value in FORMATS))
    throw new Error(`format must be one of ${Object.keys(FORMATS).join(', ')}.`);
  return FORMATS[value];
};

const item = { id: { type: 'string', description: 'An item id from picforge_list.' } };

export const agentTools: readonly Tool[] = [
  {
    name: 'picforge_list',
    description:
      'List the files in the PicForge inbox with their state, source size and results, and the settings applied to images. Files are added by the user (drop, paste or the file picker); every file is processed in this browser and never uploaded.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
    execute: async () => overview(),
  },
  {
    name: 'picforge_configure',
    description:
      'Change how images are compressed or how Live Photos are converted, and re-process what the change applies to. Give only the fields to change. Images that were given a format of their own keep it. Does not wait: call picforge_wait for the results.',
    inputSchema: {
      type: 'object',
      properties: {
        format: { enum: Object.keys(FORMATS), description: 'png is lossless and ignores quality.' },
        quality: { type: 'number', minimum: 1, maximum: 100 },
        scalePercent: {
          type: 'number',
          minimum: 1,
          maximum: 100,
          description: 'Output size as a percentage of the source. Clears longestSide.',
        },
        longestSide: {
          type: ['number', 'null'],
          minimum: 16,
          maximum: 16384,
          description: 'Longest side in pixels, never enlarging; null removes it.',
        },
        maxBytes: {
          type: ['number', 'null'],
          minimum: 1,
          description:
            'Largest output per image in bytes; quality is lowered to fit. null removes it.',
        },
        metadata: {
          enum: ['none', 'withoutLocation', 'all'],
          description: 'Camera details (Exif) kept in the results. Default none.',
        },
        livePhoto: {
          type: 'object',
          description: 'How Live Photos are converted; images are not re-processed for these.',
          properties: {
            becomes: {
              enum: ['files', 'motion'],
              description: 'JPG + MP4, or one Motion Photo (needs photo and video).',
            },
            video: { enum: ['balanced', 'quality', 'compact'] },
            frameRate: { enum: ['source', '30'] },
            sound: { type: 'boolean' },
          },
        },
      },
    },
    execute: async (input) => {
      const patch: Partial<Recipe> = {};
      if (input.format !== undefined) patch.format = format(input.format);
      if (input.quality !== undefined) patch.quality = between(input.quality, 1, 100, 'quality');
      if (input.scalePercent !== undefined) {
        patch.scale = between(input.scalePercent, 1, 100, 'scalePercent');
        patch.maxSide = null;
      }
      if (input.longestSide !== undefined) {
        patch.maxSide =
          input.longestSide === null ? null : between(input.longestSide, 16, 16384, 'longestSide');
        if (patch.maxSide !== null) patch.scale = 100;
      }
      if (input.maxBytes !== undefined)
        patch.targetBytes =
          input.maxBytes === null ? null : between(input.maxBytes, 1, 2 ** 40, 'maxBytes');
      if (input.metadata !== undefined) {
        if (!['none', 'withoutLocation', 'all'].includes(input.metadata as string))
          throw new Error('metadata must be none, withoutLocation or all.');
        patch.metadata = input.metadata as Recipe['metadata'];
      }
      if (input.livePhoto !== undefined) {
        const live = input.livePhoto as Record<string, unknown>;
        const one = <T extends string>(value: unknown, allowed: readonly T[], name: string): T => {
          if (!allowed.includes(value as T))
            throw new Error(`livePhoto.${name} must be one of ${allowed.join(', ')}.`);
          return value as T;
        };
        if (live.becomes !== undefined)
          patch.liveBecomes = one(live.becomes, ['files', 'motion'] as const, 'becomes');
        if (live.video !== undefined)
          patch.liveVideo = one(live.video, ['balanced', 'quality', 'compact'] as const, 'video');
        if (live.frameRate !== undefined)
          patch.liveFps = one(live.frameRate, ['source', '30'] as const, 'frameRate');
        if (live.sound !== undefined) {
          if (typeof live.sound !== 'boolean')
            throw new Error('livePhoto.sound must be true or false.');
          patch.liveSound = live.sound;
        }
      }
      if (Object.keys(patch).length) inbox.setRecipe(patch);
      return { settings: settings(inbox.snapshot().recipe) };
    },
  },
  {
    name: 'picforge_set_item',
    description:
      "Change one item: give an image its own format (or null to follow the inbox settings again), or choose what a Live Photo becomes ('files' for JPG + MP4, 'motion' for one Motion Photo). Does not wait.",
    inputSchema: {
      type: 'object',
      properties: {
        ...item,
        format: { enum: [...Object.keys(FORMATS), null] },
        becomes: { enum: ['files', 'motion'] },
      },
      required: ['id'],
    },
    execute: async (input) => {
      const target = find(input.id);
      if (input.format !== undefined) {
        if (target.kind !== 'image') throw new Error('Only an image has a format.');
        inbox.setCustom(target.id, input.format === null ? null : format(input.format));
      }
      if (input.becomes !== undefined) {
        if (!target.live) throw new Error('Only a Live Photo with photo and video can change.');
        if (input.becomes !== 'files' && input.becomes !== 'motion')
          throw new Error("becomes must be 'files' or 'motion'.");
        inbox.setLive(target.id, input.becomes);
      }
      return describe(find(target.id));
    },
  },
  {
    name: 'picforge_wait',
    description:
      'Wait until nothing in the inbox is waiting or being processed, then list it as picforge_list does. Video conversion can take a minute or more.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
    execute: async () => {
      await inbox.idle();
      return overview();
    },
  },
  {
    name: 'picforge_inspect',
    description:
      "Read what the camera recorded in an item's source file: make, model, lens, capture time, exposure and location, each only if present. The location is personal data; do not repeat it unless the user asked.",
    inputSchema: { type: 'object', properties: item, required: ['id'] },
    annotations: { readOnlyHint: true },
    execute: async (input) => {
      const target = find(input.id);
      for (const file of target.inputs) {
        const exif = await readExif(file);
        if (exif) return { name: file.name, recorded: describeExif(exif) };
      }
      return { name: target.name, recorded: {} };
    },
  },
  {
    name: 'picforge_download',
    description:
      "Save finished results to the user's downloads: one item's, or all of them when no id is given. Several files arrive as one ZIP.",
    inputSchema: { type: 'object', properties: item },
    execute: async (input) => {
      const targets = (input.id === undefined ? inbox.snapshot().items : [find(input.id)]).filter(
        (candidate) => candidate.result,
      );
      if (!targets.length) throw new Error('Nothing is finished yet; call picforge_wait first.');
      await saveAll(targets);
      return {
        saved: targets.flatMap((target) => target.result!.outputs.map((output) => output.name)),
      };
    },
  },
  {
    name: 'picforge_retry',
    description:
      'Run again the items that were cancelled or failed for a reason a retry can fix. Does not wait.',
    inputSchema: { type: 'object', properties: {} },
    execute: async () => {
      inbox.retryAll();
      return overview();
    },
  },
  {
    name: 'picforge_remove',
    description:
      "Remove one item from the inbox. Its results are discarded; the user's original file is untouched.",
    inputSchema: { type: 'object', properties: item, required: ['id'] },
    execute: async (input) => {
      inbox.remove(find(input.id).id);
      return { removed: input.id };
    },
  },
];

/** The browser's WebMCP host, where it has one. */
export function modelContext(): ModelContext | undefined {
  const context =
    (document as { modelContext?: ModelContext }).modelContext ??
    (navigator as { modelContext?: ModelContext }).modelContext;
  return typeof context?.registerTool === 'function' ? context : undefined;
}

/** Offer the tools where the browser supports it; the returned function withdraws them. */
export function registerAgentTools(): () => void {
  const context = modelContext();
  if (!context) return () => undefined;
  const controller = new AbortController();
  for (const tool of agentTools) {
    try {
      // A browser that refuses a tool must not take the interface down with it.
      void Promise.resolve(context.registerTool(tool, { signal: controller.signal })).catch(
        () => undefined,
      );
    } catch {
      // Same: registration is optional.
    }
  }
  return () => controller.abort();
}
