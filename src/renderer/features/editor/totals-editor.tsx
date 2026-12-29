import { Plus, Trash2 } from 'lucide-react';
import { TOTAL_METHODS, type TableTotal } from '../../../shared/pipeline/index.ts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';

const METHOD_OPTIONS = Object.entries(TOTAL_METHODS).map(([value, label]) => {
  return { value, label };
});

interface Props {
  label: string;
  totals: TableTotal[] | undefined;
  onChange: (totals: TableTotal[]) => void;
}

export function TotalsEditor({ label, totals, onChange }: Props) {
  const current = totals ?? [];

  function change(index: number, total: TableTotal): void {
    onChange(current.map((each, other) => (other === index ? total : each)));
  }

  return (
    <fieldset className="flex flex-col gap-3">
      <legend>{label}</legend>
      <p className="text-xs text-muted-foreground">
        묶은 그룹마다 계산합니다. 하나 이상 있어야 하며, 결과 열 이름은 비울 수 없습니다.
      </p>
      {current.map((total, index) => (
        <div key={index} className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <Select
              aria-label={`${index + 1}번째 계산 방법`}
              className="w-full"
              onValueChange={(method) =>
                change(index, { ...total, method: method as TableTotal['method'] })
              }
              options={METHOD_OPTIONS}
              value={total.method}
            />
            <Button
              aria-label={`${index + 1}번째 계산 삭제`}
              onClick={() => onChange(current.filter((_, other) => other !== index))}
              size="icon-sm"
              variant="ghost"
            >
              <Trash2 aria-hidden className="size-4" />
            </Button>
          </div>
          {total.method !== 'count' && (
            <Input
              aria-label={`${index + 1}번째 계산할 열 이름`}
              onChange={(event) => change(index, { ...total, column: event.target.value })}
              placeholder="계산할 열 이름"
              value={total.column ?? ''}
            />
          )}
          <Input
            aria-label={`${index + 1}번째 결과 열 이름`}
            onChange={(event) => change(index, { ...total, header: event.target.value })}
            placeholder="결과 열 이름"
            value={total.header}
          />
        </div>
      ))}
      <Button
        onClick={() => onChange([...current, { method: 'count', header: '' }])}
        variant="outline"
      >
        <Plus aria-hidden className="size-4" />
        계산 추가
      </Button>
    </fieldset>
  );
}
