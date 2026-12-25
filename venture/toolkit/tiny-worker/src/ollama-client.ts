// The only file that talks to the local Ollama model through its
// OpenAI-compatible endpoint. The API key is a dummy placeholder ("ollama")
// because the model runs on this computer and nothing is billed.
import OpenAI from "openai";
import { lookupCategoriesTool } from "./categories.js";
import type {
  AssistantContentBlock,
  ChatMessage,
  ModelClient,
  ModelTurn,
  TextBlock,
  ToolUseBlock,
} from "./worker.js";

export const OLLAMA_BASE_URL = "http://localhost:11434/v1";
export const OLLAMA_DUMMY_API_KEY = "ollama";

function toOpenAIMessages(
  system: string,
  messages: ChatMessage[],
): OpenAI.Chat.Completions.ChatCompletionMessageParam[] {
  const converted: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    { role: "system", content: system },
  ];

  for (const message of messages) {
    if (message.role === "user") {
      if (typeof message.content === "string") {
        converted.push({ role: "user", content: message.content });
      } else {
        for (const block of message.content) {
          converted.push({
            role: "tool",
            tool_call_id: block.tool_use_id,
            content: block.content,
          });
        }
      }
      continue;
    }

    const text = message.content
      .filter((block): block is TextBlock => block.type === "text")
      .map((block) => block.text)
      .join("\n");
    const toolCalls = message.content
      .filter((block): block is ToolUseBlock => block.type === "tool_use")
      .map((block) => ({
        id: block.id,
        type: "function" as const,
        function: { name: block.name, arguments: JSON.stringify(block.input) },
      }));

    converted.push({
      role: "assistant",
      content: text.length > 0 ? text : null,
      ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {}),
    });
  }

  return converted;
}

export function createOllamaModel(
  model: string,
  baseURL = OLLAMA_BASE_URL,
): ModelClient {
  // Dummy key only. Ollama accepts any non-empty value for its OpenAI-compatible
  // endpoint and does not charge anything because the model runs locally.
  const client = new OpenAI({ baseURL, apiKey: OLLAMA_DUMMY_API_KEY });

  return async ({ system, messages, maxTokens }) => {
    const completion = await client.chat.completions.create({
      model,
      messages: toOpenAIMessages(system, messages),
      tools: [
        {
          type: "function",
          function: {
            name: lookupCategoriesTool.name,
            description: lookupCategoriesTool.description,
            parameters: lookupCategoriesTool.input_schema,
          },
        },
      ],
      tool_choice: "auto",
      temperature: 0,
      max_tokens: maxTokens,
    });

    const choice = completion.choices[0];
    const message = choice?.message;
    const content: AssistantContentBlock[] = [];

    if (typeof message?.content === "string" && message.content.length > 0) {
      content.push({ type: "text", text: message.content });
    }

    for (const call of message?.tool_calls ?? []) {
      if (call.type !== "function") continue;
      let input: Record<string, unknown> = {};
      try {
        const parsed: unknown = JSON.parse(call.function.arguments || "{}");
        input =
          parsed && typeof parsed === "object"
            ? (parsed as Record<string, unknown>)
            : { rawArguments: call.function.arguments };
      } catch {
        input = { rawArguments: call.function.arguments };
      }
      content.push({
        type: "tool_use",
        id: call.id,
        name: call.function.name,
        input,
      });
    }

    const finishReason = choice?.finish_reason ?? null;
    const hasToolRequest = content.some((block) => block.type === "tool_use");
    const turn: ModelTurn = {
      content,
      // Some local servers return finish_reason "stop" even when they include
      // tool_calls, so a tool request block always counts as stop_reason tool_use.
      stop_reason: hasToolRequest ? "tool_use" : finishReason,
      usage: {
        input_tokens: completion.usage?.prompt_tokens ?? 0,
        output_tokens: completion.usage?.completion_tokens ?? 0,
      },
    };
    return turn;
  };
}
