import { afterEach, describe, expect, it, vi } from "vitest";
import { LiveLLMClient } from "../src/llm/live";
import { toolSpecs } from "../src/tools";

afterEach(() => vi.unstubAllGlobals());

function stubFetch(responseMessage: object) {
  const fetchMock = vi.fn(async () =>
    new Response(JSON.stringify({ id: "x", object: "chat.completion", created: 0, model: "gpt-test", choices: [{ index: 0, finish_reason: "stop", message: responseMessage }] }), { status: 200, headers: { "content-type": "application/json" } }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}
const sentBody = (f: ReturnType<typeof stubFetch>) => JSON.parse(((f.mock.calls[0] as any)[1] as RequestInit).body as string);

describe("LiveLLMClient (network stubbed)", () => {
  it("sends tools, maps tool-call history, and parses tool calls from the reply", async () => {
    const f = stubFetch({ role: "assistant", content: null, tool_calls: [{ id: "call_1", type: "function", function: { name: "search_emails", arguments: '{"query":"conference"}' } }] });
    const res = await new LiveLLMClient("sk-test", "gpt-test").chat({
      messages: [
        { role: "system", content: "sys" },
        { role: "user", content: "goal" },
        { role: "assistant", content: null, toolCalls: [{ id: "call_0", name: "get_email_context", arguments: '{"emailId":"1"}' }] },
        { role: "tool", toolCallId: "call_0", name: "get_email_context", content: '{"ok":true}' },
      ],
      tools: toolSpecs(),
    });
    expect(res.toolCalls).toEqual([{ id: "call_1", name: "search_emails", arguments: '{"query":"conference"}' }]);
    const body = sentBody(f);
    expect(body.model).toBe("gpt-test");
    expect(body.tools).toHaveLength(5);
    expect(body.tools[0]).toMatchObject({ type: "function", function: { name: "search_emails" } });
    expect(body.messages[2]).toMatchObject({ role: "assistant", tool_calls: [{ id: "call_0", type: "function", function: { name: "get_email_context" } }] });
    expect(body.messages[3]).toEqual({ role: "tool", tool_call_id: "call_0", content: '{"ok":true}' });
    expect(body.response_format).toBeUndefined();
  });

  it("echoes Gemini's thought signature back on tool calls", async () => {
    const sig = { google: { thought_signature: "abc123" } };
    const f = stubFetch({ role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "search_emails", arguments: "{}" }, extra_content: sig }] });
    const res = await new LiveLLMClient("key", "m").chat({ messages: [{ role: "user", content: "x" }] });
    expect(res.toolCalls[0]!.extra).toEqual(sig);

    const f2 = stubFetch({ role: "assistant", content: "ok" });
    await new LiveLLMClient("key", "m").chat({ messages: [{ role: "assistant", content: null, toolCalls: res.toolCalls }] });
    expect(sentBody(f2).messages[0].tool_calls[0].extra_content).toEqual(sig);
    void f;
  });

  it("requests a JSON object for analysis and returns plain content", async () => {
    const f = stubFetch({ role: "assistant", content: '{"a":1}' });
    const res = await new LiveLLMClient("sk-test", "gpt-test").chat({ messages: [{ role: "user", content: "x" }], json: true });
    expect(res).toEqual({ content: '{"a":1}', toolCalls: [] });
    expect(sentBody(f).response_format).toEqual({ type: "json_object" });
    expect(sentBody(f).tools).toBeUndefined();
  });

  it("sends requests to a custom base URL (e.g. Gemini's OpenAI-compatible endpoint)", async () => {
    const f = stubFetch({ role: "assistant", content: "hi" });
    await new LiveLLMClient("key", "some-model", "https://example.test/v1beta/openai/").chat({ messages: [{ role: "user", content: "x" }] });
    expect(String((f.mock.calls[0] as any)[0])).toBe("https://example.test/v1beta/openai/chat/completions");
  });
});
