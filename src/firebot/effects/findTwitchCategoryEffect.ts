import { anthropicApiKey, anthropicModel, twitchApi } from "@/main";
import {
  pickBestCategoryMatchAsync,
  researchWindowTitleAsync,
} from "@/utils/anthropic";
import {
  getCachedCategoryMatchAsync,
  setCachedCategoryMatchAsync,
} from "@/utils/categoryCache";
import { Firebot } from "@crowbartools/firebot-custom-scripts-types";
import { logger } from "@oceanity/firebot-helpers/firebot";
import { getErrorMessage } from "@oceanity/firebot-helpers/string";

type EffectParams = {
  windowTitle: string;
  windowClass: string;
  executableName: string;
  enableWebSearchRetry: boolean;
  enableCache: boolean;
};

export const FindTwitchCategoryEffect: Firebot.EffectType<EffectParams> = {
  definition: {
    id: "find-twitch-category",
    name: "Anthropic: Find Twitch Category by Window Title",
    description:
      "Searches Twitch categories using a window title (e.g. from an active-window effect) and uses Claude to pick the best match when there's more than one candidate.",
    icon: "fab fa-twitch",
    categories: ["integrations"],
    outputs: [
      {
        label: "Match Found",
        description:
          "True if a Twitch category was confidently matched, false if not.",
        defaultName: "categoryFound",
      },
      {
        label: "Category ID",
        description: "ID of the matched Twitch category.",
        defaultName: "categoryId",
      },
      {
        label: "Category Name",
        description: "Name of the matched Twitch category.",
        defaultName: "categoryName",
      },
      {
        label: "Box Art URL",
        description: "Box art URL of the matched Twitch category.",
        defaultName: "boxArtUrl",
      },
      {
        label: "Reason",
        description: "The AI's explanation for its choice (or lack of one).",
        defaultName: "reason",
      },
      {
        label: "Error Message",
        description: "If the request failed, contains an error message.",
        defaultName: "error",
      },
    ],
  },

  optionsTemplate: `
      <eos-container header="Window Title" pad-top="true">
        <firebot-input
          model="effect.windowTitle"
          placeholder-text="e.g. the output of an active-window effect, or a manual game/software name"
          menu-position="under" />
      </eos-container>
      <eos-container header="Window Class / Executable (optional)" pad-top="true">
        <p class="muted" style="margin-bottom: 10px;">
          If available (e.g. from a "Windows: Get Active Window" effect), these give Claude a stronger, less noisy signal than the title alone.
        </p>
        <firebot-input
          model="effect.windowClass"
          placeholder-text="e.g. UnityWndClass"
          menu-position="under" />
        <firebot-input
          model="effect.executableName"
          placeholder-text="e.g. eldenring.exe"
          menu-position="under"
          style="margin-top: 10px;" />
      </eos-container>
      <eos-container pad-top="true">
        <div style="display: flex; flex-direction: column;">
          <firebot-checkbox
            label="Retry with a web search if unsure"
            tooltip="If Claude isn't confident in any candidate, search the web for context on the window title and try matching once more before giving up"
            model="effect.enableWebSearchRetry" />
          <firebot-checkbox
            label="Cache discovered matches"
            tooltip="Remember window title -> Twitch category matches so repeat titles skip the search and AI matching entirely. Cache is saved to disk and can be cleared from the script's Setup parameters."
            model="effect.enableCache"
            style="margin-top: 10px;" />
        </div>
      </eos-container>
    `,

  optionsController: ($scope: EffectScope<EffectParams>) => {
    if ($scope.effect.enableWebSearchRetry === undefined) {
      $scope.effect.enableWebSearchRetry = true;
    }
    if ($scope.effect.enableCache === undefined) {
      $scope.effect.enableCache = true;
    }
  },

  optionsValidator: (effect) => {
    const errors = [];
    if (!effect.windowTitle) {
      errors.push("Window Title is required!");
    }
    return errors;
  },

  onTriggerEvent: async (event) => {
    const {
      windowTitle,
      windowClass,
      executableName,
      enableWebSearchRetry,
      enableCache,
    } = event.effect;

    try {
      if (enableCache !== false) {
        const cached = await getCachedCategoryMatchAsync(windowTitle);

        if (cached) {
          logger.info(
            `Twitch category match for "${windowTitle}" loaded from cache: ${cached.categoryName}`
          );

          return {
            success: true,
            outputs: {
              categoryFound: true,
              categoryId: cached.categoryId,
              categoryName: cached.categoryName,
              boxArtUrl: cached.boxArtUrl,
              reason: "Loaded from cache.",
              error: "",
            },
          };
        }
      }

      let candidates = await twitchApi.categories.searchCategories(
        windowTitle
      );

      const executableSearchTerm = executableName
        ?.replace(/\.[^.]+$/, "")
        .trim();

      if (
        !candidates.length &&
        executableSearchTerm &&
        executableSearchTerm.toLowerCase() !== windowTitle.toLowerCase()
      ) {
        logger.info(
          `No Twitch categories matched title "${windowTitle}", retrying search with executable name "${executableSearchTerm}"`
        );
        candidates = await twitchApi.categories.searchCategories(
          executableSearchTerm
        );
      }

      if (!candidates.length) {
        return {
          success: true,
          outputs: {
            categoryFound: false,
            categoryId: "",
            categoryName: "",
            boxArtUrl: "",
            reason: "No matching Twitch categories were found.",
            error: "",
          },
        };
      }

      let chosen: (typeof candidates)[number] | undefined = candidates[0];
      let reason = "Only one matching category was found.";

      if (candidates.length > 1) {
        const result = await pickBestCategoryMatchAsync(
          windowTitle,
          candidates,
          anthropicApiKey,
          anthropicModel,
          { windowClass, executableName }
        );

        reason = result.reason;
        chosen = candidates.find((c) => c.id === result.categoryId);

        if (!chosen && enableWebSearchRetry !== false) {
          const researchNotes = await researchWindowTitleAsync(
            windowTitle,
            anthropicApiKey,
            anthropicModel,
            { windowClass, executableName }
          );

          const retryResult = await pickBestCategoryMatchAsync(
            windowTitle,
            candidates,
            anthropicApiKey,
            anthropicModel,
            { windowClass, executableName, extraContext: researchNotes }
          );

          reason = retryResult.reason;
          chosen = candidates.find((c) => c.id === retryResult.categoryId);
        }
      }

      logger.info(
        `AI category match for "${windowTitle}": ${
          chosen?.name ?? "no match"
        } (${reason})`
      );

      if (chosen && enableCache !== false) {
        await setCachedCategoryMatchAsync(windowTitle, {
          categoryId: chosen.id,
          categoryName: chosen.name,
          boxArtUrl: chosen.boxArtUrl,
        });
      }

      return {
        success: true,
        outputs: {
          categoryFound: !!chosen,
          categoryId: chosen?.id ?? "",
          categoryName: chosen?.name ?? "",
          boxArtUrl: chosen?.boxArtUrl ?? "",
          reason,
          error: "",
        },
      };
    } catch (error) {
      return {
        success: false,
        outputs: {
          categoryFound: false,
          categoryId: "",
          categoryName: "",
          boxArtUrl: "",
          reason: "",
          error: getErrorMessage(error),
        },
      };
    }
  },
};
