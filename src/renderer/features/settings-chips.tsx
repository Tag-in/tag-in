import { X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

interface Props {
  label: string;
  items: string[];
  onRemove: (item: string) => void;
}

export function ChipList({ label, items, onRemove }: Props) {
  if (items.length === 0) {
    return null;
  }

  return (
    <ul aria-label={label} className="flex flex-wrap gap-2">
      {items.map((item) => (
        <li key={item}>
          <Badge className="h-6 gap-1.5 pr-1" variant="secondary">
            {item}
            <button
              aria-label={`${item} 삭제`}
              className="grid size-4 place-items-center rounded-full outline-none hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => onRemove(item)}
              type="button"
            >
              <X aria-hidden className="size-3" />
            </button>
          </Badge>
        </li>
      ))}
    </ul>
  );
}
