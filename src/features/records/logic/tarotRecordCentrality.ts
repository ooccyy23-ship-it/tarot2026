import { calculateTarotCooccurrenceMatrix } from "./tarotRecordCooccurrence";
import type { ParsedTarotRecord } from "../types/tarotRecord";

export type TarotCardCentrality = {
  cardName: string;
  groupCount: number;
  degree: number;
  weightedDegree: number;
  betweenness: number;
  closeness: number;
};

export type TarotCentralityResult = {
  cards: TarotCardCentrality[];
  totalCards: number;
  connectedCards: number;
  totalGroups: number;
  maxPairCount: number;
  minimumCount: number;
};

function buildNeighbors(weights: number[][]): number[][] {
  return weights.map((row) => row.flatMap((weight, index) => weight > 0 ? [index] : []));
}

function calculateBetweenness(neighbors: number[][]): number[] {
  const nodeCount = neighbors.length;
  const scores = Array<number>(nodeCount).fill(0);

  for (let source = 0; source < nodeCount; source += 1) {
    const stack: number[] = [];
    const predecessors = Array.from({ length: nodeCount }, () => [] as number[]);
    const pathCounts = Array<number>(nodeCount).fill(0);
    const distances = Array<number>(nodeCount).fill(-1);
    const queue: number[] = [source];
    let queueIndex = 0;
    pathCounts[source] = 1;
    distances[source] = 0;

    while (queueIndex < queue.length) {
      const node = queue[queueIndex];
      queueIndex += 1;
      stack.push(node);
      neighbors[node].forEach((neighbor) => {
        if (distances[neighbor] < 0) {
          queue.push(neighbor);
          distances[neighbor] = distances[node] + 1;
        }
        if (distances[neighbor] === distances[node] + 1) {
          pathCounts[neighbor] += pathCounts[node];
          predecessors[neighbor].push(node);
        }
      });
    }

    const dependencies = Array<number>(nodeCount).fill(0);
    while (stack.length > 0) {
      const node = stack.pop() as number;
      predecessors[node].forEach((predecessor) => {
        if (pathCounts[node] === 0) return;
        dependencies[predecessor] += (pathCounts[predecessor] / pathCounts[node]) * (1 + dependencies[node]);
      });
      if (node !== source) scores[node] += dependencies[node];
    }
  }

  const normalization = nodeCount > 2 ? (nodeCount - 1) * (nodeCount - 2) : 0;
  return scores.map((score) => normalization > 0 ? score / normalization : 0);
}

function calculateHarmonicCloseness(neighbors: number[][]): number[] {
  const nodeCount = neighbors.length;
  if (nodeCount < 2) return Array<number>(nodeCount).fill(0);

  return neighbors.map((_, source) => {
    const distances = Array<number>(nodeCount).fill(-1);
    const queue: number[] = [source];
    let queueIndex = 0;
    distances[source] = 0;
    while (queueIndex < queue.length) {
      const node = queue[queueIndex];
      queueIndex += 1;
      neighbors[node].forEach((neighbor) => {
        if (distances[neighbor] >= 0) return;
        distances[neighbor] = distances[node] + 1;
        queue.push(neighbor);
      });
    }
    const reciprocalDistance = distances.reduce((total, distance, index) => (
      index === source || distance < 1 ? total : total + 1 / distance
    ), 0);
    return reciprocalDistance / (nodeCount - 1);
  });
}

export function calculateTarotCardCentrality(
  records: ParsedTarotRecord[],
  minimumCount = 1,
): TarotCentralityResult {
  const matrix = calculateTarotCooccurrenceMatrix(records, 78);
  const weights = matrix.counts.map((row) => row.map((count) => count >= minimumCount ? count : 0));
  const neighbors = buildNeighbors(weights);
  const betweenness = calculateBetweenness(neighbors);
  const closeness = calculateHarmonicCloseness(neighbors);

  const cards = matrix.cards.map((card, index) => ({
    ...card,
    degree: neighbors[index].length,
    weightedDegree: weights[index].reduce((total, count) => total + count, 0),
    betweenness: betweenness[index],
    closeness: closeness[index],
  })).sort((left, right) => right.degree - left.degree
    || right.betweenness - left.betweenness
    || right.closeness - left.closeness
    || right.weightedDegree - left.weightedDegree
    || right.groupCount - left.groupCount
    || left.cardName.localeCompare(right.cardName, "zh-Hant"));

  return {
    cards,
    totalCards: cards.length,
    connectedCards: cards.filter((card) => card.degree > 0).length,
    totalGroups: matrix.totalGroups,
    maxPairCount: matrix.maxCount,
    minimumCount,
  };
}

export type TarotCentralityGuardrail = {
  isSmallSample: boolean;
  isSparseGraph: boolean;
  showDegreeLeader: boolean;
  showBridgeLeader: boolean;
  showClosenessLeader: boolean;
  maxDegree: number;
  maxBetweenness: number;
  maxCloseness: number;
  noticeMessage: string | null;
};

export const CENTRALITY_MIN_RECOMMENDED_GROUPS = 20;

export function evaluateCentralityGuardrail(result: TarotCentralityResult): TarotCentralityGuardrail {
  const connected = result.cards.filter((card) => card.degree > 0);
  const maxDegree = connected.reduce((max, card) => Math.max(max, card.degree), 0);
  const maxBetweenness = connected.reduce((max, card) => Math.max(max, card.betweenness), 0);
  const maxCloseness = connected.reduce((max, card) => Math.max(max, card.closeness), 0);

  const isSmallSample = result.totalGroups < CENTRALITY_MIN_RECOMMENDED_GROUPS;
  const isSparseGraph = connected.length <= 2 || maxDegree <= 1;

  const showDegreeLeader = !isSparseGraph;
  const showBridgeLeader = maxBetweenness > 0;
  const showClosenessLeader = !isSparseGraph && maxCloseness >= 0.05;

  let noticeMessage: string | null = null;
  if (isSparseGraph) {
    noticeMessage = `目前共 ${result.totalGroups} 組（最低共現 ${result.minimumCount} 次門檻下僅 ${connected.length} 張相連牌卡），尚未形成連續網絡路徑；已隱藏平手預設冠軍避免誤判，建議調降至「1 次以上」或累積至 ${CENTRALITY_MIN_RECOMMENDED_GROUPS} 組以上再做結構推論。`;
  } else if (!showBridgeLeader) {
    noticeMessage = `在「最低共現 ${result.minimumCount} 次以上」門檻下，全網絡中介中心性皆為 0.000（尚無跨牌群橋接路徑），「最強橋接位置」已隱藏平手預設牌。`;
  } else if (isSmallSample) {
    noticeMessage = `目前共 ${result.totalGroups} 組（探索期，未達建議樣本門檻 ${CENTRALITY_MIN_RECOMMENDED_GROUPS} 組），中心性排名僅供初步結構觀察，暫不建議視為長期穩定核心。`;
  }

  return {
    isSmallSample,
    isSparseGraph,
    showDegreeLeader,
    showBridgeLeader,
    showClosenessLeader,
    maxDegree,
    maxBetweenness,
    maxCloseness,
    noticeMessage,
  };
}
