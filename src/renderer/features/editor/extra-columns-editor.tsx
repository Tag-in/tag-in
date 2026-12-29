import { Plus, Trash2 } from 'lucide-react';
import type { RecordColumn } from '../../../shared/pipeline/index.ts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { VariableField } from './variable-field.tsx';
import type { VariableInfo } from './variables.ts';

interface Props {
  label: string;
  help: string;
  columns: RecordColumn[] | undefined;
  variables: readonly VariableInfo[];
  onChange: (columns: RecordColumn[] | undefined) => void;
}

export function ExtraColumnsEditor({ label, help, columns, variables, onChange }: Props) {
  const current = columns ?? [];

  function write(next: RecordColumn[]): void {
    onChange(next.length === 0 ? undefined : next);
  }

  function change(index: number, column: RecordColumn): void {
    write(current.map((each, other) => (other === index ? column : each)));
  }

  return (
    <fieldset className="flex flex-col gap-3">
      <legend>{label} (선택)</legend>
      <p className="text-xs text-muted-foreground">{help}</p>
      {current.map((column, index) => (
        <div key={index} className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <Input
              aria-label={`${index + 1}번째 열 머리글`}
              onChange={(event) => change(index, { ...column, header: event.target.value })}
              placeholder="머리글"
              value={column.header}
            />
            <Button
              aria-label={`${index + 1}번째 열 삭제`}
              onClick={() => write(current.filter((_, other) => other !== index))}
              size="icon-sm"
              variant="ghost"
            >
              <Trash2 aria-hidden className="size-4" />
            </Button>
          </div>
          <VariableField
            label={`${index + 1}번째 값`}
            onChange={(value) => change(index, { ...column, value })}
            value={column.value}
            variables={variables}
          />
        </div>
      ))}
      <Button onClick={() => write([...current, { header: '', value: '' }])} variant="outline">
        <Plus aria-hidden className="size-4" />열 추가
      </Button>
    </fieldset>
  );
}
