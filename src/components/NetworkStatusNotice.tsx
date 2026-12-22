import { useEffect, useRef, useState } from "react";
import { useOnlineStatus } from "../hooks/useOnlineStatus";

export function NetworkStatusNotice() {
  const online = useOnlineStatus();
  const [restored, setRestored] = useState(false);
  const experiencedOffline = useRef(!navigator.onLine);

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

  if (!online) {
    return (
      <div className="network-slim-bar is-offline" role="status" aria-live="polite">
        <span className="network-slim-dot" aria-hidden="true" />
        <span>目前離線 · 顯示本機快取資料，恢復連線後即可同步至雲端</span>
      </div>
    );
  }
  if (restored) {
    return (
      <div className="network-slim-bar is-online" role="status" aria-live="polite">
        <span className="network-slim-dot" aria-hidden="true" />
        <span>✓ 網路已恢復連線</span>
      </div>
    );
  }
  return null;
}
