import { timingSafeEqual } from 'node:crypto';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { createNuviaMcpServer, getMcpConfig } from '@/lib/mcp/nuvia-mcp-server';

// Remote MCP endpoint for Claude's custom connectors: https://<your-app>/mcp/<NUVIA_MCP_TOKEN>
// The secret sits in the path because Claude's "Add custom connector" form has no field for headers.
// A Bearer header with the same token is also accepted, for tools like MCP Inspector.

export const runtime = 'nodejs';

function tokensMatch(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function handle(request: Request, ctx: { params: Promise<{ token: string }> }): Promise<Response> {
  const config = getMcpConfig();
  if (!config) {
    // Not set up on this deployment: behave as if the route doesn't exist.
    return new Response('Not found', { status: 404 });
  }

  const { token } = await ctx.params;
  const bearer = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  if (!tokensMatch(token, config.token) && !tokensMatch(bearer, config.token)) {
    return new Response('Not found', { status: 404 });
  }

  // Stateless: a fresh server and transport per request, which suits serverless hosting.
  const server = createNuviaMcpServer(config);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    // JSON responses are fully built before handleRequest resolves.
    void server.close();
  }
}

export const POST = handle;
export const GET = handle;
export const DELETE = handle;
