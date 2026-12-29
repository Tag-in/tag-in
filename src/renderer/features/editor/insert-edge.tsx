import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  type Edge,
  type EdgeProps,
} from '@xyflow/react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';

export type InsertEdge = Edge<{ label: string; onAdd: (button: HTMLElement) => void }, 'insert'>;

export function InsertEdgeLine(props: EdgeProps<InsertEdge>) {
  const { data, markerEnd, style, interactionWidth } = props;
  const [path, labelX, labelY] = getBezierPath(props);
  const position = `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`;

  return (
    <>
      <BaseEdge
        interactionWidth={interactionWidth}
        markerEnd={markerEnd}
        path={path}
        style={style}
      />

      <EdgeLabelRenderer>
        <Button
          aria-label={data!.label}
          className="nodrag nopan pointer-events-auto absolute z-[1001] rounded-full bg-card text-muted-foreground active:not-aria-[haspopup]:translate-y-0 dark:bg-card dark:hover:bg-muted"
          onClick={(event) => {
            event.stopPropagation();
            data!.onAdd(event.currentTarget);
          }}
          onKeyDown={(event) => event.stopPropagation()}
          size="icon-xs"
          style={{ transform: position }}
          title={data!.label}
          variant="outline"
        >
          <Plus aria-hidden />
        </Button>
      </EdgeLabelRenderer>
    </>
  );
}
