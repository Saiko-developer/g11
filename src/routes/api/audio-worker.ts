import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/audio-worker")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (new URL(request.url).searchParams.get("engine") === "voxcpm2") {
          return (await import("@/lib/permanent-audio/local-worker.server")).localWorkerPost(
            request,
          );
        }
        const secret = process.env.AUDIO_MP3_WORKER_SECRET;
        if (!secret || secret.length < 32)
          return Response.json({ error: "Worker is not configured" }, { status: 503 });
        const supplied = request.headers.get("authorization") ?? "";
        const { timingSafeEqual } = await import("node:crypto");
        const left = new TextEncoder().encode(supplied),
          right = new TextEncoder().encode(`Bearer ${secret}`);
        if (left.length !== right.length || !timingSafeEqual(left, right))
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        if (new URL(request.url).searchParams.get("engine") === "voxcpm2_cloud") {
          const { voxCloudEnabled } =
            await import("@/lib/permanent-audio/vox-cloud-profile.server");
          if (!(await voxCloudEnabled()))
            return Response.json({ error: "VoxCPM2 Cloud API is disabled" }, { status: 503 });
          const { voxCloudBackgroundEnabled, workVoxCloudBackgroundBatch } =
            await import("@/lib/permanent-audio/vox-cloud-background.server");
          if (voxCloudBackgroundEnabled())
            return Response.json(await workVoxCloudBackgroundBatch());
          return Response.json(
            await (
              await import("@/lib/permanent-audio/vox-cloud-worker.server")
            ).workOneVoxCloudJob(),
          );
        }
        return Response.json(
          await (await import("@/lib/permanent-audio/worker.server")).workOneAudioJob(),
        );
      },
    },
  },
});
