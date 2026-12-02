import { useState } from "react";
import { Button } from "@/components/ui/button";

type Settings = {
  tutorEnabled: boolean;
  unlimitedTesting: boolean;
  dailyRequestLimit: number;
  tutorDailyPerUser: number;
};
type Metrics = Record<string, { count: number; average_ms: number | null }>;
type Summary = {
  settings: Settings;
  configured: boolean;
  tutor: Metrics;
  fixed: Metrics;
  submissionsPerReply: number | null;
  tutorQueued: number;
  tutorActive: number;
  fixedQueued: number;
  fixedActive: number;
};

export function TutorVoxMonitoring({
  requestJson,
}: {
  requestJson: (path: string, init?: RequestInit) => Promise<unknown>;
}) {
  const [data, setData] = useState<Summary>();
  const [settings, setSettings] = useState<Settings>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const request = async (action?: "save" | "cancel") => {
    setBusy(true);
    setMessage("");
    try {
      const response = (await requestJson(
        "/api/tutor-voice-admin",
        action && {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, settings }),
        },
      )) as Summary;
      setData(response);
      setSettings(response.settings);
      if (action)
        setMessage(action === "save" ? "Settings saved." : "Pending Tutor jobs cancelled.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Tutor voice monitoring unavailable.");
    } finally {
      setBusy(false);
    }
  };

  const count = (metrics: Metrics, kind: string) => metrics[kind]?.count ?? 0;
  const average = (metrics: Metrics, kind: string) => {
    const ms = metrics[kind]?.average_ms;
    return ms == null ? "—" : (ms / 1000).toFixed(1) + " s";
  };
  const percent = (hits: number, successes: number) =>
    hits + successes ? Math.round((100 * hits) / (hits + successes)) + "%" : "—";
  const tutor = data?.tutor ?? {};
  const fixed = data?.fixed ?? {};
  const metrics = data
    ? [
        [
          "Submissions today (Myanmar)",
          count(tutor, "submission") + count(fixed, "vox_cloud_attempt"),
        ],
        ["Tutor submissions", count(tutor, "submission")],
        ["Submissions per generated reply", data.submissionsPerReply ?? "—"],
        ["Fixed lesson submissions", count(fixed, "vox_cloud_attempt")],
        [
          "Successes · Tutor / fixed",
          count(tutor, "success") + " / " + count(fixed, "vox_cloud_ready"),
        ],
        [
          "Failures · Tutor / fixed",
          count(tutor, "failure") + " / " + count(fixed, "vox_cloud_failed"),
        ],
        [
          "Retries · Tutor / fixed",
          count(tutor, "retry") + " / " + count(fixed, "vox_cloud_retry"),
        ],
        ["Tutor cache hits", count(tutor, "cache_hit")],
        ["Fixed lesson cache hits", count(fixed, "vox_cloud_cache_hit")],
        ["Tutor cache hit rate", percent(count(tutor, "cache_hit"), count(tutor, "success"))],
        [
          "Fixed lesson cache hit rate",
          percent(count(fixed, "vox_cloud_cache_hit"), count(fixed, "vox_cloud_ready")),
        ],
        [
          "Average generation · Tutor / fixed",
          average(tutor, "success") + " / " + average(fixed, "vox_cloud_render_ms"),
        ],
        ["Average time to first playback", average(tutor, "first_play")],
        ["Average time to final chunk ready", average(tutor, "response_ready")],
        [
          "Playback interruptions",
          count(tutor, "interruption") + " · " + average(tutor, "interruption") + " average",
        ],
        ["Provider rate limits", count(tutor, "rate_limit") + count(fixed, "vox_cloud_rate_limit")],
        ["Provider busy responses", count(tutor, "backend_busy") + count(fixed, "vox_cloud_busy")],
        ["Active · Tutor / fixed", data.tutorActive + " / " + data.fixedActive],
        ["Queued · Tutor / fixed", data.tutorQueued + " / " + data.fixedQueued],
      ]
    : [];

  return (
    <details
      className="w-full border-t pt-3"
      onToggle={(event) => {
        if (event.currentTarget.open && !data && !busy) void request();
      }}
    >
      <summary className="cursor-pointer font-medium">Tutor voice usage and queue</summary>
      <div className="mt-3 grid gap-3">
        {metrics.length > 0 && (
          <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {metrics.map(([label, value]) => (
              <div key={label} className="rounded-md border px-3 py-2">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="font-medium">{value}</dd>
              </div>
            ))}
          </dl>
        )}
        {settings && (
          <fieldset disabled={busy} className="grid gap-2">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={settings.tutorEnabled}
                disabled={!data?.configured}
                onChange={(e) => setSettings({ ...settings, tutorEnabled: e.target.checked })}
              />
              Enable Tutor VoxCPM2
            </label>
            {!data?.configured && (
              <p className="text-sm text-muted-foreground">
                Set the server signing key to enable Tutor voice.
              </p>
            )}
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={settings.unlimitedTesting}
                onChange={(e) => setSettings({ ...settings, unlimitedTesting: e.target.checked })}
              />
              Unlimited testing for Tutor and fixed lessons
            </label>
            <div className="flex flex-wrap gap-3">
              <label className="grid gap-1">
                Daily project limit
                <input
                  type="number"
                  min={1}
                  max={10000}
                  className="w-28 rounded-md border bg-background p-1"
                  value={settings.dailyRequestLimit || ""}
                  disabled={settings.unlimitedTesting}
                  onChange={(e) =>
                    setSettings({ ...settings, dailyRequestLimit: e.target.valueAsNumber })
                  }
                />
              </label>
              <label className="grid gap-1">
                Daily Tutor limit per student
                <input
                  type="number"
                  min={1}
                  max={1000}
                  className="w-28 rounded-md border bg-background p-1"
                  value={settings.tutorDailyPerUser || ""}
                  disabled={settings.unlimitedTesting}
                  onChange={(e) =>
                    setSettings({ ...settings, tutorDailyPerUser: e.target.valueAsNumber })
                  }
                />
              </label>
            </div>
            <p className="text-sm text-muted-foreground">
              Hugging Face receives spoken text and the configured reference voice. Enable student
              voice after reviewing provider terms and your privacy requirements.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => void request("save")}>
                Save Tutor settings
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={!data?.tutorQueued}
                onClick={() => {
                  if (window.confirm("Cancel all pending Tutor voice jobs?"))
                    void request("cancel");
                }}
              >
                Cancel pending Tutor jobs
              </Button>
            </div>
          </fieldset>
        )}
        <Button
          className="w-fit"
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => void request()}
        >
          {busy ? "Loading…" : "Refresh usage"}
        </Button>
        {message && <p role="status">{message}</p>}
      </div>
    </details>
  );
}
