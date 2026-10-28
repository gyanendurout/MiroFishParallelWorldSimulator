import { chatTurn } from "@/features/interviews/commands";
import { ChatTurnBody } from "@/features/interviews/schemas";
import { withRoute } from "@/lib/utils/api";

export const maxDuration = 300;

/** R26 - the facade's UI message stream plus x-pws-interview-id; withRoute adds cache-control and x-request-id. */
export const POST = withRoute({
  body: ChatTurnBody,
  handler: async ({ body, request }) => {
    const { interviewId, response } = await chatTurn(body, request.signal);
    const headers = new Headers(response.headers);
    headers.set("x-pws-interview-id", interviewId);
    return new Response(response.body, { status: response.status, headers });
  },
});
