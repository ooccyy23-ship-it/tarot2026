import type { SephirahId } from "./thothKabbalahMap";

export const TOL_KNOWLEDGE_VERSION = "TOL-KB-1.0-draft";

export const PATH_NON_CAUSAL_LIMIT =
  "此說明為結構象徵關聯，不代表實際衝突或事件已發生，亦不代表固定轉換方向、時間順序或因果關係；不可僅憑兩端質點字面取代托特原典牌義。";

export type SephirahKnowledge = {
  id: SephirahId;
  shortKeyword: string;
  planetCorrespondence: string;
  detailedFunction: string;
  commonMisconception: string;
  interpretationLimit: string;
  sourceBasis: string;
};

export type PathKnowledge = {
  pathNumber: number;
  endpointRelation: string;
  tpisReferenceNote: string;
  sourceBasis: string;
};

export const SEPHIRAH_KNOWLEDGE_BY_ID: Record<SephirahId, SephirahKnowledge> = {
  1: {
    id: 1,
    shortKeyword: "起源・可能性",
    planetCorrespondence: "原動天（Primum Mobile）",
    detailedFunction: "起源、純粹可能性、尚未分化的統一性。",
    commonMisconception: "不代表最高成就或計畫已完成。",
    interpretationLimit: "屬最高抽象源頭層，不代表具體行動或現實結果已出現。",
    sourceBasis: "Liber 777 / The Book of Thoth / 網站簡化說明（TOL-KB-1.0-draft）",
  },
  2: {
    id: 2,
    shortKeyword: "創造・原始動力",
    planetCorrespondence: "黃道恆星天（Zodiac）",
    detailedFunction: "創造力量、原始動能與向外推動的初始張力。",
    commonMisconception: "不代表智商高低或聰明程度。",
    interpretationLimit: "僅表初始創發動能，不代表已形成具體結構或穩定關係。",
    sourceBasis: "Liber 777 / The Book of Thoth / 網站簡化說明（TOL-KB-1.0-draft）",
  },
  3: {
    id: 3,
    shortKeyword: "結構・承載",
    planetCorrespondence: "土星（Saturn）",
    detailedFunction: "形成結構、承載、賦予形式與界線限制。",
    commonMisconception: "不代表已經理解他人或達成共識。",
    interpretationLimit: "指向承載框架與限制條件，不代表情感已獲同理。",
    sourceBasis: "Liber 777 / The Book of Thoth / 網站簡化說明（TOL-KB-1.0-draft）",
  },
  4: {
    id: 4,
    shortKeyword: "擴展・支持",
    planetCorrespondence: "木星（Jupiter）",
    detailedFunction: "擴展、支持、建構性的秩序與穩定。",
    commonMisconception: "不代表無條件包容或單方面退讓。",
    interpretationLimit: "僅表擴展與支持原型，不代表資源無限或關係無衝突。",
    sourceBasis: "Liber 777 / The Book of Thoth / 網站簡化說明（TOL-KB-1.0-draft）",
  },
  5: {
    id: 5,
    shortKeyword: "界線・約束",
    planetCorrespondence: "火星（Mars）",
    detailedFunction: "力量、界線、約束、修剪與辨別取捨。",
    commonMisconception: "不代表負面結果或懲罰。",
    interpretationLimit: "指向界線與紀律檢視，不代表必定發生破壞或爭執。",
    sourceBasis: "Liber 777 / The Book of Thoth / 網站簡化說明（TOL-KB-1.0-draft）",
  },
  6: {
    id: 6,
    shortKeyword: "平衡・核心整合",
    planetCorrespondence: "太陽（Sun）",
    detailedFunction: "和諧、中心性、平衡與自我核心整合。",
    commonMisconception: "不代表外貌美麗，也不代表目前已達成平衡。",
    interpretationLimit: "指向整合焦點與中心協調，仍須以實際行為驗證。",
    sourceBasis: "Liber 777 / The Book of Thoth / 網站簡化說明（TOL-KB-1.0-draft）",
  },
  7: {
    id: 7,
    shortKeyword: "情感・欲望",
    planetCorrespondence: "金星（Venus）",
    detailedFunction: "情感、欲望、價值追求與持續驅力。",
    commonMisconception: "不代表事件成功或必勝，亦可能呈現執著張力。",
    interpretationLimit: "聚焦於內在渴望與情感驅力，不代表外在結果已達成。",
    sourceBasis: "Liber 777 / The Book of Thoth / 網站簡化說明（TOL-KB-1.0-draft）",
  },
  8: {
    id: 8,
    shortKeyword: "理性・分析",
    planetCorrespondence: "水星（Mercury）",
    detailedFunction: "理性、語言、分析、規則與心智組織。",
    commonMisconception: "不代表榮耀或客觀絕對正確。",
    interpretationLimit: "指向思考與語言架構，不等同於事實已被證實。",
    sourceBasis: "Liber 777 / The Book of Thoth / 網站簡化說明（TOL-KB-1.0-draft）",
  },
  9: {
    id: 9,
    shortKeyword: "意象・潛在模式",
    planetCorrespondence: "月亮（Moon）",
    detailedFunction: "意象、潛在模式、直覺與現實形成前的過渡基礎。",
    commonMisconception: "不代表現實條件已穩固確立。",
    interpretationLimit: "仍屬成形前的心理／意象層，不代表具體行動已落地。",
    sourceBasis: "Liber 777 / The Book of Thoth / 網站簡化說明（TOL-KB-1.0-draft）",
  },
  10: {
    id: 10,
    shortKeyword: "物質・現實生活",
    planetCorrespondence: "四元素／地球（Earth）",
    detailedFunction: "物質世界、具體生活與現實層面的呈現與承擔。",
    commonMisconception: "不代表實際事件或行動已經發生。",
    interpretationLimit: "僅表象徵焦點位於現實生活領域，是否落實須由現實紀錄核驗。",
    sourceBasis: "Liber 777 / The Book of Thoth / 網站簡化說明（TOL-KB-1.0-draft）",
  },
};

