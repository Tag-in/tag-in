import { win32 } from 'node:path';

export function systemTool(name: string, environment: NodeJS.ProcessEnv = process.env): string {
  const root = environment.SystemRoot ?? 'C:\\Windows';

  return win32.join(root, 'System32', name);
}
