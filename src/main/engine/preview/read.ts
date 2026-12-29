import type { PipelineNode, Pipeline } from '../pipeline/index.ts';
import {
  listedNames,
  readFileText,
  readPdf,
  readTable,
  readTarget,
  storeRead,
} from '../runner/index.ts';
import type { RunScope } from '../variables/index.ts';
import type { VirtualFiles } from './virtual-files.ts';

const UNKNOWN_RESULT = '앞 단계가 바꾸는 파일이나 폴더를 읽는 결과는 실행해야 알 수 있습니다';

interface ReadPreview {
  pipeline: Pipeline;
  node: PipelineNode;
  current: string;
  original: string;
  isRewritten: boolean;
  allowedDirs: readonly string[];
  files: VirtualFiles;
  mark: number;
  scope: RunScope;
  isStopped: () => boolean;
}

async function previewList(preview: ReadPreview): Promise<string[]> {
  const { node, allowedDirs, files, mark, isStopped } = preview;
  const folder = String(node.options.folder);

  if (await files.isListingChanged(folder, mark)) {
    throw new Error(UNKNOWN_RESULT);
  }

  const listed = await files.folder(folder, allowedDirs, isStopped);
  const remaining: string[] = [];

  for (const path of listed) {
    if (!(await files.isGone(path))) {
      remaining.push(path);
    }
  }

  return listedNames(node, remaining);
}

async function assertKnownCurrent(preview: ReadPreview): Promise<void> {
  const { current, original, isRewritten, files } = preview;
  const isOriginalAppended = await files.isAppended(original);
  const isCurrentAppended = await files.isAppended(current);

  if (isRewritten || isOriginalAppended || isCurrentAppended) {
    throw new Error(UNKNOWN_RESULT);
  }
}

async function previewContent(preview: ReadPreview) {
  const { node, current, original, allowedDirs, files, mark } = preview;
  const read = node.type === 'readTable' ? readTable : readFileText;
  const target = await readTarget(node, current, original);

  if (node.options.source !== 'folder') {
    await assertKnownCurrent(preview);

    return read(node, target, original, allowedDirs);
  }

  const isChanged = await files.isVirtual(target, mark);
  const isAppended = await files.isAppended(target);

  if (isChanged || isAppended) {
    throw new Error(UNKNOWN_RESULT);
  }

  if (await files.isGone(target)) {
    throw new Error(`원본이 없습니다: ${target}`);
  }

  return read(node, target, target, allowedDirs);
}

export async function previewRead(preview: ReadPreview): Promise<void> {
  const { pipeline, node, current, original, allowedDirs, scope } = preview;

  if (node.type === 'pdf') {
    await assertKnownCurrent(preview);
    await readPdf(pipeline, node, current, original, allowedDirs, scope);

    return;
  }

  const value =
    node.type === 'listFiles' ? await previewList(preview) : await previewContent(preview);

  storeRead(pipeline, node, value, scope);
}
