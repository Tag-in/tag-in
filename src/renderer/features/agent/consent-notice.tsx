import { ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CONSENT_NOTICE_POINTS, CONSENT_NOTICE_TITLE } from '../../../shared/agent/index.ts';

interface Props {
  label: string;
  onAgree: () => void;
  disabled?: boolean;
  variant?: 'default' | 'outline';
}

export function ConsentNotice({ label, onAgree, disabled = false, variant = 'default' }: Props) {
  return (
    <div className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 text-base font-medium">
        <ShieldCheck aria-hidden className="size-4 shrink-0" />
        {CONSENT_NOTICE_TITLE}
      </h2>
      <ul className="flex list-disc flex-col gap-1.5 pl-5 text-muted-foreground">
        {CONSENT_NOTICE_POINTS.map((point) => (
          <li key={point}>{point}</li>
        ))}
      </ul>
      <div>
        <Button disabled={disabled} onClick={onAgree} variant={variant}>
          {label}
        </Button>
      </div>
    </div>
  );
}
