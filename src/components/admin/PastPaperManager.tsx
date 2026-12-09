import { useState } from "react";
import { BookOpen, FileJson, Download, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { parsePastPaperImport, type PastPaperImport } from "@/lib/past-papers/import-schema";

export function PastPaperManager() {
  const [raw, setRaw] = useState("");
  const [paper, setPaper] = useState<PastPaperImport | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState("");
  function change(value: string) { setRaw(value); setPaper(null); setError(""); }
  function validate() {
    setPaper(null); setError("");
    try { setPaper(parsePastPaperImport(raw)); }
    catch (e) { setError(e instanceof Error ? e.message : "Invalid JSON"); }
  }
  async function load(input: File) {
    setBusy(true); setPaper(null); setError(""); setRaw(""); setFile(input.name);
    try {
      if (input.size > 2_000_000) throw new Error("Import exceeds 2 MB");
      change(await input.text());
    } catch (e) { setError(e instanceof Error ? e.message : "Could not read file"); }
    finally { setBusy(false); }
  }
  function download() {
    if (!paper) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(paper, null, 2)], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = "grade12-past-paper-draft.json";
    a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <div className="space-y-5">
    <section className="rounded-2xl border bg-card p-5">
      <div className="flex items-center gap-3"><BookOpen className="size-5 text-primary" /><div><h2 className="font-semibold">Grade 12 English · Past Papers</h2><p className="text-sm text-muted-foreground">2024 onwards · Admin workspace</p></div></div>
      <p className="mt-4 text-sm text-muted-foreground">Frontend preview — drafts stay in this page only. Database saving, source approval and publishing are not connected.</p>
      <div className="mt-4 grid gap-2 sm:grid-cols-3">{["Import & validate", "Review original paper", "Approve & publish"].map((label, i) => <div key={label} className="rounded-xl border p-3 text-sm"><span className="font-semibold">{i+1}. {label}</span><p className="mt-1 text-xs text-muted-foreground">{i===0?"Available locally":i===1?"Manual preview":"Not connected"}</p></div>)}</div>
    </section>
    <section className="rounded-2xl border bg-card p-5 space-y-4">
      <h2 className="flex items-center gap-2 font-semibold"><FileJson className="size-5 text-primary" /> Import JSON draft</h2>
      <label className="block text-sm font-medium">Select JSON file<input type="file" accept=".json,application/json" disabled={busy} className="mt-2 block w-full text-sm" onChange={e=>{const f=e.currentTarget.files?.[0]; if(f) void load(f); e.currentTarget.value="";}} /></label>
      {file && <p className="break-all text-xs text-muted-foreground">{file}</p>}
      <label className="block text-sm font-medium">Or paste / edit JSON<textarea value={raw} disabled={busy} onChange={e=>change(e.target.value)} rows={10} className="mt-2 w-full rounded-xl border bg-background p-3 font-mono text-xs" placeholder="Paste schemaVersion 1 JSON here" /></label>
      <div className="flex flex-wrap gap-2"><Button disabled={busy || !raw.trim()} onClick={validate}>Validate draft</Button><Button variant="outline" disabled={!paper || busy} onClick={download}><Download className="size-4" /> Export validated JSON</Button></div>
      {error && <pre role="alert" className="whitespace-pre-wrap break-words rounded-lg border border-destructive/30 p-3 text-xs text-destructive">{error}</pre>}
    </section>
    {paper && <section className="rounded-2xl border bg-card p-5 space-y-4">
      <h2 className="flex items-center gap-2 font-semibold"><CheckCircle2 className="size-5 text-primary" /> Validated draft — not source verified</h2>
      <p className="text-sm">{paper.year} · {paper.region} · {paper.paperCode} · {paper.paperType}</p>
      <p className="break-words text-xs text-muted-foreground">Source: {paper.sourceReference}</p>
      {paper.sections.map(s=><details key={s.key} className="rounded-xl border p-3"><summary className="cursor-pointer font-medium">{s.key} · {s.questions.length} questions</summary><p className="mt-2 whitespace-pre-wrap text-sm">{s.instructions}</p>{s.passages.map(p=><p key={p.key} className="mt-3 whitespace-pre-wrap rounded-lg bg-muted p-3 text-sm">{p.key}: {p.text}</p>)}{s.questions.map(q=><div key={q.number} className="mt-3 border-t pt-3 text-sm"><p className="whitespace-pre-wrap">{q.number}. {q.text}</p><p className="mt-1 text-xs text-muted-foreground">Marks: {q.marks??"Not recorded"} · {q.topics.join(", ")||"Unclassified"}</p><p className="mt-2 whitespace-pre-wrap">Answers: {q.acceptedAnswers.join("\n")||"Not supplied"}</p>{q.markingCriteria&&<p className="mt-1 whitespace-pre-wrap">{q.markingCriteria}</p>}</div>)}</details>)}
      <Button disabled>Publish to students (not connected)</Button>
    </section>}
  </div>;
}
