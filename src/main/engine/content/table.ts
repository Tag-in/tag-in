const ROW_LIMIT = 10000;

export interface TableOptions {
  delimiter: ',' | '\t';
  hasHeader: boolean;
}

interface Row {
  line: number;
  cells: string[];
}

function rowsOf(text: string, delimiter: string): Row[] {
  const rows: Row[] = [];
  let cells: string[] = [];
  let value = '';
  let line = 1;
  let startLine = 1;
  let isQuoted = false;
  let isClosed = false;

  function endCell(): void {
    cells.push(value);
    value = '';
    isClosed = false;
  }

  function endRow(): void {
    endCell();
    rows.push({ line: startLine, cells });
    cells = [];

    if (rows.length > ROW_LIMIT + 1) {
      throw new Error(`표의 데이터 행이 ${ROW_LIMIT}개를 넘습니다`);
    }
  }

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    const isLineEnd = character === '\n' || (character === '\r' && text[index + 1] === '\n');

    if (character === '\n') {
      line += 1;
    }

    if (isQuoted) {
      if (character !== '"') {
        value += character;
      } else if (text[index + 1] === '"') {
        value += '"';
        index += 1;
      } else {
        isQuoted = false;
        isClosed = true;
      }
    } else if (character === delimiter) {
      endCell();
    } else if (isLineEnd) {
      if (character === '\r') {
        index += 1;
        line += 1;
      }

      endRow();
      startLine = line;
    } else if (isClosed) {
      throw new Error(`${line}번째 줄: 닫는 따옴표 뒤에 다른 글자가 있습니다`);
    } else if (character === '"' && value === '') {
      isQuoted = true;
    } else {
      value += character;
    }
  }

  if (isQuoted) {
    throw new Error(`${startLine}번째 줄: 따옴표가 닫히지 않았습니다`);
  }

  const hasLastRow = value !== '' || cells.length > 0 || isClosed;

  if (hasLastRow) {
    endRow();
  }

  return rows;
}

export function parseTable(text: string, options: TableOptions): Map<string, string>[] {
  const rows = rowsOf(text, options.delimiter);

  if (rows.length === 0) {
    return [];
  }

  const width = rows[0].cells.length;
  const numbered = rows[0].cells.map((_, index) => `열${index + 1}`);
  const columns = options.hasHeader ? rows[0].cells : numbered;
  const data = options.hasHeader ? rows.slice(1) : rows;

  if (new Set(columns).size !== columns.length) {
    throw new Error('1번째 줄: 열 이름이 겹칩니다');
  }

  if (data.length > ROW_LIMIT) {
    throw new Error(`표의 데이터 행이 ${ROW_LIMIT}개를 넘습니다`);
  }

  return data.map(({ line, cells }) => {
    if (cells.length !== width) {
      throw new Error(`${line}번째 줄: 칸 수가 첫 줄과 다릅니다`);
    }

    return new Map(columns.map((column, index) => [column, cells[index]]));
  });
}
