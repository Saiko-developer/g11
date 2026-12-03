import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TeacherClipClassroom } from "./TeacherClipClassroom";

vi.mock("@/components/AuthGate", () => ({
  useAuth: () => ({ session: { user: { id: "student" } } }),
}));
vi.mock("@/components/SayaOwlAvatar", () => ({ SayaOwlAvatar: () => null }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("plays saved narration in order and changes to the selected unit section", async () => {
  const create = URL.createObjectURL;
  const revoke = URL.revokeObjectURL;
  URL.createObjectURL = vi.fn(() => "blob:approved");
  URL.revokeObjectURL = vi.fn();
  const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const params = new URL(String(url), "https://test.example").searchParams;
    if (params.has("clip")) return new Response("approved audio");
    if (params.get("skill") === "grammar") return Response.json({ clips: [] });
    return Response.json({
      clips: [
        { id: "clip-one", version: "version-one", text: "First approved script" },
        { id: "clip-two", version: "version-two", text: "Second approved script" },
      ],
    });
  });
  try {
    render(<TeacherClipClassroom unit={12} autoStart />);
    const first = await screen.findByLabelText("Reading teaching clip 1");
    fireEvent.ended(first);
    await screen.findByLabelText("Reading teaching clip 2");
    expect(play).toHaveBeenCalled();
    expect(
      fetcher.mock.calls.map(([url]) => String(url)).filter((url) => url.includes("&clip=")),
    ).toEqual([
      "/api/classroom?mode=teacher-clips&grade=12&unit=12&skill=reading&clip=clip-one&version=version-one",
      "/api/classroom?mode=teacher-clips&grade=12&unit=12&skill=reading&clip=clip-two&version=version-two",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Grammar" }));
    expect(await screen.findByText(/ဆရာ အတည်ပြုထားတဲ့ အသံ မရှိသေးပါ/)).toBeVisible();
  } finally {
    cleanup();
    URL.createObjectURL = create;
    URL.revokeObjectURL = revoke;
  }
});
