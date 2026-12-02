// A fake ACP agent used by the tests. Keeps per-session turn counts so multi-turn chat can be tested.
import { createInterface } from 'node:readline';
const send = (m) => process.stdout.write(JSON.stringify(m) + '\n');
let turns = 0;
let cwd = '';
createInterface({ input: process.stdin }).on('line', (line) => {
  const m = JSON.parse(line);
  if (m.method === 'initialize') send({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: 1, agentCapabilities: {} } });
  else if (m.method === 'session/new') {
    cwd = m.params?.cwd ?? '';
    send({ jsonrpc: '2.0', id: m.id, result: { sessionId: 'stub-1' } });
  } else if (m.method === 'session/prompt') {
    const text = m.params?.prompt?.[0]?.text ?? '';
    const up = (update) => send({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: 'stub-1', update } });
    turns++;
    if (text.startsWith('chat:')) {
      up({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: `turn ${turns} in ${cwd}: ` } });
      up({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: text.slice(5).trim() } });
    } else {
      up({ sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'thinking' } });
      up({ sessionUpdate: 'tool_call', toolCallId: 't1', title: 'Read file', kind: 'read', status: 'completed' });
      up({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: '{"overall": 80, ' } });
      up({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: '"verdict": "success"}' } });
    }
    send({ jsonrpc: '2.0', id: m.id, result: { stopReason: 'end_turn' } });
  }
});
