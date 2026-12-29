import type { StepValues } from '../../shared/ipc/index.ts';
import { cn } from '@/lib/utils';

interface Props extends StepValues {
  className: string;
}

export function StepVariables({ variables, variablesOmitted, className }: Props) {
  return (
    <>
      {variables !== undefined && (
        <details>
          <summary className="cursor-pointer rounded-sm text-xs text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">
            변수 {variables.length}개
          </summary>
          <dl
            className={cn(
              'mt-1 flex max-h-48 flex-col gap-2 overflow-auto rounded-md p-2 font-mono text-xs',
              className,
            )}
          >
            {variables.map(({ name, value, truncated }) => (
              <div key={name}>
                <dt className="break-all text-muted-foreground">{name}</dt>
                <dd className="break-all whitespace-pre-wrap">{value}</dd>
                {truncated && (
                  <dd className="font-sans text-muted-foreground">2,000자에서 잘렸습니다.</dd>
                )}
              </div>
            ))}
          </dl>
        </details>
      )}
      {variablesOmitted && (
        <p className="text-xs text-muted-foreground">변수 값이 너무 많아 나머지는 생략했습니다.</p>
      )}
    </>
  );
}
