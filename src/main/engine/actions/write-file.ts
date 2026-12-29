import { dirname, extname, join } from 'node:path';
import { Readable } from 'node:stream';
import {
  discard,
  moveFile,
  prepareDirectory,
  writeTemporary,
  type OnPlace,
} from '../safe-fs/index.ts';
import { fileValues, render } from '../template/index.ts';
import { cleanName } from './clean-name.ts';
import { encodeText } from './encoding.ts';
import { planTransfer } from './transfer.ts';
import type { ActionResult, WriteFileOptions } from './types.ts';

export async function planWriteFile(
  source: string,
  options: WriteFileOptions,
  statPath = source,
): Promise<{ target: string; content: string }> {
  const values = { ...(await fileValues(source, statPath)), counter: '' };
  const name = render(options.name, values, '파일 이름');
  const extension = extname(name);
  const stem = name.slice(0, name.length - extension.length);
  const directory = dirname(await planTransfer(source, options, statPath));
  const target = join(directory, cleanName(stem, extension));
  const content = render(options.content, values, '내용');

  return { target, content };
}

export async function createTextFile(
  source: string,
  plan: { target: string; content: string },
  options: Pick<WriteFileOptions, 'folder' | 'bom'>,
  allowedDirs: readonly string[],
  onPlace?: OnPlace,
): Promise<string> {
  const { target, content } = plan;

  await prepareDirectory(source, target, options.folder, allowedDirs);

  const temporary = await writeTemporary(dirname(target), async () => {
    return Readable.from([encodeText(content, options.bom)]);
  });

  try {
    return await moveFile(temporary, target, allowedDirs, async (placed) => {
      await onPlace?.(placed, temporary);
    });
  } catch (error) {
    await discard(temporary);

    throw error;
  }
}

export async function executeWriteFile(
  source: string,
  options: WriteFileOptions,
  allowedDirs: readonly string[],
  onPlace?: OnPlace,
): Promise<ActionResult> {
  const plan = await planWriteFile(source, options);
  const path = await createTextFile(source, plan, options, allowedDirs, onPlace);

  return { operation: 'writeFile', from: source, to: path };
}
