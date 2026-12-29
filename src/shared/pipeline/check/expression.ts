import { templateIssue } from '../../template/index.ts';
import { loopBodies, loopTypesAt } from '../loops.ts';
import { declaredNames, rowTypesAt } from '../names.ts';
import { scopeTypesOf } from '../variables.ts';
import { NODE_TYPES, OPTION_CHECKS, TEMPLATE_INPUTS, templatesIn } from '../node-types/index.ts';
import type { Finding, PipelineCheck } from './types.ts';
import { waitProblem } from './wait.ts';

function describe(kind: string, message: string, name: string): string {
  if (kind === 'variable') {
    return `\${${name}}은 모르는 변수입니다. 변수 선언이나 값 추출 노드에서 만든 이름만 쓸 수 있습니다`;
  }

  return message;
}

export const expressionCheck: PipelineCheck = {
  id: 'expression',
  level: 'block',
  run: (pipeline): Finding[] => {
    const declared = declaredNames(pipeline.nodes);
    const globals = scopeTypesOf(pipeline);
    const bodies = loopBodies(pipeline);

    return pipeline.nodes.flatMap((node) => {
      const variables = { ...globals, ...loopTypesAt(bodies, node.id) };
      const fields = Object.entries(NODE_TYPES[node.type].options);

      return fields.flatMap(([key, field]) => {
        const value = node.options[key];

        if (node.type === 'wait' && key === 'seconds' && typeof value === 'string') {
          const message = waitProblem(value, { allowCounter: false, declared, variables });

          return message === undefined ? [] : [{ nodeId: node.id, message }];
        }

        const isTemplateInput = TEMPLATE_INPUTS.includes(field.input);

        if (!isTemplateInput && field.input !== 'extraColumns') {
          return [];
        }

        if (!OPTION_CHECKS[field.input](value, field)) {
          return [];
        }

        const scope = {
          allowCounter: field.input === 'template',
          declared,
          variables: { ...variables, ...rowTypesAt(node, field.input) },
        };

        return templatesIn(field.input, value).flatMap((template) => {
          const issue = templateIssue(template, scope);

          if (issue === undefined) {
            return [];
          }

          const name = issue.message.replace('모르는 변수입니다: ', '');
          const message = describe(issue.kind, issue.message, name);

          return [{ nodeId: node.id, message: `${field.label}: ${message}` }];
        });
      });
    });
  },
};
