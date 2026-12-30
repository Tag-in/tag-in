import { readFile } from 'node:fs/promises';
import { parentPort, workerData } from 'node:worker_threads';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const PAGE_LIMIT = 50;

async function extract(path: string, limit: number, isWhole: boolean): Promise<string> {
  const data = new Uint8Array(await readFile(path));
  const task = getDocument({ data, verbosity: 0 });
  const document = await task.promise;
  const pages = Math.min(document.numPages, PAGE_LIMIT);
  let text = '';

  for (let number = 1; number <= pages && text.length < limit; number += 1) {
    const page = await document.getPage(number);
    const content = await page.getTextContent();

    for (const item of content.items) {
      if ('str' in item) {
        text += item.hasEOL ? `${item.str}\n` : `${item.str} `;
      }
    }
  }

  const isCut = document.numPages > PAGE_LIMIT || text.length > limit;

  await task.destroy();

  if (isWhole && isCut) {
    throw new Error('잘린 글자');
  }

  return text.slice(0, limit);
}

async function readPages(path: string, limit: number, range: string[]): Promise<string> {
  const data = new Uint8Array(await readFile(path));
  const task = getDocument({ data, verbosity: 0 });
  const document = await task.promise;
  const pageCount = document.numPages;
  const [first, last] = range.length === 0 ? [1, pageCount] : range.map(Number);
  const end = Math.min(last, pageCount);

  if (first > pageCount || end - first + 1 > PAGE_LIMIT) {
    throw new Error('읽을 수 없는 쪽 범위');
  }

  let text = '';

  for (let number = first; number <= end && text.length <= limit; number += 1) {
    const page = await document.getPage(number);
    const content = await page.getTextContent();

    for (const item of content.items) {
      if ('str' in item) {
        text += item.hasEOL ? `${item.str}\n` : `${item.str} `;
      }
    }
  }

  await task.destroy();

  if (text.length > limit) {
    throw new Error('잘린 글자');
  }

  return JSON.stringify({ text, pageCount });
}

async function describe(path: string): Promise<string> {
  const data = new Uint8Array(await readFile(path));
  const task = getDocument({ data, verbosity: 0 });
  const document = await task.promise;
  const { info } = await document.getMetadata();
  const fields = info as Record<string, unknown>;
  const result = {
    title: fields.Title,
    author: fields.Author,
    created: fields.CreationDate,
    pages: document.numPages,
  };

  await task.destroy();

  return JSON.stringify(result);
}

function run(path: string, argument: string, mode?: string, ...range: string[]): Promise<string> {
  if (argument === '--info') {
    return describe(path);
  }

  if (mode === '--pages') {
    return readPages(path, Number(argument), range);
  }

  return extract(path, Number(argument), mode === '--whole');
}

const [path, argument, mode, ...range] = workerData as string[];
const work = run(path, argument, mode, ...range);

work.then(
  (text) => {
    parentPort?.postMessage(text);
  },
  () => {
    parentPort?.postMessage(undefined);
  },
);
