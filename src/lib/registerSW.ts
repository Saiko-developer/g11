import { useSyncExternalStore } from "react";

type Status = "preparing" | "ready" | "incomplete";
let status: Status = "preparing";
const listeners = new Set<() => void>();
function publish(next: Status) {
  status = next;
  listeners.forEach((listener) => listener());
}

export function useTextbookOfflineStatus() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => status,
    () => "preparing" as Status,
  );
}

function allowed() {
  const { hostname, search } = window.location;
  return (
    import.meta.env.PROD &&
    window.self === window.top &&
    new URLSearchParams(search).get("sw") !== "off" &&
    !/^(?:id-preview|preview)(?:-[a-z0-9]+)?--/.test(hostname) &&
    !/^project--.+-dev\./.test(hostname) &&
    !/(^|\.)(?:lovableproject(?:-dev)?\.com|beta\.lovable\.dev)$/.test(hostname)
  );
}

export function registerAppServiceWorker() {
  if (!("serviceWorker" in navigator) || !allowed()) {
    publish("incomplete");
    return;
  }
  const worker = navigator.serviceWorker;
  function check() {
    const controller = worker.controller;
    if (!controller) return;
    const channel = new MessageChannel();
    const timer = setTimeout(() => {
      channel.port1.close();
      publish("incomplete");
    }, 3000);
    channel.port1.onmessage = ({ data }) => {
      channel.port1.close();
      clearTimeout(timer);
      publish(data === true ? "ready" : "incomplete");
    };
    controller.postMessage("academy-textbook-status", [channel.port2]);
  }
  async function register() {
    if (!navigator.onLine) return;
    try {
      const registration = await worker.register("/sw.js", { updateViaCache: "none" });
      const inspect = () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener("statechange", () => {
          if (installing.state === "redundant") {
            if (worker.controller) check();
            else publish("incomplete");
          }
        });
      };
      registration.addEventListener("updatefound", inspect);
      inspect();
    } catch {
      publish("incomplete");
    }
  }
  worker.addEventListener("controllerchange", check);
  window.addEventListener("online", register);
  check();
  void register();
  return () => {
    worker.removeEventListener("controllerchange", check);
    window.removeEventListener("online", register);
  };
}