export const PATH_KNOWLEDGE_BY_NUM: Record<number, PathKnowledge> = {
  11: {
    pathNumber: 11,
    endpointRelation: "起源、純粹可能性與創造原始動力之間的關聯。",
    tpisReferenceNote: "無預設前提的開放潛能與跳躍原型（《托特之書》／TPIS V1.0）。",
    sourceBasis: "原典對應 P11 Aleph（風）＋網站簡化關聯",
  },
  12: {
    pathNumber: 12,
    endpointRelation: "純粹起源與成形結構之間的傳遞與轉譯關聯。",
    tpisReferenceNote: "心智意志、訊號傳遞與技藝運作原型（《托特之書》／TPIS V1.0）。",
    sourceBasis: "原典對應 P12 Beth（水星）＋網站簡化關聯",
  },
  13: {
    pathNumber: 13,
    endpointRelation: "源頭可能性與核心整合之間的靜默映照關聯。",
    tpisReferenceNote: "直覺洞察、內在帷幕與尚未顯化之感知（《托特之書》／TPIS V1.0）。",
    sourceBasis: "原典對應 P13 Gimel（月亮）＋網站簡化關聯",
  },
  14: {
    pathNumber: 14,
    endpointRelation: "原始創造動力與承載結構之間的孕育關聯。",
    tpisReferenceNote: "滋養、生長與形式孕育原型（《托特之書》／TPIS V1.0）。",
    sourceBasis: "原典對應 P14 Daleth（金星）＋網站簡化關聯",
  },
  15: {
    pathNumber: 15,
    endpointRelation: "原始創發動能與中心整合之間的明晰視野關聯（克勞利 P15）。",
    tpisReferenceNote: "希望、澄明視野與能量疏導原型（《托特之書》／TPIS V1.0）。",
    sourceBasis: "原典對應 P15 Heh（水瓶座，Crowley）＋網站簡化關聯",
  },
  16: {
    pathNumber: 16,
    endpointRelation: "初始動能與秩序支持之間的傳承與規範關聯。",
    tpisReferenceNote: "傳統架構、價值教導與穩定信念（《托特之書》／TPIS V1.0）。",
    sourceBasis: "原典對應 P16 Vau（金牛座）＋網站簡化關聯",
  },
  17: {
    pathNumber: 17,
    endpointRelation: "承載結構與核心整合之間的選擇與結合關聯。",
    tpisReferenceNote: "對立辨識、選擇與整合張力原型（《托特之書》／TPIS V1.0）。",
    sourceBasis: "原典對應 P17 Zain（雙子座）＋網站簡化關聯",
  },
  18: {
    pathNumber: 18,
    endpointRelation: "形式承載與界線約束之間的承裝與定向關聯。",
    tpisReferenceNote: "自律掌控、防護框架與方向推進（《托特之書》／TPIS V1.0）。",
    sourceBasis: "原典對應 P18 Cheth（巨蟹座）＋網站簡化關聯",
  },
  19: {
    pathNumber: 19,
    endpointRelation: "擴展支持與界線約束之間的內在張力與生命力協調。",
    tpisReferenceNote: "激情駕馭、勇氣與力量整合原型（《托特之書》／TPIS V1.0）。",
    sourceBasis: "原典對應 P19 Teth（獅子座，XI 慾望）＋網站簡化關聯",
  },
  20: {
    pathNumber: 20,
    endpointRelation: "外在擴展秩序與內在核心整合之間的內省關聯。",
    tpisReferenceNote: "獨立審視、沉潛聚焦與自我探索（《托特之書》／TPIS V1.0）。",
    sourceBasis: "原典對應 P20 Yod（處女座）＋網站簡化關聯",
  },
  21: {
    pathNumber: 21,
    endpointRelation: "擴展秩序與情感欲望之間的循環變動關聯。",
    tpisReferenceNote: "週期轉折、機緣變動與結構流轉（《托特之書》／TPIS V1.0）。",
    sourceBasis: "原典對應 P21 Kaph（木星）＋網站簡化關聯",
  },
  22: {
    pathNumber: 22,
    endpointRelation: "嚴厲界線與核心平衡之間的精準校準關聯。",
    tpisReferenceNote: "動態平衡、界線權衡與責任對應（《托特之書》／TPIS V1.0）。",
    sourceBasis: "原典對應 P22 Lamed（天秤座，VIII 調節）＋網站簡化關聯",
  },
  23: {
    pathNumber: 23,
    endpointRelation: "界線約束與理性分析之間的暫停與視角轉換關聯。",
    tpisReferenceNote: "停滯反觀、鬆手舊視角與重新評估（《托特之書》／TPIS V1.0）。",
    sourceBasis: "原典對應 P23 Mem（水）＋網站簡化關聯",
  },
  24: {
    pathNumber: 24,
    endpointRelation: "核心整合與情感欲望之間的汰換與重組關聯。",
    tpisReferenceNote: "階段終結、深層轉化與結構更新（《托特之書》／TPIS V1.0）。",
    sourceBasis: "原典對應 P24 Nun（天蠍座）＋網站簡化關聯",
  },
  25: {
    pathNumber: 25,
    endpointRelation: "核心整合與潛在意象之間的調和與煉成關聯。",
    tpisReferenceNote: "異質調和、適度融合與中道協調（《托特之書》／TPIS V1.0）。",
    sourceBasis: "原典對應 P25 Samekh（射手座）＋網站簡化關聯",
  },
  26: {
    pathNumber: 26,
    endpointRelation: "核心平衡與理性規則之間的執著、束縛或物質張力關聯。",
    tpisReferenceNote: "依附張力、現實誘因與自我覺察考驗（《托特之書》／TPIS V1.0）。",
    sourceBasis: "原典對應 P26 Ayin（摩羯座）＋網站簡化關聯",
  },
  27: {
    pathNumber: 27,
    endpointRelation: "情感欲望與理性認知之間的張力，以及既有結構受挑戰或重新檢視的象徵關聯。",
    tpisReferenceNote: "僵化結構鬆動、突發衝擊與重估原型（《托特之書》／TPIS V1.0）。",
    sourceBasis: "原典對應 P27 Peh（火星）＋網站簡化關聯",
  },
  28: {
    pathNumber: 28,
    endpointRelation: "情感價值驅力與潛在模式之間建立秩序、主導權與架構的象徵關聯（克勞利 P28）。",
    tpisReferenceNote: "主導權、秩序建構與責任承擔原型（《托特之書》／TPIS V1.0）。",
    sourceBasis: "原典對應 P28 Tzaddi（牡羊座，Crowley）＋網站簡化關聯",
  },
  29: {
    pathNumber: 29,
    endpointRelation: "情感欲望與物質現實之間的模糊過渡與投射檢視關聯。",
    tpisReferenceNote: "不確定性、潛意識投射與情緒暗流（《托特之書》／TPIS V1.0）。",
    sourceBasis: "原典對應 P29 Qoph（雙魚座）＋網站簡化關聯",
  },
  30: {
    pathNumber: 30,
    endpointRelation: "理性分析與潛在意象之間的明朗化與清晰表達關聯。",
    tpisReferenceNote: "明晰展現、活力與開放覺察原型（《托特之書》／TPIS V1.0）。",
    sourceBasis: "原典對應 P30 Resh（太陽）＋網站簡化關聯",
  },
  31: {
    pathNumber: 31,
    endpointRelation: "理性認知結構與物質現實生活之間的階段評估與重啟關聯。",
    tpisReferenceNote: "階段總結、視角更新與新週期評估（《托特之書》／TPIS V1.0）。",
    sourceBasis: "原典對應 P31 Shin（火／靈）＋網站簡化關聯",
  },
  32: {
    pathNumber: 32,
    endpointRelation: "潛在模式與物質現實生活之間的整合收束關聯。",
    tpisReferenceNote: "週期完整、現實框架整合與落地界線（《托特之書》／TPIS V1.0）。",
    sourceBasis: "原典對應 P32 Tau（土星／土）＋網站簡化關聯",
  },
};
