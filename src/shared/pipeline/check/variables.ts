import { expressionResult } from '../../template/index.ts';
import type { StaticType } from '../../expression/index.ts';
import { loopBodies, loopTypesAt } from '../loops.ts';
import { declaredNames } from '../names.ts';
import type { PipelineNode } from '../types.ts';
import { scopeTypesOf, variableTypesOf } from '../variables.ts';
import type { Finding, PipelineCheck } from './types.ts';

function addProblem(declared: StaticType, given: StaticType): string | undefined {
  if (declared === 'list' || given === 'any') {
    return undefined;
  }

  if (declared === 'number' || declared === 'text') {
    return given === declared
      ? undefined
      : `${declared} 변수에는 같은 타입의 값만 더할 수 있습니다`;
  }

  return '참/거짓과 맵 변수에는 더하기를 쓸 수 없습니다';
}

function assignProblem(name: string, declared: StaticType, given: StaticType): string | undefined {
  if (given === 'any' || given === declared) {
    return undefined;
  }

  return `변수 '${name}'(${declared})에 ${given} 값을 넣을 수 없습니다`;
}

function operationProblem(
  node: PipelineNode,
  name: string,
  declared: StaticType,
  given: StaticType,
): string | undefined {
  if (node.options.operation === 'add') {
    return addProblem(declared, given);
  }

  return assignProblem(name, declared, given);
}

function setFindings(
  node: PipelineNode,
  types: Record<string, StaticType>,
  names: Set<string>,
  declaredTypes: Record<string, StaticType>,
): Finding[] {
  const name = String(node.options.name);

  if (!Object.hasOwn(declaredTypes, name)) {
    return [{ nodeId: node.id, message: `변수 '${name}'를 선언하지 않았습니다` }];
  }

  if (node.options.operation === 'delete') {
    return [];
  }

  const scope = { allowCounter: false, declared: names, variables: types };
  const result = expressionResult(String(node.options.value), scope);

  if (result.error !== undefined) {
    return [{ nodeId: node.id, message: `값: ${result.error.message}` }];
  }

  const given = result.type as StaticType;
  const declared = types[name];
  const message = operationProblem(node, name, declared, given);

  return message === undefined ? [] : [{ nodeId: node.id, message }];
}

const RESULT_TYPES: Record<string, Record<string, StaticType>> = {
  readFile: { into: 'text' },
  readTable: { into: 'list' },
  listFiles: { into: 'list' },
  pdf: { into: 'text', pageCountInto: 'number' },
  transformTable: { into: 'list' },
  summarizeTable: { into: 'list' },
};

interface TableField {
  key: string;
  label: string;
  expected: 'list' | 'boolean';
  usesRow?: true;
}

const TABLE_FIELDS: Record<string, TableField[]> = {
  writeTable: [
    { key: 'rows', label: '행 목록', expected: 'list' },
    { key: 'columns', label: '열 순서 목록', expected: 'list' },
  ],
  transformTable: [
    { key: 'rows', label: '행 목록', expected: 'list' },
    { key: 'filter', label: '거를 조건', expected: 'boolean', usesRow: true },
    { key: 'distinct', label: '중복 기준 열 목록', expected: 'list' },
  ],
  summarizeTable: [
    { key: 'rows', label: '행 목록', expected: 'list' },
    { key: 'groupBy', label: '묶을 열 목록', expected: 'list' },
  ],
};

const EXPECTED_MESSAGES = {
  list: '목록이어야 합니다',
  boolean: '참이나 거짓이어야 합니다',
};

function readFindings(node: PipelineNode, declaredTypes: Record<string, StaticType>): Finding[] {
  const results = Object.entries(RESULT_TYPES[node.type]);
  const chosen = results.filter(([key]) => node.options[key] !== undefined);

  return chosen.flatMap(([key, expected]) => {
    const name = String(node.options[key]);

    if (!Object.hasOwn(declaredTypes, name)) {
      return [{ nodeId: node.id, message: `변수 '${name}'를 선언하지 않았습니다` }];
    }

    if (declaredTypes[name] === expected) {
      return [];
    }

    const message = `변수 '${name}'(${declaredTypes[name]})에 ${expected} 값을 넣을 수 없습니다`;

    return [{ nodeId: node.id, message }];
  });
}

function tableFindings(
  node: PipelineNode,
  types: Record<string, StaticType>,
  names: Set<string>,
): Finding[] {
  const chosen = TABLE_FIELDS[node.type].filter(({ key }) => node.options[key] !== undefined);

  return chosen.flatMap(({ key, label, expected, usesRow }) => {
    const variables: Record<string, StaticType> = usesRow ? { ...types, row: 'map' } : types;
    const scope = { allowCounter: false, declared: names, variables };
    const result = expressionResult(String(node.options[key]), scope);

    if (result.error !== undefined) {
      return [{ nodeId: node.id, message: `${label}: ${result.error.message}` }];
    }

    if (result.type === expected || result.type === 'any') {
      return [];
    }

    return [{ nodeId: node.id, message: `${label}: ${EXPECTED_MESSAGES[expected]}` }];
  });
}

export const variableCheck: PipelineCheck = {
  id: 'variable',
  level: 'block',
  run: (pipeline): Finding[] => {
    const types = scopeTypesOf(pipeline);
    const names = declaredNames(pipeline.nodes);
    const sets = pipeline.nodes.filter((node) => node.type === 'set');

    const bodies = loopBodies(pipeline);
    const declaredTypes = variableTypesOf(pipeline.variables);

    const reads = pipeline.nodes.filter((node) => Object.hasOwn(RESULT_TYPES, node.type));
    const readProblems = reads.flatMap((node) => readFindings(node, declaredTypes));

    const setProblems = sets.flatMap((node) => {
      const scoped = { ...types, ...loopTypesAt(bodies, node.id) };

      return setFindings(node, scoped, names, declaredTypes);
    });

    const tables = pipeline.nodes.filter((node) => Object.hasOwn(TABLE_FIELDS, node.type));
    const tableProblems = tables.flatMap((node) => {
      const scoped = { ...types, ...loopTypesAt(bodies, node.id) };

      return tableFindings(node, scoped, names);
    });

    return [...setProblems, ...readProblems, ...tableProblems];
  },
};
