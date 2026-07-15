import Anthropic from "@anthropic-ai/sdk";
import { TwitchApi } from "@crowbartools/firebot-custom-scripts-types/types/modules/twitch-api";
import { logger } from "@oceanity/firebot-helpers/firebot";
import { getErrorMessage } from "@oceanity/firebot-helpers/string";

export type TwitchCategoryCandidate = Awaited<
  ReturnType<TwitchApi["categories"]["searchCategories"]>
>[number];

export type CategoryMatchResult = {
  categoryId: string | null;
  reason: string;
};

const CATEGORY_MATCH_SYSTEM_PROMPT = `You are picking the single best Twitch category match for a streamer's active window title out of a list of search result candidates.

Respond with JSON only, no other text, no markdown code fences. The JSON must be exactly one of:
{"categoryId": "<id of the best matching candidate>", "reason": "<short reason>"}
{"categoryId": null, "reason": "<short reason none of the candidates confidently match>"}

The window title may contain extra noise (e.g. file paths, engine/build info, "- Steam" suffixes) - focus on the game or software name within it. If an executable name or window class is provided, treat them as strong corroborating signals (e.g. the executable name often maps directly to a game's install/binary name). The categoryId must be copied exactly from one of the candidates' "id" fields.`;

export type WindowMatchContext = {
  windowClass?: string;
  executableName?: string;
  extraContext?: string;
};

export async function pickBestCategoryMatchAsync(
  windowTitle: string,
  candidates: TwitchCategoryCandidate[],
  apiKey: string,
  model: string,
  context?: WindowMatchContext
): Promise<CategoryMatchResult> {
  if (!apiKey) {
    throw new Error(
      "Anthropic API Key is not configured in the script's Setup parameters"
    );
  }

  if (!candidates.length) {
    return { categoryId: null, reason: "No candidates to choose from" };
  }

  try {
    const client = new Anthropic({ apiKey });

    let windowDetails = `Window title: ${JSON.stringify(windowTitle)}`;
    if (context?.executableName) {
      windowDetails += `\nExecutable: ${context.executableName}`;
    }
    if (context?.windowClass) {
      windowDetails += `\nWindow class: ${context.windowClass}`;
    }

    const response = await client.messages.create({
      model,
      max_tokens: 300,
      system: [
        {
          type: "text",
          text: CATEGORY_MATCH_SYSTEM_PROMPT,
          cache_control: { type: "ephemeral" },
        },
      ],
      messages: [
        {
          role: "user",
          content: `${windowDetails}${
            context?.extraContext
              ? `\n\nAdditional context from a web search on the window title:\n${context.extraContext}`
              : ""
          }\n\nCandidates:\n${JSON.stringify(candidates, null, 2)}`,
        },
      ],
    });

    const text =
      response.content.find(
        (block): block is Anthropic.TextBlock => block.type === "text"
      )?.text ?? "";

    const result = parseCategoryMatchResponse(text);

    if (
      result.categoryId &&
      !candidates.some((c) => c.id === result.categoryId)
    ) {
      logger.warn(
        `Anthropic returned a categoryId not present in the candidate list, discarding: ${result.categoryId}`
      );
      return {
        categoryId: null,
        reason: "Model returned a category that wasn't one of the candidates",
      };
    }

    return result;
  } catch (error) {
    logger.error(getErrorMessage(error), error);
    throw error;
  }
}

function parseCategoryMatchResponse(text: string): CategoryMatchResult {
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  const jsonText = jsonMatch ? jsonMatch[0] : text;

  try {
    const parsed = JSON.parse(jsonText);
    return {
      categoryId:
        typeof parsed.categoryId === "string" ? parsed.categoryId : null,
      reason: typeof parsed.reason === "string" ? parsed.reason : "",
    };
  } catch {
    logger.error(`Could not parse Anthropic response as JSON: ${text}`);
    return { categoryId: null, reason: "Could not parse model response" };
  }
}

const WINDOW_RESEARCH_SYSTEM_PROMPT = `You are researching what game or software a streamer's window title refers to. Use web search to find out if the title isn't immediately obvious. If an executable name or window class is provided, use them as additional search signal (e.g. searching the executable name directly often surfaces the game more reliably than a noisy title).

Respond with a short plain-text summary (1-3 sentences) naming the game or software and any detail that would help match it to a Twitch category name. No JSON, no markdown formatting.`;

export async function researchWindowTitleAsync(
  windowTitle: string,
  apiKey: string,
  model: string,
  windowInfo?: { windowClass?: string; executableName?: string }
): Promise<string> {
  if (!apiKey) {
    throw new Error(
      "Anthropic API Key is not configured in the script's Setup parameters"
    );
  }

  try {
    const client = new Anthropic({ apiKey });

    let windowDetails = `Window title: ${JSON.stringify(windowTitle)}`;
    if (windowInfo?.executableName) {
      windowDetails += `\nExecutable: ${windowInfo.executableName}`;
    }
    if (windowInfo?.windowClass) {
      windowDetails += `\nWindow class: ${windowInfo.windowClass}`;
    }

    const response = await client.messages.create({
      model,
      max_tokens: 500,
      system: [
        {
          type: "text",
          text: WINDOW_RESEARCH_SYSTEM_PROMPT,
          cache_control: { type: "ephemeral" },
        },
      ],
      tools: [{ type: "web_search_20250305", name: "web_search" }],
      messages: [
        {
          role: "user",
          content: windowDetails,
        },
      ],
    });

    return response.content
      .filter((block): block is Anthropic.TextBlock => block.type === "text")
      .map((block) => block.text)
      .join("\n")
      .trim();
  } catch (error) {
    logger.error(getErrorMessage(error), error);
    throw error;
  }
}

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
