const env = require('../../config/env');

const groundedFallback = ({ question, facts }) => {
  if (!facts) {
    return 'I could not find an order associated with your account, so I cannot confirm its status or location.';
  }
  const locationText = facts.latestLocation
    ? `The latest recorded rider location was at latitude ${facts.latestLocation.latitude} and longitude ${facts.latestLocation.longitude}, last seen ${facts.latestLocation.lastSeenAt}.`
    : 'The latest rider location is unavailable.';
  const etaText =
    facts.estimatedEta && facts.estimatedEta.etaSeconds !== null
      ? ` The estimated ETA is ${facts.estimatedEta.etaSeconds} seconds (${facts.estimatedEta.label}).`
      : ' An estimated ETA is currently unavailable.';
  const riderText = facts.riderAssigned
    ? `A rider is assigned.`
    : 'No rider is currently assigned.';

  if (/late|delay|why/i.test(question)) {
    return `Order ${facts.orderId} is currently ${facts.status} and payment is ${facts.paymentStatus}. ${riderText} ${locationText}${etaText} I cannot determine a cause of delay beyond the recorded status.`;
  }
  return `Order ${facts.orderId} is currently ${facts.status}; payment status is ${facts.paymentStatus}. ${riderText} ${locationText}${etaText}`;
};

const mockProvider = async ({ question, facts }) => ({
  answer: groundedFallback({ question, facts }),
  provider: 'mock',
});

const openAiProvider = async ({
  question,
  facts,
  fetchImpl = fetch,
  apiKey = env.openaiApiKey,
  baseUrl = env.supportAi.baseUrl,
  model = env.supportAi.model,
}) => {
  if (!apiKey) throw new Error('OpenAI API key is unavailable');
  const response = await fetchImpl(`${baseUrl.replace(/\/+$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      messages: [
        {
          role: 'system',
          content:
            'Answer only from the provided JSON facts. Never infer or invent order status, payment, rider, location or ETA. If a fact is unavailable, explicitly say that it is unavailable. Label every ETA as an estimate.',
        },
        {
          role: 'user',
          content: JSON.stringify({ question, facts }),
        },
      ],
    }),
  });
  if (!response.ok) throw new Error(`LLM provider returned ${response.status}`);
  const body = await response.json();
  const answer = body.choices?.[0]?.message?.content;
  if (typeof answer !== 'string' || answer.trim().length === 0) {
    throw new Error('LLM provider returned no answer');
  }
  return { answer: answer.trim(), provider: 'openai' };
};

const askProvider = async (input) => {
  try {
    if (env.supportAi.provider === 'openai') return await openAiProvider(input);
    return await mockProvider(input);
  } catch {
    return {
      answer: groundedFallback(input),
      provider: 'fallback',
    };
  }
};

module.exports = {
  groundedFallback,
  mockProvider,
  openAiProvider,
  askProvider,
};
