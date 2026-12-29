import { useState, type FormEvent } from 'react';
import { Plus, RotateCcw } from 'lucide-react';
import type { Preferences } from '../../shared/ipc/index.ts';
import { LIST_TEXT_LIMIT } from '../../shared/runtime/index.ts';
import {
  cleanExtension,
  DEFAULT_KIND_EXTENSIONS,
  KIND_EXTENSION_LIMIT,
  KIND_EXTENSION_PATTERN,
  KIND_NAMES,
  kindOf,
  type KindExtensions,
  type KindName,
} from '../../shared/template/index.ts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SettingsCard } from './settings-card.tsx';
import { ChipList } from './settings-chips.tsx';

interface Props {
  preferences: Preferences;
  run: (command: () => Promise<unknown>) => void;
}

function problemOf(extension: string, kind: KindName, kindExtensions: KindExtensions) {
  if (!KIND_EXTENSION_PATTERN.test(extension) || extension.length > LIST_TEXT_LIMIT) {
    return '확장자는 공백, 점, 경로 구분자 없이 적어 주세요. 예: jpg';
  }

  const owner = kindOf(extension, kindExtensions);

  if (KIND_NAMES.some((name) => name === owner)) {
    return `${extension} 확장자는 이미 "${owner}" 종류에 있습니다.`;
  }

  if (kindExtensions[kind].length >= KIND_EXTENSION_LIMIT) {
    return `한 종류에는 확장자를 ${KIND_EXTENSION_LIMIT}개까지 둘 수 있습니다.`;
  }

  return undefined;
}

function KindRow({ kind, preferences, run }: Props & { kind: KindName }) {
  const { kindExtensions } = preferences.execution;
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState<string>();
  const id = `kind-${kind}`;

  function change(extensions: string[]): void {
    const next = { ...kindExtensions, [kind]: extensions };

    run(() => window.tagIn.changePreferences({ execution: { kindExtensions: next } }));
  }

  function add(event: FormEvent): void {
    event.preventDefault();

    const extension = cleanExtension(draft);

    if (extension === '') {
      return;
    }

    const found = problemOf(extension, kind, kindExtensions);
    setProblem(found);

    if (found !== undefined) {
      return;
    }

    change([...kindExtensions[kind], extension]);
    setDraft('');
  }

  return (
    <div className="flex flex-col gap-3 border-t border-border px-4 py-3">
      <label className="font-medium" htmlFor={id}>
        {kind}
      </label>

      <form className="flex gap-2" onSubmit={add}>
        <Input
          aria-describedby={problem === undefined ? undefined : `${id}-problem`}
          aria-invalid={problem !== undefined}
          className="max-w-64"
          id={id}
          onChange={(event) => {
            setDraft(event.target.value);
            setProblem(undefined);
          }}
          placeholder="확장자"
          value={draft}
        />
        <Button aria-label={`${kind} 확장자 추가`} type="submit" variant="outline">
          <Plus aria-hidden className="size-4" />
          추가
        </Button>
      </form>

      {problem !== undefined && (
        <p className="text-destructive" id={`${id}-problem`} role="alert">
          {problem}
        </p>
      )}

      <ChipList
        items={kindExtensions[kind]}
        label={`${kind} 확장자`}
        onRemove={(item) => change(kindExtensions[kind].filter((candidate) => candidate !== item))}
      />
    </div>
  );
}

export function KindSettings({ preferences, run }: Props) {
  function reset(): void {
    const execution = { kindExtensions: DEFAULT_KIND_EXTENSIONS };

    run(() => window.tagIn.changePreferences({ execution }));
  }

  return (
    <SettingsCard
      action={
        <Button onClick={reset} variant="outline">
          <RotateCcw aria-hidden className="size-4" />
          기본값으로
        </Button>
      }
      description={
        '이름 변경의 ${kind}와 "종류" 조건이 쓰는 확장자를 정합니다. 어느 종류에도 없는 확장자는 "기타"입니다.'
      }
      title="파일 종류"
    >
      {KIND_NAMES.map((kind) => (
        <KindRow key={kind} kind={kind} preferences={preferences} run={run} />
      ))}
    </SettingsCard>
  );
}
