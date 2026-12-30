import type { Session } from 'electron';

const ALLOWED_PERMISSION = 'clipboard-sanitized-write';

export function limitPermissions(
  session: Pick<Session, 'setPermissionCheckHandler' | 'setPermissionRequestHandler'>,
): void {
  session.setPermissionCheckHandler((_, permission) => permission === ALLOWED_PERMISSION);
  session.setPermissionRequestHandler((_, permission, respond) => {
    respond(permission === ALLOWED_PERMISSION);
  });
}
