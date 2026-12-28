import type { ChallengeExclude, ChallengeSettings, CommunityChallengeSetting } from "../types/challenges.ts";

const botName = "bitsocialbot.bso";

// Conditional and post-only rules are independent of this reply exemption.
function isBotExcludeItem(rule: ChallengeExclude): boolean {
  if (!rule.names?.includes(botName)) return false;
  if (rule.publicationType !== undefined && rule.publicationType.reply !== true) return false;
  return Object.entries(rule).every(([key, value]) => value === undefined || key === "names" || key === "publicationType");
}

function missing(challenge: CommunityChallengeSetting): boolean {
  return !challenge.exclude?.some(isBotExcludeItem);
}

export function challengesMissingBotExclude(settings: ChallengeSettings): number {
  return settings.filter(missing).length;
}

export function addBotExclude(settings: ChallengeSettings): ChallengeSettings {
  return settings.map((challenge) => {
    if (!missing(challenge)) return challenge;
    const item: ChallengeExclude = { names: [botName], publicationType: { reply: true } };
    return { ...challenge, exclude: [...(challenge.exclude ?? []), item] as CommunityChallengeSetting["exclude"] };
  });
}

export function removeBotExclude(settings: ChallengeSettings): ChallengeSettings {
  return settings.map((challenge) => {
    if (!challenge.exclude || missing(challenge)) return challenge;
    const remaining: ChallengeExclude[] = [];
    for (const rule of challenge.exclude) {
      if (!isBotExcludeItem(rule)) {
        remaining.push(rule);
        continue;
      }
      const names = rule.names?.filter((name) => name !== botName);
      if (names?.length) remaining.push({ ...rule, names: names as ChallengeExclude["names"] });

      // The bot may have been exempt for other publication types too. Split
      // its remaining permissions from the unchanged rule for other names.
      const otherTypes: NonNullable<ChallengeExclude["publicationType"]> = rule.publicationType
        ? { ...rule.publicationType }
        : { post: true, vote: true, commentEdit: true, commentModeration: true, communityEdit: true };
      delete otherTypes.reply;
      if (Object.values(otherTypes).some(Boolean)) remaining.push({ names: [botName], publicationType: otherTypes });
    }
    const next = { ...challenge };
    if (remaining.length) next.exclude = remaining as CommunityChallengeSetting["exclude"];
    else delete next.exclude;
    return next;
  });
}
