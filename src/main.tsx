import React from "react";
import ReactDOM from "react-dom/client";
import { AppRouter } from "./app/AppRouter";
import { AuthProvider } from "./features/auth/AuthProvider";
import { AuthGate } from "./features/auth/components/AuthGate";
import "./styles.css";
import "./styles-v3.css";
import "./styles-midnight.css";

export const SW_UPDATE_AVAILABLE_EVENT = "tarot:sw-update-available";

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker
      .register("./sw.js")
      .then((registration) => {
        const notifyUpdate = () => {
          window.dispatchEvent(
            new CustomEvent(SW_UPDATE_AVAILABLE_EVENT, { detail: { registration } }),
          );
        };

        if (registration.waiting && navigator.serviceWorker.controller) {
          notifyUpdate();
        }

        registration.addEventListener("updatefound", () => {
          const newWorker = registration.installing;
          if (!newWorker) return;
          newWorker.addEventListener("statechange", () => {
            if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
              notifyUpdate();
            }
          });
        });
      })
      .catch(() => {
        // Ignore service worker registration errors in unsupported contexts.
      });
  });
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AuthProvider>
      <AuthGate>
        <AppRouter />
      </AuthGate>
    </AuthProvider>
  </React.StrictMode>,
);
