import { useEffect, useRef, useState } from "react";
import { useOnlineStatus } from "../hooks/useOnlineStatus";
import {
  AC_PENDING_QUEUE_CHANGED_EVENT,
  flushPendingAnswerCoverageQueue,
  listPendingAnswerCoverageQueue,
  STORAGE_QUOTA_WARNING_EVENT,
} from "../features/answerCoverage/storage/answerCoverageStorage";

export function NetworkStatusNotice() {
  const online = useOnlineStatus();
  const [restored, setRestored] = useState(false);
  const [pendingCount, setPendingCount] = useState(() => listPendingAnswerCoverageQueue().length);
  const [flushing, setFlushing] = useState(false);
  const [flushNotice, setFlushNotice] = useState("");
  const [quotaWarning, setQuotaWarning] = useState("");
  const experiencedOffline = useRef(!navigator.onLine);

  useEffect(() => {
    const syncPendingCount = () => setPendingCount(listPendingAnswerCoverageQueue().length);
    const handleQuotaWarning = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string }>).detail;
      setQuotaWarning(detail?.message || "瀏覽器本機儲存空間已滿，請立即匯出完整 JSON 備份。");
    };
    window.addEventListener(AC_PENDING_QUEUE_CHANGED_EVENT, syncPendingCount);
    window.addEventListener(STORAGE_QUOTA_WARNING_EVENT, handleQuotaWarning);
    return () => {
      window.removeEventListener(AC_PENDING_QUEUE_CHANGED_EVENT, syncPendingCount);
      window.removeEventListener(STORAGE_QUOTA_WARNING_EVENT, handleQuotaWarning);
    };
  }, []);

  useEffect(() => {
    if (!online) {
      experiencedOffline.current = true;
      setRestored(false);
      return;
    }
    if (!experiencedOffline.current) return;
    setRestored(true);
    const timer = window.setTimeout(() => setRestored(false), 3200);
    return () => window.clearTimeout(timer);
  }, [online]);

  const handleFlushPending = async () => {
    if (flushing || !online) return;
    setFlushing(true);
    setFlushNotice("");
    try {
      const res = await flushPendingAnswerCoverageQueue();
      setPendingCount(listPendingAnswerCoverageQueue().length);
      const parts: string[] = [];
      if (res.committed > 0) parts.push(`成功補送 ${res.committed} 筆`);
      if (res.skipped > 0) parts.push(`已存在略過 ${res.skipped} 筆`);
      if (res.blocked > 0) parts.push(`衝突保留 ${res.blocked} 筆`);
      if (res.unavailable > 0) parts.push(`雲端暫無法連線 ${res.unavailable} 筆`);
      setFlushNotice(parts.length > 0 ? `補送完成：${parts.join("、")}。` : "目前無待補送項目。");
    } finally {
      setFlushing(false);
    }
  };

  return (
    <>
      {!online ? (
        <div className="network-slim-bar is-offline" role="status" aria-live="polite">
          <span className="network-slim-dot" aria-hidden="true" />
          <span>目前離線 · 顯示本機快取資料，恢復連線後即可同步至雲端</span>
        </div>
      ) : restored ? (
        <div className="network-slim-bar is-online" role="status" aria-live="polite">
          <span className="network-slim-dot" aria-hidden="true" />
          <span>✓ 網路已恢復連線</span>
        </div>
      ) : null}

      {online && pendingCount > 0 ? (
        <div className="network-slim-bar is-pending" role="status" aria-live="polite">
          <span className="network-slim-dot" aria-hidden="true" />
          <span>有 <strong>{pendingCount}</strong> 筆離線暫存的 AC 評估尚未同步至雲端</span>
          <button
            type="button"
            className="network-slim-action-btn"
            disabled={flushing}
            onClick={() => void handleFlushPending()}
          >
            {flushing ? "補送中…" : "立即補送"}
          </button>
        </div>
      ) : null}

      {flushNotice ? (
        <div className="network-slim-bar is-online" role="status" aria-live="polite">
          <span>{flushNotice}</span>
          <button type="button" className="network-slim-dismiss-btn" onClick={() => setFlushNotice("")}>
            關閉
          </button>
        </div>
      ) : null}

      {quotaWarning ? (
        <div className="network-slim-bar is-offline" role="alert">
          <span>⚠ {quotaWarning}</span>
          <button type="button" className="network-slim-dismiss-btn" onClick={() => setQuotaWarning("")}>
            關閉
          </button>
        </div>
      ) : null}
    </>
  );
}
