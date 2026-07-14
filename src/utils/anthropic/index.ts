import Anthropic from "@anthropic-ai/sdk";
import { logger } from "@oceanity/firebot-helpers/firebot";
import { getErrorMessage } from "@oceanity/firebot-helpers/string";

export type AskClaudeParams = {
  apiKey: string;
  model: string;
  message: string;
  systemPrompt?: string;
  maxTokens?: number;
};

export async function askClaudeAsync({
  apiKey,
  model,
  message,
  systemPrompt,
  maxTokens = 1024,
}: AskClaudeParams): Promise<string> {
  if (!apiKey) {
    throw new Error(
      "Anthropic API Key is not configured in the script's Setup parameters"
    );
  }

  if (!message) {
    throw new Error("Message is required");
  }

  try {
    const client = new Anthropic({ apiKey });

    const response = await client.messages.create({
      model,
      max_tokens: maxTokens,
      ...(systemPrompt
        ? {
            system: [
              {
                type: "text" as const,
                text: systemPrompt,
                cache_control: { type: "ephemeral" as const },
              },
            ],
          }
        : {}),
      messages: [{ role: "user", content: message }],
    });

    return response.content
      .filter(
        (block): block is Anthropic.TextBlock => block.type === "text"
      )
      .map((block) => block.text)
      .join("\n")
      .trim();
  } catch (error) {
    logger.error(getErrorMessage(error), error);
    throw error;
  }
}
