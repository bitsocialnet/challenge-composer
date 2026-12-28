import { describe, expect, it } from "vitest";
import { addBotExclude, removeBotExclude, challengesMissingBotExclude } from "../lib/bot-exclude.ts";
import { CommunityChallengeSettingSchema } from "../pkc-schema.ts";
import type { ChallengeSettings } from "../types/challenges.ts";

const bot = "bitsocialbot.bso";
const rule = { names: [bot], publicationType: { reply: true } };

describe("bot reply exemption", () => {
  it("adds a verified name rule to missing challenges only and leaves other conditions intact", () => {
    const restricted = { names: [bot], postScore: 10 };
    const shared = { names: ["someone.bso", bot] };
    const posts = { names: [bot], publicationType: { post: true } };
    const original: ChallengeSettings = [
      { name: "text-math" },
      { name: "fail", exclude: [restricted] },
      { name: "fail", exclude: [shared] },
      { name: "fail", exclude: [posts] }
    ];
    const next = addBotExclude(original);
    expect(next.map((c) => c.exclude)).toEqual([[rule], [restricted, rule], [shared], [posts, rule]]);
    expect(CommunityChallengeSettingSchema.array().safeParse(next).success).toBe(true);
    expect(challengesMissingBotExclude(next)).toBe(0);
    expect(addBotExclude(next)).toEqual(next);
    expect(addBotExclude([...next, { name: "fail" }]).at(-1)?.exclude).toEqual([rule]);
    expect(original[0]).toEqual({ name: "text-math" });
    expect(next[2]).toBe(original[2]);
    const removed = removeBotExclude(next);
    expect(removed[0]).toEqual({ name: "text-math" });
    expect(removed[1]?.exclude).toEqual([restricted]);
    expect(removed[2]?.exclude).toEqual([
      { names: ["someone.bso"] },
      { names: [bot], publicationType: { post: true, vote: true, commentEdit: true, commentModeration: true, communityEdit: true } }
    ]);
    expect(CommunityChallengeSettingSchema.array().safeParse(removed).success).toBe(true);
    expect(removed[3]?.exclude).toEqual([posts]);
    expect(removeBotExclude(removed)).toEqual(removed);
  });

  it("removes only replies from an exemption shared by multiple publication types and authors", () => {
    const shared = { names: [bot, "alice.bso"], publicationType: { post: true, reply: true, vote: true } };
    const settings: ChallengeSettings = [{ name: "fail", exclude: [shared] }];
    expect(addBotExclude(settings)).toEqual(settings);
    const next = removeBotExclude(settings);
    expect(next[0]?.exclude).toEqual([
      { ...shared, names: ["alice.bso"] },
      { names: [bot], publicationType: { post: true, vote: true } }
    ]);
    expect(CommunityChallengeSettingSchema.array().safeParse(next).success).toBe(true);
    expect(challengesMissingBotExclude(next)).toBe(1);
    expect(removeBotExclude(next)).toEqual(next);
  });

  it("removes repeated matches without leaving an empty group or losing a shared type filter", () => {
    const other = { ...rule, names: [bot, "friend.bso", bot] };
    expect(removeBotExclude([{ name: "fail", exclude: [rule, other, rule] }])).toEqual([
      { name: "fail", exclude: [{ names: ["friend.bso"], publicationType: { reply: true } }] }
    ]);
    expect(addBotExclude([])).toEqual([]);
    expect(removeBotExclude([])).toEqual([]);
  });
});
