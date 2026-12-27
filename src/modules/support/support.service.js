const tools = require('./support.tools');
const providers = require('./llm.provider');

const ask = async ({
  customerId,
  question,
  orderId,
  provider = providers.askProvider,
  toolsImpl = tools,
}) => {
  const context = await toolsImpl.buildOrderContext(customerId, orderId);
  const result = await provider({
    question,
    facts: context.facts,
  });
  return {
    answer: result.answer,
    orderId: context.facts?.orderId ?? null,
    provider: result.provider,
    toolCalls: context.toolCalls,
  };
};

module.exports = { ask };
