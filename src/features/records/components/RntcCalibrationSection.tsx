import { useEffect, useMemo, useState } from "react";
import { listTimeAnalyses } from "../../timeAnalysis/storage/timeAnalysisService";
import { TIME_OUTCOME_LABELS, type TimeAnalysisRecord } from "../../timeAnalysis/types/timeAnalysis";
import {
  calculateRoleTagConstructSummary,
  calculateTimeRealityCalibration,
  type OutcomeBucketMetrics,
} from "../logic/rntcCalibration";
import type { ParsedTarotRecord } from "../types/tarotRecord";

function formatRate(value: number | null): string {
  return value === null ? "—" : `${value.toFixed(1)}%`;
}

function ComparisonBarRow({
  label,
  bucket,
  barColor,
}: {
  label: string;
  bucket: OutcomeBucketMetrics;
  barColor: string;
}) {
  const width = bucket.eventRatePct ?? 0;
  return (
    <div className="rntc-cal-bar-row">
      <div className="rntc-cal-bar-head">
        <span>
          {label}
          <small>（有效檢核 {bucket.decisiveCount} 筆{bucket.unconfirmedCount > 0 ? `，另有 ${bucket.unconfirmedCount} 筆 U` : ""}）</small>
        </span>
        <strong>{bucket.eventRatePct === null ? "尚無有效樣本" : `${bucket.eventRatePct.toFixed(1)}% 發生事件`}</strong>
      </div>
      <div className="rntc-cal-bar-track" aria-hidden="true">
        <div className="rntc-cal-bar-fill" style={{ width: `${width}%`, background: barColor }} />
      </div>
    </div>
  );
}

