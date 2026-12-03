import { describe, expect, it } from "vitest";
import { parseQuestionRoleTag } from "./questionRoleTag";

describe("parseQuestionRoleTag", () => {
  it("extracts full-width parenthesized OBSTACLE / CONDITION / VERIFY tags cleanly", () => {
    const obstacle = parseQuestionRoleTag(
      "他所面對的「未知」究竟是什麼？（OBSTACLE）｜在重新建立關係的情境中，愚者所象徵的不確定性",
    );
    expect(obstacle).toEqual({
      roleTag: "OBSTACLE",
      roleTone: "obstacle",
      cleanedText: "他所面對的「未知」究竟是什麼？｜在重新建立關係的情境中，愚者所象徵的不確定性",
    });

    const condition = parseQuestionRoleTag("從愚者走向魔術師的轉換關鍵是什麼？（CONDITION）｜心理認知轉變");
    expect(condition.roleTag).toBe("CONDITION");
    expect(condition.roleTone).toBe("condition");

    const verify = parseQuestionRoleTag("真正完成這項轉變，會有什麼可辨識的行為？（VERIFY）｜現實行為區分");
    expect(verify.roleTag).toBe("VERIFY");
    expect(verify.roleTone).toBe("verify");
  });

  it("supports half-width parentheses and leading tags", () => {
    const leading = parseQuestionRoleTag("(ACTION) 接下來 7 天的具體互動動作");
    expect(leading).toEqual({
      roleTag: "ACTION",
      roleTone: "action",
      cleanedText: "接下來 7 天的具體互動動作",
    });
  });

  it("ignores lowercase or Chinese parentheses that are not role tags", () => {
    const normal = parseQuestionRoleTag("一、7天A組（感情象徵狀態）｜目前狀態");
    expect(normal).toEqual({
      roleTag: null,
      roleTone: "neutral",
      cleanedText: "一、7天A組（感情象徵狀態）｜目前狀態",
    });
  });
});
