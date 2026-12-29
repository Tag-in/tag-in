import type { Value } from '../../../shared/expression/index.ts';
import type { RunLog } from '../run-log/index.ts';
import { trackChanges, type ChangeBudget } from '../variables/index.ts';

export function createValueRecorder(
  log: RunLog,
  start: Record<string, Value>,
  budget: ChangeBudget,
) {
  const takeChanges = trackChanges(start, budget);

  return (stepId: number, variables: Record<string, Value>): void => {
    try {
      const changes = takeChanges(variables);
      const marksOmission = changes.variablesOmitted === true && !budget.isOmissionSaved;

      if (changes.variables !== undefined || marksOmission) {
        log.saveStepValues(stepId, { ...changes, variablesOmitted: marksOmission });
        budget.isOmissionSaved ||= marksOmission;
      }
    } catch {
      return;
    }
  };
}