export function RntcCalibrationSection({ records }: { records: ParsedTarotRecord[] }) {
  const [timeAnalyses, setTimeAnalyses] = useState<TimeAnalysisRecord[]>([]);
  const [loadingTime, setLoadingTime] = useState(true);
  const [timeError, setTimeError] = useState("");

  useEffect(() => {
    let active = true;
    setLoadingTime(true);
    setTimeError("");
    void listTimeAnalyses()
      .then((result) => {
        if (active) setTimeAnalyses(result.items);
      })
      .catch(() => {
        if (active) setTimeError("暫時無法讀取時間分析核對紀錄。");
      })
      .finally(() => {
        if (active) setLoadingTime(false);
      });
    return () => { active = false; };
  }, []);

  const calibration = useMemo(() => calculateTimeRealityCalibration(timeAnalyses), [timeAnalyses]);
  const roleSummary = useMemo(() => calculateRoleTagConstructSummary(records), [records]);

  return (
    <section className="panel rntc-calibration-panel" aria-labelledby="rntc-calibration-title">
      <div className="section-heading rntc-calibration-heading">
        <div>
          <p className="eyebrow">RNTC Empirical Calibration</p>
          <h2 id="rntc-calibration-title">現實校準儀表板與角色位結構</h2>
          <p>
            彙總時間分析（T 模型）已檢核之 <code>C/M/R/N/U</code> 現實結果，並依題目角色標籤（<code>OBSTACLE</code> / <code>CONDITION</code> / <code>VERIFY</code> 等）拆解 N 模型構念結構。
          </p>
        </div>
        <a className="ghost-button compact-button button-link" href="#/time-analysis">
          前往時間分析回填
        </a>
      </div>

      {/* Part A: T-Model Reality Outcome Calibration */}
      <div className="rntc-cal-block">
        <div className="rntc-cal-block-head">
          <h3>一、現實核對實證校準（T 模型已檢核窗口）</h3>
          {calibration.isSmallSample && calibration.totalVerified > 0 ? (
            <span className="rntc-small-sample-badge">探索期小樣本（{calibration.totalVerified} 筆，建議累積 ≥ 10 筆再判讀比例）</span>
          ) : null}
        </div>

        {loadingTime ? (
          <div className="rntc-cal-empty">正在載入時間分析核對資料…</div>
        ) : timeError ? (
          <div className="rntc-cal-empty">{timeError}</div>
        ) : calibration.totalVerified === 0 ? (
          <div className="rntc-cal-empty">
            <strong>尚未有已回填 C / M / R / N / U 的檢核窗口</strong>
            <p>
              目前共有 {calibration.totalAnalyses} 筆時間分析（{calibration.pendingWindows} 個待檢核窗口）；於「時間分析」回填現實結果後，此處會自動累計校準分布與正逆位／大小牌事件發生率。
            </p>
          </div>
        ) : (
          <>
            <div className="rntc-cal-kpi-grid">
              <article className="rntc-cal-kpi">
                <span>已完成現實核對</span>
                <strong>{calibration.totalVerified} 窗口</strong>
                <small>來自 {calibration.totalAnalyses} 筆時間分析 · 待檢核 {calibration.pendingWindows}</small>
              </article>
              <article className="rntc-cal-kpi is-event">
                <span>實際發生事件（C+M+R）</span>
                <strong>{formatRate(calibration.eventOccurredRatePct)}</strong>
                <small>共 {calibration.eventOccurredCount} 筆（C {calibration.counts.C} · M {calibration.counts.M} · R {calibration.counts.R}）</small>
              </article>
              <article className="rntc-cal-kpi is-none">
                <span>無事件（N）</span>
                <strong>{formatRate(calibration.noEventRatePct)}</strong>
                <small>共 {calibration.counts.N} 筆未觀察到目標事件</small>
              </article>
              <article className="rntc-cal-kpi is-unconfirmed">
                <span>無法確認（U）</span>
                <strong>{formatRate(calibration.unconfirmedRatePct)}</strong>
                <small>共 {calibration.counts.U} 筆缺乏明確外部訊號</small>
              </article>
            </div>

            <div className="rntc-cal-stacked-wrap">
              <div className="rntc-cal-stacked-bar" role="img" aria-label="C M R N U 實證分布長條圖">
                {calibration.sharesPct.C > 0 ? <div style={{ width: `${calibration.sharesPct.C}%`, background: "#34d399" }} title={`${TIME_OUTCOME_LABELS.C} ${calibration.sharesPct.C}%`} /> : null}
                {calibration.sharesPct.M > 0 ? <div style={{ width: `${calibration.sharesPct.M}%`, background: "#56ccf2" }} title={`${TIME_OUTCOME_LABELS.M} ${calibration.sharesPct.M}%`} /> : null}
                {calibration.sharesPct.R > 0 ? <div style={{ width: `${calibration.sharesPct.R}%`, background: "#a78bfa" }} title={`${TIME_OUTCOME_LABELS.R} ${calibration.sharesPct.R}%`} /> : null}
                {calibration.sharesPct.N > 0 ? <div style={{ width: `${calibration.sharesPct.N}%`, background: "#64748b" }} title={`${TIME_OUTCOME_LABELS.N} ${calibration.sharesPct.N}%`} /> : null}
                {calibration.sharesPct.U > 0 ? <div style={{ width: `${calibration.sharesPct.U}%`, background: "#fbbf24" }} title={`${TIME_OUTCOME_LABELS.U} ${calibration.sharesPct.U}%`} /> : null}
              </div>
              <div className="rntc-cal-legend">
                <span><i style={{ background: "#34d399" }} />{TIME_OUTCOME_LABELS.C} {calibration.sharesPct.C}%</span>
                <span><i style={{ background: "#56ccf2" }} />{TIME_OUTCOME_LABELS.M} {calibration.sharesPct.M}%</span>
                <span><i style={{ background: "#a78bfa" }} />{TIME_OUTCOME_LABELS.R} {calibration.sharesPct.R}%</span>
                <span><i style={{ background: "#64748b" }} />{TIME_OUTCOME_LABELS.N} {calibration.sharesPct.N}%</span>
                <span><i style={{ background: "#fbbf24" }} />{TIME_OUTCOME_LABELS.U} {calibration.sharesPct.U}%</span>
              </div>
            </div>

            <div className="rntc-cal-compare-grid">
              <div className="rntc-cal-subcard">
                <h4>正位 vs 逆位：現實事件發生率（排除 U）</h4>
                <ComparisonBarRow label="正位牌卡" bucket={calibration.byOrientation.upright} barColor="#34d399" />
                <ComparisonBarRow label="逆位牌卡" bucket={calibration.byOrientation.reversed} barColor="#f47292" />
              </div>
              <div className="rntc-cal-subcard">
                <h4>大阿爾克那 vs 小阿爾克那：現實事件發生率（排除 U）</h4>
                <ComparisonBarRow label="大阿爾克那" bucket={calibration.byArcana.major} barColor="#eab364" />
                <ComparisonBarRow label="小阿爾克那" bucket={calibration.byArcana.minor} barColor="#56ccf2" />
              </div>
            </div>
          </>
        )}
      </div>

      {/* Part B: Role Tag × N-Model Construct Breakdown */}
      <div className="rntc-cal-block">
        <div className="rntc-cal-block-head">
          <h3>二、題目角色位 × N 模型構念結構（依目前篩選紀元）</h3>
          {roleSummary.taggedCardCount > 0 ? (
            <span className="rntc-cal-meta-chip">
              已辨識 {roleSummary.taggedCardCount} 張標記牌卡 · {roleSummary.taggedGroupCount} 組題組
            </span>
          ) : null}
        </div>

        {roleSummary.roles.length === 0 ? (
          <div className="rntc-cal-empty">
            <strong>目前篩選範圍內尚無角色標籤題目</strong>
            <p>
              當題目包含英文括號標籤（如 <code>（OBSTACLE）</code>、<code>（CONDITION）</code>、<code>（VERIFY）</code>）或「<code>中文短標｜題目內容</code>」（如 <code>深層擔憂｜</code>、<code>行動轉化｜</code>）時，系統會自動按 RNTC 功能位彙整正逆位比例、大小牌占比與 N 模型高頻構念。
            </p>
          </div>
        ) : (
          <div className="rntc-role-grid">
            {roleSummary.roles.map((role) => (
              <article className="rntc-role-card" key={role.roleTag}>
                <div className="rntc-role-card-head">
                  <span className={`question-role-badge is-${role.roleTone}`}>
                    {role.roleSubtitle ? `${role.roleTag} · ${role.roleSubtitle}` : role.roleTag}
                  </span>
                  <small>{role.totalCards} 張牌 · {role.groupCount} 組</small>
                </div>
                {role.sampleLabels.length > 0 ? (
                  <p className="rntc-role-samples">涵蓋：{role.sampleLabels.join("、")}</p>
                ) : null}
                <div className="rntc-role-stats-line">
                  <span>正位 <b>{role.uprightCount}</b> / 逆位 <b>{role.reversedCount}</b>（正位 {role.uprightRatePct}%）</span>
                  <span>大牌 <b>{role.majorRatePct}%</b></span>
                </div>
                <div className="rntc-role-constructs">
                  {role.topConstructs.map((hit) => (
                    <div className="rntc-cal-bar-row" key={hit.constructId}>
                      <div className="rntc-cal-bar-head">
                        <span>{hit.label}</span>
                        <strong>{hit.count} 張（{hit.sharePct}%）</strong>
                      </div>
                      <div className="rntc-cal-bar-track" aria-hidden="true">
                        <div className="rntc-cal-bar-fill" style={{ width: `${hit.sharePct}%`, background: hit.color }} />
                      </div>
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
