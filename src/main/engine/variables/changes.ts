import { isDeepStrictEqual } from 'node:util';
import { jsonText, type Value } from '../../../shared/expression/index.ts';
import type { StepValues, VariableChange } from '../../../shared/ipc/index.ts';

const VALUE_TEXT_LIMIT = 2000;
const TOTAL_TEXT_LIMIT = 200_000;
const FIRST_HIGH_SURROGATE = 0xd800;
const LAST_HIGH_SURROGATE = 0xdbff;

export interface ChangeBudget {
  remaining: number;
  isOmissionSaved: boolean;
}

function sizeOf({ name, value }: VariableChange): number {
  return name.length + value.length;
}

export function createChangeBudget(recorded: readonly StepValues[] = []): ChangeBudget {
  if (recorded.some((step) => step.variablesOmitted)) {
    return { remaining: 0, isOmissionSaved: true };
  }

  const changes = recorded.flatMap((step) => step.variables ?? []);
  const used = changes.reduce((total, change) => total + sizeOf(change), 0);

  return { remaining: TOTAL_TEXT_LIMIT - used, isOmissionSaved: false };
}

export function cutValueText(text: string): string {
  const last = text.charCodeAt(VALUE_TEXT_LIMIT - 1);
  const splitsPair = last >= FIRST_HIGH_SURROGATE && last <= LAST_HIGH_SURROGATE;

  return text.slice(0, splitsPair ? VALUE_TEXT_LIMIT - 1 : VALUE_TEXT_LIMIT);
}

function describe(name: string, value: Value): VariableChange {
  const text = typeof value === 'string' ? value : jsonText(value);

  if (text.length <= VALUE_TEXT_LIMIT) {
    return { name, value: text };
  }

  return { name, value: cutValueText(text), truncated: true };
}

export function trackChanges(start: Record<string, Value>, budget: ChangeBudget) {
  let previous = new Map(Object.entries(start));

  return (variables: Record<string, Value>): StepValues => {
    const current = new Map(Object.entries(variables));
    const changes: VariableChange[] = [];
    let omitted = false;

    for (const [name, value] of current) {
      if (previous.has(name) && isDeepStrictEqual(previous.get(name), value)) {
        continue;
      }

      if (budget.remaining <= 0) {
        omitted = true;

        break;
      }

      const change = describe(name, value);
      const size = sizeOf(change);

      if (size > budget.remaining) {
        budget.remaining = 0;
        omitted = true;

        break;
      }

      budget.remaining -= size;
      changes.push(change);
    }

    previous = current;

    return {
      ...(changes.length > 0 && { variables: changes }),
      ...(omitted && { variablesOmitted: true }),
    };
  };
}
