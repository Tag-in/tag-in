import exifr, { type Exifr } from 'exifr';

export interface PhotoInfo {
  takenAt?: Date;
  camera?: string;
  width: number;
  height: number;
}

const PHOTO_EXTENSIONS = [
  'jpg',
  'jpeg',
  'jfif',
  'tif',
  'tiff',
  'heic',
  'heif',
  'png',
  'webp',
  'avif',
];

const TAGS = [
  'DateTimeOriginal',
  'CreateDate',
  'Make',
  'Model',
  'ExifImageWidth',
  'ExifImageHeight',
  'ImageWidth',
  'ImageHeight',
];

function numberOf(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function dateOf(...values: unknown[]): Date | undefined {
  return values.find((value): value is Date => {
    return value instanceof Date && !Number.isNaN(value.getTime());
  });
}

function cameraOf(make: unknown, model: unknown): string | undefined {
  const brand = typeof make === 'string' ? make.trim() : '';
  const name = typeof model === 'string' ? model.trim() : '';

  if (name.startsWith(brand)) {
    return name === '' ? undefined : name;
  }

  return `${brand} ${name}`.trim();
}

export function isPhoto(extension: string): boolean {
  return PHOTO_EXTENSIONS.includes(extension.toLowerCase());
}

const PhotoReader = exifr.Exifr as unknown as typeof Exifr;

interface OpenedFile {
  file?: { close?: () => Promise<void> };
}

async function readTags(path: string): Promise<Record<string, unknown> | undefined> {
  const reader = new PhotoReader({ pick: TAGS, ihdr: true });

  try {
    await reader.read(path);

    return (await reader.parse()) as Record<string, unknown> | undefined;
  } finally {
    await (reader as OpenedFile).file?.close?.();
  }
}

export async function readPhoto(path: string, extension: string): Promise<PhotoInfo> {
  const empty = { width: 0, height: 0 };

  if (!isPhoto(extension)) {
    return empty;
  }

  const tags = await readTags(path).catch(() => undefined);

  if (typeof tags !== 'object' || tags === null) {
    return empty;
  }

  const width = numberOf(tags.ExifImageWidth) || numberOf(tags.ImageWidth);
  const height = numberOf(tags.ExifImageHeight) || numberOf(tags.ImageHeight);

  const takenAt = dateOf(tags.DateTimeOriginal, tags.CreateDate);
  const camera = cameraOf(tags.Make, tags.Model);

  return { takenAt, camera, width, height };
}
