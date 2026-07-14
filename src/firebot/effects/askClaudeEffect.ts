import { anthropicApiKey, anthropicModel } from "@/main";
import { askClaudeAsync } from "@/utils/anthropic";
import { Firebot } from "@crowbartools/firebot-custom-scripts-types";
import { logger } from "@oceanity/firebot-helpers/firebot";
import { getErrorMessage } from "@oceanity/firebot-helpers/string";

type EffectParams = {
  systemPrompt: string;
  message: string;
  model: string;
  maxTokens: string;
};

export const AskClaudeEffect: Firebot.EffectType<EffectParams> = {
  definition: {
    id: "ask-claude",
    name: "Anthropic: Ask Claude",
    description:
      "Sends a prompt to Claude and returns its text response. Chain this with any other script's effects by feeding its JSON/text outputs in as the message.",
    icon: "fas fa-robot",
    categories: ["integrations"],
    outputs: [
      {
        label: "Response",
        description: "Claude's text response.",
        defaultName: "claudeResponse",
      },
      {
        label: "Error Message",
        description: "If the request failed, contains an error message.",
        defaultName: "error",
      },
    ],
  },

  optionsTemplate: `
      <eos-container header="System Prompt (optional)" pad-top="true">
        <firebot-input
          model="effect.systemPrompt"
          use-text-area="true"
          placeholder-text="Instructions that set Claude's behavior/role for this request"
          menu-position="under" />
      </eos-container>
      <eos-container header="Message" pad-top="true">
        <firebot-input
          model="effect.message"
          use-text-area="true"
          placeholder-text="The prompt to send to Claude. Can include other effects' outputs via $effectOutput or other replace variables."
          menu-position="under" />
      </eos-container>
      <eos-container header="Overrides (optional)" pad-top="true">
        <div style="display: flex; flex-direction: column;">
          <firebot-input
            model="effect.model"
            placeholder-text="Leave blank to use the script's default Anthropic Model"
            menu-position="under" />
          <firebot-input
            model="effect.maxTokens"
            input-type="number"
            placeholder-text="1024"
            menu-position="under"
            style="margin-top: 10px;" />
        </div>
      </eos-container>
    `,

  // @ts-expect-error ts6133: Variables must be named consistently
  optionsController: ($scope: EffectScope<EffectParams>) => {},

  optionsValidator: (effect) => {
    const errors = [];
    if (!effect.message) {
      errors.push("Message is required!");
    }
    return errors;
  },

  onTriggerEvent: async (event) => {
    const { systemPrompt, message, model, maxTokens } = event.effect;

    try {
      const response = await askClaudeAsync({
        apiKey: anthropicApiKey,
        model: model || anthropicModel,
        message,
        systemPrompt: systemPrompt || undefined,
        maxTokens: Number(maxTokens) || undefined,
      });

      logger.info(`Claude response: ${response}`);

      return {
        success: true,
        outputs: {
          claudeResponse: response,
          error: "",
        },
      };
    } catch (error) {
      return {
        success: false,
        outputs: {
          claudeResponse: "",
          error: getErrorMessage(error),
        },
      };
    }
  },
};
