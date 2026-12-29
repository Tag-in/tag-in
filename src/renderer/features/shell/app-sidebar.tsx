import { CircleAlert, CirclePause, CirclePlus, Eye, Pause, Play } from 'lucide-react';
import type { Snapshot } from '../../../shared/ipc/index.ts';
import { TagInLogo } from '@/components/tag-in-logo';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar';
import { CreatePipeline } from '../create-pipeline.tsx';
import { failureLabel } from './failure-count.ts';
import { useFailureCount } from './use-failure-count.ts';
import { GROUPS, type View } from './views.ts';

interface Props {
  snapshot?: Snapshot;
  view: View;
  run: (command: () => Promise<unknown>) => void;
  onOpen: (view: View) => void;
  load: (query: () => Promise<unknown>) => void;
}

function WatchStatus({ snapshot, run }: Pick<Props, 'run'> & { snapshot: Snapshot }) {
  const { isOpen } = useSidebar();
  const isPaused = snapshot.paused === true;
  const isBroken = snapshot.monitorError !== undefined;
  const enabled = snapshot.pipelines.filter((pipeline) => pipeline.enabled).length;
  const label = isPaused ? '감시 다시 시작' : '감시 일시정지';
  const Icon = isPaused ? Play : Pause;
  const toggle = () => run(() => window.tagIn.setPaused(!isPaused));

  if (!isOpen) {
    return (
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton aria-label={label} disabled={isBroken} onClick={toggle} title={label}>
            <Icon aria-hidden />
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    );
  }

  return (
    <Card className="shadow-none" size="sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {isPaused && <CirclePause aria-hidden className="size-4 text-warning" />}
          {!isPaused && <Eye aria-hidden className="size-4 text-success" />}
          {isPaused ? '감시 일시정지' : '감시 중'}
        </CardTitle>
        <CardDescription>켜진 파이프라인 {enabled}개</CardDescription>
      </CardHeader>
      <CardContent>
        <Button className="w-full" disabled={isBroken} onClick={toggle} size="sm" variant="outline">
          <Icon aria-hidden />
          {label}
        </Button>
      </CardContent>
    </Card>
  );
}

export function AppSidebar({ snapshot, view, run, onOpen, load }: Props) {
  const failureCount = useFailureCount(snapshot, view === 'history', load);

  const counts: Partial<Record<View, number>> = {
    pipelines: snapshot?.pipelines.length,
    history: snapshot?.queue.length || undefined,
  };

  const waitingCount = counts.history;
  const failures = failureCount > 0 ? failureLabel(failureCount) : undefined;
  const waitingName = waitingCount === undefined ? '' : `, 대기열 ${waitingCount}개`;
  const failureName =
    failures === undefined ? undefined : `실행 기록, 새 실패 ${failures}개${waitingName}`;

  return (
    <Sidebar>
      <SidebarHeader>
        <div className="flex h-8 items-center overflow-hidden px-2">
          <TagInLogo className="h-6 w-auto max-w-none shrink-0 translate-y-[1.5px] -translate-x-[0.86px]" />
        </div>
      </SidebarHeader>

      <SidebarContent aria-label="주 메뉴">
        <SidebarGroup>
          <SidebarMenu>
            <SidebarMenuItem>
              <CreatePipeline run={run}>
                <SidebarMenuButton
                  className="bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground"
                  title="새 파이프라인"
                >
                  <CirclePlus aria-hidden />
                  <span>새 파이프라인</span>
                </SidebarMenuButton>
              </CreatePipeline>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>

        {GROUPS.map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
            <SidebarMenu>
              {group.views.map(({ id, label, Icon }) => {
                const name = id === 'history' ? failureName : undefined;

                return (
                  <SidebarMenuItem key={id}>
                    <SidebarMenuButton
                      aria-current={view === id ? 'page' : undefined}
                      aria-label={name}
                      isActive={view === id}
                      onClick={() => onOpen(id)}
                      title={name ?? label}
                    >
                      <Icon aria-hidden />
                      <span>{label}</span>
                    </SidebarMenuButton>
                    {(counts[id] !== undefined || name !== undefined) && (
                      <SidebarMenuBadge aria-hidden={name !== undefined} className="gap-2">
                        {name !== undefined && (
                          <span className="flex items-center gap-0.5 rounded-md bg-destructive px-1 text-destructive-foreground">
                            <CircleAlert aria-hidden className="size-3" />
                            {failures}
                          </span>
                        )}
                        {counts[id]}
                      </SidebarMenuBadge>
                    )}
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter>
        {snapshot !== undefined && <WatchStatus run={run} snapshot={snapshot} />}
      </SidebarFooter>
    </Sidebar>
  );
}
