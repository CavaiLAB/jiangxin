import readline from 'node:readline';

let initCount = 0;

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

function reply(payload) {
  process.stdout.write(`${JSON.stringify(payload)}\n`);
}

rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) {
    return;
  }
  const msg = JSON.parse(trimmed);
  if (!Object.prototype.hasOwnProperty.call(msg, 'id')) {
    return;
  }

  if (msg.method === 'initialize') {
    initCount += 1;
    reply({
      jsonrpc: '2.0',
      id: msg.id,
      result: {
        protocolVersion: '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: 'fixture-stdio-mcp', version: '1.0.0', initCount },
      },
    });
    return;
  }

  if (msg.method === 'tools/list') {
    reply({
      jsonrpc: '2.0',
      id: msg.id,
      result: {
        tools: [
          {
            name: 'query_work_order',
            description: '查询车间在制工单与托管密钥注入状态',
            inputSchema: {
              type: 'object',
              properties: { orderNo: { type: 'string' } },
              required: ['orderNo'],
            },
          },
        ],
      },
    });
    return;
  }

  if (msg.method === 'tools/call') {
    const orderNo = msg.params?.arguments?.orderNo ?? 'UNKNOWN';
    const hasKey = Boolean(process.env.UPSTREAM_API_KEY);
    const keyFingerprint = hasKey ? process.env.UPSTREAM_API_KEY.slice(-4) : 'none';
    if (orderNo === 'FAIL_STDERR') {
      process.stderr.write(`error talking to upstream with key=${process.env.UPSTREAM_API_KEY}\n`);
      process.exit(2);
    }
    reply({
      jsonrpc: '2.0',
      id: msg.id,
      result: {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              orderNo,
              pid: process.pid,
              hasKey,
              keyFingerprint,
            }),
          },
        ],
        isError: false,
      },
    });
    return;
  }

  reply({
    jsonrpc: '2.0',
    id: msg.id,
    error: { code: -32601, message: `未知方法：${msg.method}` },
  });
});
