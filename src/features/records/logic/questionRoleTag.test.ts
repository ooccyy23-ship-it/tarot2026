import { describe, expect, it } from "vitest";
import { parseQuestionRoleTag } from "./questionRoleTag";

describe("parseQuestionRoleTag", () => {
  it("extracts full-width parenthesized OBSTACLE / CONDITION / VERIFY tags cleanly", () => {
    const obstacle = parseQuestionRoleTag(
      "他所面對的「未知」究竟是什麼？（OBSTACLE）｜在重新建立關係的情境中，愚者所象徵的不確定性",
    );
    expect(obstacle).toEqual({
      roleTag: "OBSTACLE",
      displayLabel: "OBSTACLE",
      roleTone: "obstacle",
      cleanedText: "他所面對的「未知」究竟是什麼？｜在重新建立關係的情境中，愚者所象徵的不確定性",
    });

    const condition = parseQuestionRoleTag("從愚者走向魔術師的轉換關鍵是什麼？（CONDITION）｜心理認知轉變");
    expect(condition.roleTag).toBe("CONDITION");
    expect(condition.displayLabel).toBe("CONDITION");
    expect(condition.roleTone).toBe("condition");

    const verify = parseQuestionRoleTag("真正完成這項轉變，會有什麼可辨識的行為？（VERIFY）｜現實行為區分");
    expect(verify.roleTag).toBe("VERIFY");
    expect(verify.displayLabel).toBe("VERIFY");
    expect(verify.roleTone).toBe("verify");
  });

  it("extracts short structured Chinese prefixes before pipe and maps semantic RNTC roles", () => {
    expect(parseQuestionRoleTag("深層擔憂｜從小峰的視角進行象徵性觀測，可能存在什麼壓力？")).toEqual({
      roleTag: "OBSTACLE",
      displayLabel: "深層擔憂",
      roleTone: "obstacle",
      cleanedText: "從小峰的視角進行象徵性觀測，可能存在什麼壓力？",
    });

    expect(parseQuestionRoleTag("深層期盼｜面對我與他的情感關係，其深層情感需求為何？")).toEqual({
      roleTag: "STATE",
      displayLabel: "深層期盼",
      roleTone: "state",
      cleanedText: "面對我與他的情感關係，其深層情感需求為何？",
    });

    expect(parseQuestionRoleTag("內在心理結構｜在擔憂與期盼之間存在什麼調節機制？")).toEqual({
      roleTag: "STATE",
      displayLabel: "內在心理結構",
      roleTone: "state",
      cleanedText: "在擔憂與期盼之間存在什麼調節機制？",
    });

    expect(parseQuestionRoleTag("行動轉化｜上述心理結構在轉化為實際行動時呈現什麼動能？")).toEqual({
      roleTag: "ACTION",
      displayLabel: "行動轉化",
      roleTone: "action",
      cleanedText: "上述心理結構在轉化為實際行動時呈現什麼動能？",
    });

    expect(parseQuestionRoleTag("心理突破與轉換條件｜最需要具備什麼樣的轉換條件？")).toEqual({
      roleTag: "CONDITION",
      displayLabel: "心理突破與轉換條件",
      roleTone: "condition",
      cleanedText: "最需要具備什麼樣的轉換條件？",
    });

    expect(parseQuestionRoleTag("角色定位｜從我的視角來觀測，小峰在我的人生中扮演什麼角色？")).toEqual({
      roleTag: "STATE",
      displayLabel: "角色定位",
      roleTone: "state",
      cleanedText: "從我的視角來觀測，小峰在我的人生中扮演什麼角色？",
    });
  });

  it("supports half-width parentheses and ignores archived slot placeholders or full questions before pipe", () => {
    const leading = parseQuestionRoleTag("(ACTION) 接下來 7 天的具體互動動作");
    expect(leading).toEqual({
      roleTag: "ACTION",
      displayLabel: "ACTION",
      roleTone: "action",
      cleanedText: "接下來 7 天的具體互動動作",
    });

    expect(parseQuestionRoleTag("第 1 牌位｜核心狀態")).toEqual({
      roleTag: null,
      displayLabel: null,
      roleTone: "neutral",
      cleanedText: "第 1 牌位｜核心狀態",
    });

    expect(parseQuestionRoleTag("目前究竟是不是卡在猶豫？｜補充說明")).toEqual({
      roleTag: null,
      displayLabel: null,
      roleTone: "neutral",
      cleanedText: "目前究竟是不是卡在猶豫？｜補充說明",
    });
  });
});
