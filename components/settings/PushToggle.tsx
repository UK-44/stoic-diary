"use client";

import { useEffect, useState } from "react";
import {
  deleteSubscription,
  saveSubscription,
  sendTestNotification,
  type SubscriptionInput,
} from "@/lib/notification/actions";

type Status =
  | "loading"
  | "needs-install" // iPhone / iPad の Safari で開いている（ホーム画面への追加が必要）
  | "unsupported"
  | "denied"
  | "off"
  | "on";

const HELP: Partial<Record<Status, string>> = {
  "needs-install":
    "iPhone で通知を受け取るには、Safari の共有ボタンから「ホーム画面に追加」し、追加したアイコンからこの画面を開いてください。",
  unsupported: "このブラウザは通知に対応していません。",
  denied:
    "通知が拒否されています。端末の「設定」→「通知」→「Stoic Diary」（パソコンではブラウザのサイト設定）で許可してから、開き直してください。",
};

/** この端末で通知を受け取るかどうかの切り替え。 */
export function PushToggle({ publicKey }: { publicKey: string | null }) {
  const [status, setStatus] = useState<Status>("loading");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    detectStatus().then((s) => {
      if (!cancelled) setStatus(s);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function run(task: () => Promise<string | null>) {
    setBusy(true);
    setMessage(null);
    try {
      setMessage(await task());
    } catch (e) {
      console.error(e);
      setMessage("うまくいきませんでした。時間をおいて試してください。");
    } finally {
      setBusy(false);
    }
  }

  const turnOn = () =>
    run(async () => {
      // iOS はタップ操作の中でしか許可を求められないので、最初に呼ぶ。
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus(permission === "denied" ? "denied" : "off");
        return null;
      }
      await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: publicKey!,
      });
      const r = await saveSubscription(toInput(subscription));
      if (!r.ok) {
        await subscription.unsubscribe();
        return r.error;
      }
      setStatus("on");
      return "この端末で通知を受け取ります";
    });

  const turnOff = () =>
    run(async () => {
      const subscription = await currentSubscription();
      if (subscription) {
        await deleteSubscription(subscription.endpoint);
        await subscription.unsubscribe();
      }
      setStatus("off");
      return null;
    });

  const sendTest = () =>
    run(async () => {
      const r = await sendTestNotification();
      return r.ok ? "テスト通知を送りました" : r.error;
    });

  const help = publicKey ? HELP[status] : "サーバー側の通知設定がまだ完了していません。";

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-zinc-800 px-4 py-3">
      <div className="flex items-center justify-between gap-4">
        <span className="text-sm">この端末で通知を受け取る</span>
        <Switch
          label="この端末で通知を受け取る"
          checked={status === "on"}
          disabled={!publicKey || busy || (status !== "on" && status !== "off")}
          onChange={(next) => void (next ? turnOn() : turnOff())}
        />
      </div>
      {help && <p className="text-xs leading-relaxed text-zinc-500">{help}</p>}
      {status === "on" && (
        <button
          onClick={() => void sendTest()}
          disabled={busy}
          className="self-start rounded border border-zinc-700 px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-900 disabled:opacity-50"
        >
          テスト通知を送る
        </button>
      )}
      {message && (
        <p role="status" className="text-xs text-zinc-400">
          {message}
        </p>
      )}
    </section>
  );
}

export function Switch({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-40 ${
        checked ? "bg-emerald-500" : "bg-zinc-700"
      }`}
    >
      <span
        className={`absolute left-1 top-1 h-5 w-5 rounded-full bg-white transition-transform ${
          checked ? "translate-x-5" : ""
        }`}
      />
    </button>
  );
}

async function currentSubscription() {
  const registration = await navigator.serviceWorker.getRegistration("/");
  return (await registration?.pushManager.getSubscription()) ?? null;
}

async function detectStatus(): Promise<Status> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    // iPadOS は Mac を名乗るため、タッチ対応かどうかも見る。
    const isIos =
      /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    const installed = window.matchMedia("(display-mode: standalone)").matches;
    return isIos && !installed ? "needs-install" : "unsupported";
  }
  if (Notification.permission === "denied") return "denied";
  try {
    const subscription = await currentSubscription();
    if (!subscription || Notification.permission !== "granted") return "off";
    // サーバー側で送り先が失われていても復旧できるよう、開くたびに登録し直す。
    return (await saveSubscription(toInput(subscription))).ok ? "on" : "off";
  } catch (e) {
    console.error(e);
    return "off";
  }
}

function toInput(subscription: PushSubscription): SubscriptionInput {
  const { endpoint, keys } = subscription.toJSON();
  return { endpoint: endpoint!, keys: { p256dh: keys!.p256dh, auth: keys!.auth } };
}
