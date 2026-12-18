import { describe, expect, it } from "vitest";
import { parseTreeOfLifeInput } from "./parseTreeOfLifeInput";
import {
  computeTreeOfLifeLayout,
  countLayoutCollisions,
  TREE_LABEL_MIN_GAP,
} from "./treeOfLifeLayoutEngine";

describe("parseTreeOfLifeInput (Thoth Kabbalah mapping)", () => {
  it("translates Waite card names to official Thoth names and Crowley paths", () => {
    const sample = `【題組】愛情與人生幸福的價值整合研究
日期時間：2026/12/14 18:41｜編號：GRP-20261214-1841

01. （STATE）｜伴侶關係的象徵性位置？
   → 聖杯皇后（正位）
02. （STATE）｜內在力量如何呈現？
   → 力量（逆位）
03. （OBSTACLE）｜外在現實阻力？
   → 星幣侍者（逆位）
04. （CONDITION）｜結構條件？
   → 皇帝（正位）
05. （VERIFY）｜整合指標？
   → 正義（正位）`;

    const result = parseTreeOfLifeInput(sample);
    expect(result.title).toBe("愛情與人生幸福的價值整合研究");
    expect(result.dateTimeLabel).toBe("2026/12/14 18:41");
    expect(result.groupId).toBe("GRP-20261214-1841");
    expect(result.detectedSourceSystem).toBe("waite");
    expect(result.cards).toHaveLength(5);
    // Node-only pillar counts: 01 Queen of Cups -> severity (3), 03 Princess of Disks -> middle (10)
    expect(result.pillarCounts).toEqual({ severity: 1, middle: 1, mercy: 0 });
    expect(result.majorPathCount).toBe(3);
    expect(result.majorTouchedSephiroth).toEqual([4, 5, 6, 7, 9]);

    // 01 Queen of Cups -> Binah (3)
    expect(result.cards[0]).toMatchObject({
      thothShortZh: "聖杯皇后",
      sephirahId: 3,
      kind: "court",
    });
    // 02 Waite 力量 -> Thoth XI 慾望 (Path 19: 4 <-> 5)
    expect(result.cards[1]).toMatchObject({
      thothNameZh: "XI 慾望",
      thothNameEn: "Lust",
      translatedFromWaite: true,
    });
    expect(result.cards[1].path).toMatchObject({ pathNumber: 19, from: 4, to: 5 });

    // 03 Waite 星幣侍者 -> Thoth 圓盤公主 (Malkuth 10)
    expect(result.cards[2]).toMatchObject({
      thothShortZh: "圓盤公主",
      thothNameEn: "Princess of Disks",
      sephirahId: 10,
      translatedFromWaite: true,
    });

    // 04 IV 皇帝 -> Crowley Thoth Path 28 (Tzaddi: 7 <-> 9)
    expect(result.cards[3].path).toMatchObject({ pathNumber: 28, from: 7, to: 9, hebrewLetter: "Tzaddi" });

    // 05 Waite 正義 -> Thoth VIII 調節 (Path 22: 5 <-> 6)
    expect(result.cards[4]).toMatchObject({
      thothNameZh: "VIII 調節",
      thothNameEn: "Adjustment",
      translatedFromWaite: true,
    });
    expect(result.cards[4].path).toMatchObject({ pathNumber: 22, from: 5, to: 6 });
    expect(result.reachesMalkuth).toBe(true);
  });

  it("handles orientation-free Thoth copy format and direct Thoth court ranks", () => {
    const sample = `【題組】托特直接輸入測試
01. 第一題
   → 權杖騎士
02. 第二題
   → 圓盤8
03. 第三題
   → 星星`;

    const result = parseTreeOfLifeInput(sample);
    expect(result.detectedSourceSystem).toBe("thoth");
    expect(result.cards).toHaveLength(3);
    // In Thoth source mode, 權杖騎士 stays Knight of Wands -> Chokmah (2)
    expect(result.cards[0]).toMatchObject({
      thothShortZh: "權杖騎士",
      thothNameEn: "Knight of Wands",
      sephirahId: 2,
    });
    // 圓盤8 -> Prudence, Hod (8) — clean English title without nested parentheses
    expect(result.cards[1]).toMatchObject({
      thothNameZh: "圓盤 8 · 謹慎",
      thothNameEn: "8 of Disks",
      sephirahId: 8,
    });
    // XVII 星星 -> Crowley Thoth Path 15 (Heh: 2 <-> 6)
    expect(result.cards[2].path).toMatchObject({ pathNumber: 15, from: 2, to: 6, hebrewLetter: "Heh" });
    expect(result.reachesMalkuth).toBe(false);
  });

  it("computes A/B/C three-part stats and zero-collision layout on GRP-20261217-1907 and 1718", () => {
    const case1907 = `【題組】小峰的家庭責任與決策整合
日期時間：2026/12/17 19:07｜編號：GRP-20261217-1907
01. → 圓盤皇后
02. → 塔
03. → 皇帝
04. → 寶劍6
05. → 新紀元`;
    const r1907 = parseTreeOfLifeInput(case1907);
    expect(r1907.directNodeCount).toBe(2);
    expect(r1907.directLevelCounts).toEqual({ supernal: 1, ethical: 1, astral_material: 0 });
    expect(r1907.pathLayerCounts).toEqual({ supernal: 0, ethical: 0, astral_material: 3, cross: 0 });
    expect(r1907.endpointPathCounts).toEqual([
      { sephirahId: 7, count: 2 },
      { sephirahId: 8, count: 2 },
      { sephirahId: 9, count: 1 },
      { sephirahId: 10, count: 1 },
    ]);
    expect(r1907.hasConnectedMajorPaths).toBe(true);
    expect(r1907.malkuthDirectCards).toHaveLength(0);
    expect(r1907.malkuthPathCards).toHaveLength(1);
    expect(countLayoutCollisions(computeTreeOfLifeLayout(r1907.cards, "node"), TREE_LABEL_MIN_GAP).overlapCount).toBe(0);

    const case1718 = `【題組】小峰的土元素功能
日期時間：2026/12/17 17:18｜編號：GRP-20261217-1718
01. → 權杖10
02. → 寶劍王子
03. → 圓盤10
04. → 愚者
05. → 惡魔`;
    const r1718 = parseTreeOfLifeInput(case1718);
    expect(r1718.directNodeCount).toBe(3);
    expect(r1718.malkuthDirectCards).toHaveLength(2);
    expect(r1718.malkuthPathCards).toHaveLength(0);
    expect(r1718.pathLayerCounts.cross).toBe(1);
    expect(countLayoutCollisions(computeTreeOfLifeLayout(r1718.cards, "node"), TREE_LABEL_MIN_GAP).overlapCount).toBe(0);
    expect(countLayoutCollisions(computeTreeOfLifeLayout(r1718.cards, "side"), TREE_LABEL_MIN_GAP).overlapCount).toBe(0);

    // Inline dateTime & ARC id on title line are cleanly split out of title
    const inlineMeta = parseTreeOfLifeInput(
      `三：命運層(未來趨勢變數) 日期時間：2026/03/23 23:58｜編號：ARC-20260323-2358-132\n01. → 高塔`,
    );
    expect(inlineMeta.title).toBe("三：命運層(未來趨勢變數)");
    expect(inlineMeta.dateTimeLabel).toBe("2026/03/23 23:58");
    expect(inlineMeta.groupId).toBe("ARC-20260323-2358-132");
  });
});
