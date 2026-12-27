const schemas = require('../../src/modules/support/support.schema');
const {
  groundedFallback,
  mockProvider,
  askProvider,
  openAiProvider,
} = require('../../src/modules/support/llm.provider');
const { ask } = require('../../src/modules/support/support.service');

describe('support request validation', () => {
  it('accepts a question with an optional order ID', () => {
    expect(schemas.ask.parse({ question: 'Where is my order?' })).toEqual({
      question: 'Where is my order?',
    });
    expect(schemas.ask.parse({
      question: 'Why is it late?',
      orderId: 12,
    })).toEqual({
      question: 'Why is it late?',
      orderId: 12,
    });
  });

  it('rejects an empty question or unknown fields', () => {
    expect(schemas.ask.safeParse({ question: '  ' }).success).toBe(false);
    expect(schemas.ask.safeParse({ question: 'Help', secret: 'no' }).success).toBe(false);
  });
});

describe('support grounded provider', () => {
  const facts = {
    orderId: '42',
    status: 'PICKED_UP',
    paymentStatus: 'PAID',
    riderAssigned: true,
    riderId: '7',
    latestLocation: null,
    estimatedEta: null,
  };

  it('uses mock provider data without inventing location or ETA', async () => {
    const result = await mockProvider({
      question: 'Where is my order?',
      facts,
    });
    expect(result.provider).toBe('mock');
    expect(result.answer).toContain('PICKED_UP');
    expect(result.answer).toContain('PAID');
    expect(result.answer).toContain('latest rider location is unavailable');
    expect(result.answer).toContain('estimated ETA is currently unavailable');
  });

  it('returns a safe fallback when no order is found', () => {
    expect(groundedFallback({
      question: 'Where is my order?',
      facts: null,
    })).toContain('could not find an order');
  });

  it('requires tool calls before provider answer', async () => {
    const calls = [];
    const result = await ask({
      customerId: 10,
      question: 'Where is my order?',
      toolsImpl: {
        buildOrderContext: async () => ({
          toolCalls: ['findCustomerOrder', 'getOrderStatus', 'getPaymentStatus'],
          facts: { orderId: '42', status: 'READY', paymentStatus: 'PAID' },
        }),
      },
      provider: async ({ facts }) => {
        calls.push('provider');
        expect(facts.orderId).toBe('42');
        return { answer: 'Grounded answer', provider: 'test' };
      },
    });
    expect(calls).toEqual(['provider']);
    expect(result.orderId).toBe('42');
  });

  it('falls back safely when provider throws', async () => {
    const original = global.fetch;
    global.fetch = async () => {
      throw new Error('provider unavailable');
    };
    const result = await askProvider({
      question: 'Why is it late?',
      facts,
    });
    global.fetch = original;
    expect(result.provider).toBe('mock');
  });

  it('supports a mocked OpenAI-compatible provider response', async () => {
    const originalFetch = global.fetch;
    global.fetch = async () => ({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: 'The recorded status is PICKED_UP.' } }],
      }),
    });
    const result = await openAiProvider({
      question: 'Where is my order?',
      facts,
      fetchImpl: global.fetch,
      apiKey: 'test-only-key',
    });
    global.fetch = originalFetch;
    expect(result).toEqual({
      answer: 'The recorded status is PICKED_UP.',
      provider: 'openai',
    });
  });
});
