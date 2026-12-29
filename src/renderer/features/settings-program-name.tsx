import { useState, type FormEvent } from 'react';
import { Pencil } from 'lucide-react';
import type { ProgramSummary } from '../../shared/ipc/index.ts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface Props {
  program: ProgramSummary;
  run: (command: () => Promise<unknown>) => void;
}

export function ProgramName({ program, run }: Props) {
  const [draft, setDraft] = useState<string>();

  function save(event: FormEvent): void {
    event.preventDefault();

    const name = draft?.trim() ?? '';

    if (name === '') {
      return;
    }

    if (name !== program.name) {
      run(() => window.tagIn.renameProgram(program.id, name));
    }

    setDraft(undefined);
  }

  if (draft === undefined) {
    return (
      <div className="flex items-center gap-1">
        <p className="truncate font-medium">{program.name}</p>
        <Button
          aria-label={`${program.name} 이름 변경`}
          className="size-6 shrink-0 text-muted-foreground"
          onClick={() => setDraft(program.name)}
          size="icon"
          variant="ghost"
        >
          <Pencil aria-hidden className="size-3.5" />
        </Button>
      </div>
    );
  }

  return (
    <form className="flex flex-wrap gap-2" onSubmit={save}>
      <Input
        aria-label="프로그램 이름"
        autoFocus
        className="max-w-64"
        maxLength={100}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            setDraft(undefined);
          }
        }}
        value={draft}
      />
      <Button disabled={draft.trim() === ''} type="submit" variant="outline">
        저장
      </Button>
      <Button onClick={() => setDraft(undefined)} type="button" variant="ghost">
        취소
      </Button>
    </form>
  );
}
