import { useEffect, useState } from 'react';
import type { ExpressionPreview } from '../../../shared/ipc/index.ts';
import type { Pipeline } from '../../../shared/pipeline/index.ts';
import { errorMessage } from '@/lib/error';
import { cn } from '@/lib/utils';

const DELAY_MS = 300;

interface Props {
  pipeline: Pipeline;
  nodeId: string;
  optionKey: string;
}

export function LiveResult({ pipeline, nodeId, optionKey }: Props) {
  const [result, setResult] = useState<ExpressionPreview>();

  useEffect(() => {
    let isStale = false;

    function show(next?: ExpressionPreview): void {
      if (!isStale) {
        setResult(next);
      }
    }

    const timer = setTimeout(() => {
      window.tagIn
        .previewExpression(pipeline, nodeId, optionKey)
        .then(show, (error: unknown) => show({ text: errorMessage(error), isError: true }));
    }, DELAY_MS);

    return () => {
      isStale = true;
      clearTimeout(timer);
    };
  }, [pipeline, nodeId, optionKey]);

  if (result === undefined) {
    return null;
  }

  return (
    <div className="flex flex-col gap-0.5 text-xs text-muted-foreground">
      <p
        className={cn(
          'max-h-24 overflow-y-auto break-all whitespace-pre-wrap',
          result.isError && 'text-destructive',
        )}
      >
        {result.text}
      </p>
      {result.file !== undefined && <p className="break-all">{result.file} 파일로 계산했습니다</p>}
    </div>
  );
}
