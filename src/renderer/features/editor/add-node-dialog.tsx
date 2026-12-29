import { NODE_CATEGORIES, NODE_TYPES } from '../../../shared/pipeline/index.ts';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { NODE_DESCRIPTIONS, NODE_ICONS } from './node-style.ts';

const CHOICES = Object.entries(NODE_TYPES);

const GROUPS = Object.entries(NODE_CATEGORIES).map(([category, title]) => ({
  category,
  title,
  choices: CHOICES.filter(([, nodeType]) => nodeType.category === category),
}));

interface Props {
  isOpen: boolean;
  description: string;
  onClose: () => void;
  onPick: (type: string) => void;
  onCloseAutoFocus: (event: Event) => void;
}

export function AddNodeDialog({ isOpen, description, onClose, onPick, onCloseAutoFocus }: Props) {
  return (
    <Dialog onOpenChange={(open) => !open && onClose()} open={isOpen}>
      <DialogContent className="sm:max-w-xl" onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>노드 추가</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="flex max-h-[60vh] flex-col gap-4 overflow-y-auto p-0.5">
          {GROUPS.map(({ category, title, choices }) => (
            <section key={category} className="flex flex-col gap-2">
              <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>

              <div className="grid gap-2 sm:grid-cols-2">
                {choices.map(([type, { label }]) => {
                  const Icon = NODE_ICONS[type];

                  return (
                    <button
                      key={type}
                      className="flex items-start gap-3 rounded-lg bg-card p-3 text-left ring-1 ring-foreground/10 transition-colors outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
                      onClick={() => onPick(type)}
                      type="button"
                    >
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted">
                        <Icon aria-hidden className="size-4" />
                      </span>
                      <span className="flex flex-col gap-0.5">
                        <span className="font-medium">{label}</span>
                        <span className="text-xs text-muted-foreground">
                          {NODE_DESCRIPTIONS[type]}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
