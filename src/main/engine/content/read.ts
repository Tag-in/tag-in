import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Worker } from 'node:worker_threads';
import type { PageRange } from '../../../shared/pipeline/index.ts';

export const CONTENT_LIMIT = 1024 * 1024;

export const PDF_TIMEOUT_MS = 20000;

const WORKER = new URL('./pdf-worker.ts', import.meta.url);

const PDF_MEMORY_LIMIT_MB = 1024;

const BINARY_PROBE_BYTES = 8192;

const BYTE_ORDER_MARKS = [
  { bytes: [0xff, 0xfe], encoding: 'utf-16le' },
  { bytes: [0xfe, 0xff], encoding: 'utf-16be' },
];

async function readHead(path: string): Promise<{ bytes: Buffer; isTruncated: boolean }> {
  const { size } = await stat(path);
  const chunks: Buffer[] = [];

  if (size === 0) {
    return { bytes: Buffer.alloc(0), isTruncated: false };
  }

  for await (const chunk of createReadStream(path, { start: 0, end: CONTENT_LIMIT - 1 })) {
    chunks.push(chunk as Buffer);
  }

  return { bytes: Buffer.concat(chunks), isTruncated: size > CONTENT_LIMIT };
}

function decodeText(bytes: Buffer, isTruncated: boolean): string {
  const mark = BYTE_ORDER_MARKS.find(({ bytes: prefix }) => {
    return prefix.every((byte, index) => bytes[index] === byte);
  });

  if (mark !== undefined) {
    return new TextDecoder(mark.encoding).decode(bytes);
  }

  if (bytes.subarray(0, BINARY_PROBE_BYTES).includes(0)) {
    return '';
  }

  const decoded = new TextDecoder('utf-8').decode(bytes);
  const utf8 = isTruncated ? decoded.replace(/�{1,3}$/, '') : decoded;

  if (!utf8.includes('�')) {
    return utf8;
  }

  try {
    return new TextDecoder('euc-kr', { fatal: true }).decode(bytes);
  } catch {
    return utf8;
  }
}

function runPdfWorker(path: string, ...argumentList: string[]): Promise<string | undefined> {
  const worker = new Worker(WORKER, {
    workerData: [path, ...argumentList],
    resourceLimits: { maxOldGenerationSizeMb: PDF_MEMORY_LIMIT_MB },
  });

  return new Promise((resolve) => {
    const timer = setTimeout(() => finish(undefined), PDF_TIMEOUT_MS);

    function finish(output: string | undefined): void {
      clearTimeout(timer);
      void worker.terminate();
      resolve(output);
    }

    worker.once('message', finish);
    worker.once('error', () => finish(undefined));
    worker.once('exit', () => finish(undefined));
  });
}

async function extractPdf(path: string): Promise<string> {
  const text = await runPdfWorker(path, String(CONTENT_LIMIT));

  return text ?? '';
}

function isPdf(extension: string, bytes: Buffer): boolean {
  return extension.toLowerCase() === 'pdf' && bytes.subarray(0, 5).toString('latin1') === '%PDF-';
}

export interface PdfInfo {
  title?: string;
  author?: string;
  created?: Date;
  pages: number;
}

const PDF_DATE = /^D:(\d{4})(\d{2})?(\d{2})?/;

function pdfDate(value: unknown): Date | undefined {
  const found = typeof value === 'string' ? PDF_DATE.exec(value) : null;

  if (found === null) {
    return undefined;
  }

  const [, year, month = '01', day = '01'] = found;

  return new Date(Number(year), Number(month) - 1, Number(day));
}

function pdfText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

export async function readPdfInfo(path: string): Promise<PdfInfo | undefined> {
  const output = await runPdfWorker(path, '--info');

  try {
    const raw = JSON.parse(output ?? '') as Record<string, unknown>;

    return {
      title: pdfText(raw.title),
      author: pdfText(raw.author),
      created: pdfDate(raw.created),
      pages: typeof raw.pages === 'number' ? raw.pages : 0,
    };
  } catch {
    return undefined;
  }
}

export async function readContent(path: string, extension: string): Promise<string> {
  const { bytes, isTruncated } = await readHead(path).catch(() => ({
    bytes: Buffer.alloc(0),
    isTruncated: false,
  }));

  if (isPdf(extension, bytes)) {
    return extractPdf(path);
  }

  return decodeText(bytes, isTruncated);
}

function isDecodable(bytes: Buffer): boolean {
  const hasMark = BYTE_ORDER_MARKS.some(({ bytes: prefix }) => {
    return prefix.every((byte, index) => bytes[index] === byte);
  });

  if (hasMark) {
    return true;
  }

  if (bytes.subarray(0, BINARY_PROBE_BYTES).includes(0)) {
    return false;
  }

  return ['utf-8', 'euc-kr'].some((encoding) => {
    try {
      new TextDecoder(encoding, { fatal: true }).decode(bytes);

      return true;
    } catch {
      return false;
    }
  });
}

export async function readWholeContent(path: string, extension: string): Promise<string> {
  const { bytes, isTruncated } = await readHead(path);

  if (extension.toLowerCase() === 'pdf') {
    const extracted = await runPdfWorker(path, String(CONTENT_LIMIT), '--whole');

    if (extracted === undefined) {
      throw new Error(`PDF를 끝까지 읽지 못했습니다(50쪽, 1MiB까지, 암호·손상 불가): ${path}`);
    }

    return extracted;
  }

  if (isTruncated) {
    throw new Error(`파일이 1MiB를 넘어 읽지 않습니다: ${path}`);
  }

  if (!isDecodable(bytes)) {
    throw new Error(`텍스트 파일이 아니라 읽을 수 없습니다: ${path}`);
  }

  return decodeText(bytes, isTruncated);
}

export async function readPdfPages(
  path: string,
  range?: PageRange,
): Promise<{ text: string; pageCount: number }> {
  const bounds = range === undefined ? [] : [String(range.first), String(range.last)];
  const output = await runPdfWorker(path, String(CONTENT_LIMIT), '--pages', ...bounds);

  if (output === undefined) {
    throw new Error(
      `PDF를 읽지 못했습니다(한 번에 50쪽, 1MiB까지, 없는 쪽·암호·손상 불가): ${path}`,
    );
  }

  return JSON.parse(output) as { text: string; pageCount: number };
}
