import { Firebot } from "@crowbartools/firebot-custom-scripts-types";
import { Effects } from "@crowbartools/firebot-custom-scripts-types/types/effects";
import { TwitchApi } from "@crowbartools/firebot-custom-scripts-types/types/modules/twitch-api";
import * as packageJson from "../package.json";

export const {
  version,
  name: namespace,
  displayName: name,
  description,
  author,
} = packageJson;

import {
  chatFeedAlert,
  effectManager,
  initModules,
  logger,
} from "@oceanity/firebot-helpers/firebot";
import { AllAnthropicEffects } from "./firebot/effects";
import { checkRemoteVersionAsync } from "./firebot/versionCheck";
import {
  clearCategoryCacheAsync,
  initCategoryCache,
} from "./utils/categoryCache";

export let anthropicApiKey: string;
export let anthropicModel: string;
export let twitchApi: TwitchApi;

type Params = {
  anthropicApiKey: string;
  anthropicModel: string;
  clearCategoryCache: boolean;
};

const script: Firebot.CustomScript<Params> = {
  getScriptManifest: () => {
    return {
      name,
      description,
      author,
      version,
      firebotVersion: "5",
    };
  },
  getDefaultParameters: () => {
    return {
      anthropicApiKey: {
        type: "password",
        title: "Anthropic API Key",
        default: "",
        description: "API Key from console.anthropic.com.",
      },

      anthropicModel: {
        type: "string",
        title: "Anthropic Model",
        default: "claude-haiku-4-5-20251001",
        description:
          "Default Anthropic model id used for requests (can be overridden per-effect).",
      },

      clearCategoryCache: {
        type: "boolean",
        title: "Clear Cached Twitch Category Matches",
        default: false,
        description:
          "Check this, save, and restart Firebot to wipe all cached window title -> Twitch category matches. Uncheck it afterward.",
      },
    };
  },
  run: async (runRequest) => {
    const {
      anthropicApiKey: anthropicApiKeyParam,
      anthropicModel: anthropicModelParam,
      clearCategoryCache: clearCategoryCacheParam,
    } = runRequest.parameters;

    if (!anthropicApiKeyParam) {
      runRequest.modules.logger.error(
        "Missing required parameter: Anthropic API Key"
      );
      return;
    }

    anthropicApiKey = anthropicApiKeyParam;
    anthropicModel = anthropicModelParam;
    twitchApi = runRequest.modules.twitchApi;

    // Setup globals
    initModules(runRequest.modules);

    initCategoryCache(runRequest.scriptDataDir);

    if (clearCategoryCacheParam) {
      await clearCategoryCacheAsync();
      logger.info(
        "Cleared cached Twitch category matches. You can uncheck 'Clear Cached Twitch Category Matches' now."
      );
    }

    for (const effect of AllAnthropicEffects) {
      effect.definition.id = `${namespace}:${effect.definition.id}`;

      effectManager.registerEffect(
        effect as Effects.EffectType<{ [key: string]: any }>
      );
    }

    //@ts-expect-error ts2339
    runRequest.modules.twitchChat.on("connected", async () => {
      const updateResponse = await checkRemoteVersionAsync();

      if (!updateResponse.newVersionAvailable) return;

      await chatFeedAlert(
        `A new update of Anthropic Integration is available (${updateResponse.localVersion} -> ${updateResponse.remoteVersion})! Visit https://github.com/d1r0l/firebot-anthropic/releases/latest to download it!`
      );
    });

    logger.info(`Anthropic Integration v${version} initialized.`);
  },
};

export default script;
