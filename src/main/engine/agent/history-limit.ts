export const HISTORY_LIMIT = 200_000;

export const SHRUNK_RESULT_NOTICE = '(오래된 결과를 줄였습니다)';

export interface ResultSlot {
  group: number;
  length: number;
}

export function pickResultsToShrink(totalLength: number, slots: readonly ResultSlot[]): number[] {
  const picked: number[] = [];

  if (totalLength <= HISTORY_LIMIT || slots.length === 0) {
    return picked;
  }

  const latestGroup = slots[slots.length - 1].group;
  let remaining = totalLength;

  for (const [index, slot] of slots.entries()) {
    if (remaining <= HISTORY_LIMIT || slot.group === latestGroup) {
      break;
    }

    if (slot.length > SHRUNK_RESULT_NOTICE.length) {
      remaining -= slot.length - SHRUNK_RESULT_NOTICE.length;
      picked.push(index);
    }
  }

  return picked;
}
