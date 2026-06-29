import { Agent } from '@mastra/core/agent';
import { InMemoryStore } from '@mastra/core/storage';
import { Memory } from '@mastra/memory';

const usage = {
  inputTokens: 1,
  outputTokens: 1,
  totalTokens: 2,
};

const mockModel = {
  specificationVersion: 'v2',
  provider: 'mock',
  modelId: 'mock-model',
  supportedUrls: {},

  async doGenerate() {
    return {
      content: [{ type: 'text', text: 'normal assistant response' }],
      finishReason: 'stop',
      usage,
      warnings: [],
      response: {
        id: 'mock-response',
        modelId: 'mock-model',
        timestamp: new Date(),
      },
    };
  },

  async doStream() {
    const id = 'text-1';

    return {
      stream: new ReadableStream({
        start(controller) {
          controller.enqueue({ type: 'stream-start', warnings: [] });
          controller.enqueue({ type: 'response-metadata', id: 'mock-response', modelId: 'mock-model', timestamp: new Date() });
          controller.enqueue({ type: 'text-start', id });
          controller.enqueue({ type: 'text-delta', id, delta: 'normal assistant response' });
          controller.enqueue({ type: 'text-end', id });
          controller.enqueue({ type: 'finish', finishReason: 'stop', usage });
          controller.close();
        },
      }),
      response: { headers: {} },
    };
  },
};

let unhandledReason = null;
let finished = false;

function finish(code) {
  if (finished) return;
  finished = true;
  setTimeout(() => process.exit(code), 50).unref?.();
}

process.once('unhandledRejection', reason => {
  unhandledReason = reason;
  console.error('UNHANDLED_REJECTION');
  console.error(reason);
  console.log('unhandledRejectionSeen =', true);
  finish(1);
});

const memory = new Memory({
  storage: new InMemoryStore(),
  options: {
    generateTitle: true,
    lastMessages: 10,
  },
});

const originalCreateThread = memory.createThread.bind(memory);
memory.createThread = async args => {
  if (args?.title === 'Generated thread title') {
    throw new Error('simulated title persistence failure');
  }

  return originalCreateThread(args);
};

const agent = new Agent({
  id: 'repro-agent',
  name: 'repro-agent',
  instructions: 'Reply briefly.',
  model: mockModel,
  memory,
});

agent.genTitle = async () => 'Generated thread title';

const result = await agent.stream('hello', {
  memory: {
    thread: 'thread-1',
    resource: 'user-1',
  },
});

await result.text;
await new Promise(resolve => setTimeout(resolve, 250));

if (!unhandledReason) {
  console.log('unhandledRejectionSeen =', false);

  finish(0);
}
