import { z } from 'zod';
import { LIST_ITEM_LIMIT, LIST_TEXT_LIMIT, NUMBER_RANGES } from '../../../shared/runtime/index.ts';
import {
  cleanExtension,
  KIND_EXTENSION_LIMIT,
  KIND_EXTENSION_PATTERN,
  KIND_NAMES,
} from '../../../shared/template/index.ts';

const EXTENSION = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^\.[^\\/\s]+$/)
  .max(LIST_TEXT_LIMIT);

const NAME = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[^\\/]+$/)
  .max(LIST_TEXT_LIMIT);

const KIND_EXTENSION = z
  .string()
  .overwrite(cleanExtension)
  .regex(KIND_EXTENSION_PATTERN)
  .max(LIST_TEXT_LIMIT);

const KIND_EXTENSIONS = z
  .record(z.enum(KIND_NAMES), z.array(KIND_EXTENSION).max(KIND_EXTENSION_LIMIT))
  .refine(
    (kindExtensions) => {
      const extensions = Object.values(kindExtensions).flat();

      return new Set(extensions).size === extensions.length;
    },
    { error: '한 확장자는 한 종류에만 둘 수 있습니다' },
  );

function numberOf(key: keyof typeof NUMBER_RANGES) {
  const { min, max } = NUMBER_RANGES[key];

  return z.int().min(min).max(max);
}

export const RUNTIME = z.strictObject({
  stableMs: numberOf('stableMs'),
  extraTemporaryExtensions: z.array(EXTENSION).max(LIST_ITEM_LIMIT),
  extraIgnoredNames: z.array(NAME).max(LIST_ITEM_LIMIT),
  runLimit: numberOf('runLimit'),
  heavyLimit: numberOf('heavyLimit'),
  lockRetries: numberOf('lockRetries'),
  zipEntryLimit: numberOf('zipEntryLimit'),
  zipSizeLimitGb: numberOf('zipSizeLimitGb'),
  previewLimit: numberOf('previewLimit'),
  gateFailBlock: numberOf('gateFailBlock'),
  gateFailWarn: numberOf('gateFailWarn'),
  gateTrashBlock: numberOf('gateTrashBlock'),
  gateTrashWarn: numberOf('gateTrashWarn'),
  gateUnchangedWarn: numberOf('gateUnchangedWarn'),
  gateCollisionWarn: numberOf('gateCollisionWarn'),
  gateSeconds: numberOf('gateSeconds'),
  kindExtensions: KIND_EXTENSIONS,
});

export const STORED_RUNTIME = RUNTIME.partial();
