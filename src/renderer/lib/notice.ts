export function queuedNotice(count: number | undefined): string | undefined {
  if (count === undefined) {
    return undefined;
  }

  if (count === 0) {
    return '대기열에 새로 넣은 파일이 없습니다.';
  }

  return `파일 ${count}개를 대기열에 넣었습니다.`;
}
