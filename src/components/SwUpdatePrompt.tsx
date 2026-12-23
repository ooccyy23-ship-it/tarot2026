import { useEffect, useRef, useState } from "react";

const SW_UPDATE_AVAILABLE_EVENT = "tarot:sw-update-available";

export function SwUpdatePrompt() {
  const [waitingRegistration, setWaitingRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const [updating, setUpdating] = useState(false);
  const reloadingRef = useRef(false);

  useEffect(() => {
    const handleUpdateAvailable = (event: Event) => {
      const detail = (event as CustomEvent<{ registration?: ServiceWorkerRegistration }>).detail;
      if (detail?.registration) {
        setWaitingRegistration(detail.registration);
      }
    };
    window.addEventListener(SW_UPDATE_AVAILABLE_EVENT, handleUpdateAvailable);
    return () => window.removeEventListener(SW_UPDATE_AVAILABLE_EVENT, handleUpdateAvailable);
  }, []);

  if (!waitingRegistration) return null;

  const handleApplyUpdate = () => {
    if (updating) return;
    setUpdating(true);
    const sw = navigator.serviceWorker;
    if (sw) {
      sw.addEventListener("controllerchange", () => {
        if (reloadingRef.current) return;
        reloadingRef.current = true;
        window.location.reload();
      });
    }
    if (waitingRegistration.waiting) {
      waitingRegistration.waiting.postMessage({ type: "SKIP_WAITING" });
    } else {
      window.location.reload();
    }
  };

  return (
    <div className="network-slim-bar is-pending sw-update-bar" role="status" aria-live="polite">
      <span className="network-slim-dot" aria-hidden="true" />
      <span>✦ 已有新版本可用</span>
      <button
        type="button"
        className="network-slim-action-btn"
        disabled={updating}
        onClick={handleApplyUpdate}
      >
        {updating ? "更新中…" : "立即更新"}
      </button>
      <button
        type="button"
        className="network-slim-dismiss-btn"
        disabled={updating}
        onClick={() => setWaitingRegistration(null)}
      >
        稍後
      </button>
    </div>
  );
}
