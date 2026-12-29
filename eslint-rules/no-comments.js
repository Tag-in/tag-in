export default {
  meta: {
    type: 'problem',
    docs: { description: '주석 금지' },
    schema: [],
    messages: {
      comment: '주석을 달지 않는다.',
    },
  },

  create(context) {
    return {
      Program() {
        const comments = context.sourceCode.getAllComments();

        for (const comment of comments) {
          context.report({ loc: comment.loc, messageId: 'comment' });
        }
      },
    };
  },
};
