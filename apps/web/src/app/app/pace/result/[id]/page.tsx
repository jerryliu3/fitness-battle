import Link from "next/link";
import { AppHeading } from "@/ui/section";
import { SplitReport } from "../../split-report";
import { SaveRaceResult } from "../../favorites";
import { notFound } from "next/navigation";
import { loadRaceReport } from "@/lib/race-results";
import { raceClock, raceSourceUrl, raceFasterThan, racePercentLabel, RACE_DISTANCES, RACE_CATEGORIES } from "@fitness-battle/shared";
export const revalidate = 86400;
export function generateStaticParams() {
  return [];
}
export default async function ResultPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const numericId = Number(id);
  if (!Number.isSafeInteger(numericId) || numericId < 1) notFound();
  let report;
  try { report = await loadRaceReport(numericId); }
  catch { return <main className="rankings-wrap"><AppHeading level={1} role="display">Result unavailable</AppHeading><p>Please try again in a moment.</p><Link href={`/pace/result/${id}`}>Retry</Link></main>; }
  if (!report?.result) notFound();
  const r = report.result;
  const fasterThan = raceFasterThan(report);
  const distance = RACE_DISTANCES.find(d => d.stored === r.distance_slug);
  const source = raceSourceUrl(r.source_url);
  const highest = Math.max(...report.bins.map(b => b.count), 1);
  const selectedBin = Math.floor((r.rank_time_ms - report.minimumMs) / report.binWidthMs);
  return <main className="rankings-wrap">
    <header className="rankings-top"><Link href={`/pace?distance=${distance?.slug ?? "marathon"}&edition=${r.event_edition_id}&sex=${r.sex}`}>← {distance?.label} results</Link><span className="rankings-kicker">Race report</span></header>
    <p className="rankings-kicker">{r.event_name} · {r.edition_year}</p><AppHeading level={1} role="display" className="race-athlete-name">{r.athlete_name}</AppHeading>
    <div className="race-report-hero"><strong>{raceClock(r.rank_time_ms)}</strong><span>{r.rank_clock === "chip" ? "Chip time" : "Official time"} · {RACE_CATEGORIES.find(c => c.value === r.sex)?.label}{r.bib ? ` · #${r.bib}` : ""}</span></div>
    {report.athleteId ? <p><Link href={`/pace/athlete/${report.athleteId}`}>View athlete history →</Link></p> : <p><Link href={`/app/pace/search?${new URLSearchParams({q:r.athlete_name})}`}>Find finishes with this name →</Link></p>}
    {report.splits && <div className="pace-result-feature"><div><span className="rankings-kicker">REWATCH THE RACE</span><strong>Go beyond the finish time.</strong><p>Follow {r.athlete_name} on the course, jump between estimated overtakes, and relive their split-by-split progress.</p></div><Link href={`/pace/replay?edition=${r.event_edition_id}&distance=${distance?.slug}&sex=all&clock=${report.splits.clock}&ids=${r.id}`}>Replay this athlete →</Link></div>}
    <SaveRaceResult id={r.id} />
    <p><Link href="/pace/saved">Saved results →</Link></p>
    <section className="race-report-metrics" aria-label="Result context">
      <div><span>Recorded field rank</span><strong>{report.place.toLocaleString()} <small>/ {report.total.toLocaleString()}</small></strong></div>
      <div><span>Field median</span><strong>{raceClock(report.medianMs)}</strong></div>
      {fasterThan !== null && <div><span>Field percentile</span><strong>{racePercentLabel(fasterThan)} <small>(Top {racePercentLabel(100 - fasterThan)})</small></strong></div>}
    </section>
    {fasterThan !== null && <p className="race-percentile"><strong>{racePercentLabel(fasterThan)}</strong> of this published field finished slower · {report.total.toLocaleString()} eligible finishes</p>}
    {report.benchmarks && <div className="race-benchmarks-panel">
      <span className="race-benchmarks-title">Field benchmark cutoffs</span>
      <div className="race-benchmarks-grid">
        <div><span>Top 1%</span><strong>{report.benchmarks.top1Ms != null ? raceClock(report.benchmarks.top1Ms) : "—"}</strong></div>
        <div><span>Top 5%</span><strong>{report.benchmarks.top5Ms != null ? raceClock(report.benchmarks.top5Ms) : "—"}</strong></div>
        <div><span>Top 10%</span><strong>{report.benchmarks.top10Ms != null ? raceClock(report.benchmarks.top10Ms) : "—"}</strong></div>
        <div><span>Top 25%</span><strong>{report.benchmarks.top25Ms != null ? raceClock(report.benchmarks.top25Ms) : "—"}</strong></div>
        <div><span>Median 50%</span><strong>{raceClock(report.medianMs)}</strong></div>
      </div>
    </div>}
    <section className="race-distribution"><AppHeading level={2} role="heading">Your place in the field</AppHeading><p className="rankings-note">Published results from this edition and category. {report.coverage?.complete ? "Coverage reviewed; placements are calculated from recorded times." : "Completeness has not been verified; placements describe stored results."} <Link href="/pace/coverage">View coverage</Link></p>
      <div className="race-histogram" role="img" aria-label={`Finish-time distribution. Selected time ${raceClock(r.rank_time_ms)}; median ${raceClock(report.medianMs)}.`}>
        {Array.from({length: Math.max(...report.bins.map(b => b.bucket), 0) + 1}, (_, bucket) => {
          const count = report.bins.find(b => b.bucket === bucket)?.count ?? 0;
          return <div key={bucket} className={bucket === selectedBin ? "selected" : ""} style={{height:`${Math.max(count ? 2 : 0, count / highest * 100)}%`}} title={`${raceClock(report.minimumMs + bucket * report.binWidthMs)} · ${count} results`} />;
        })}
      </div><div className="race-chart-axis"><span>{raceClock(report.minimumMs)}</span><span>{raceClock(report.minimumMs + (Math.max(...report.bins.map(b => b.bucket), 0) + 1) * report.binWidthMs)}</span></div>
      <details><summary>Distribution values</summary><ul>{report.bins.map(b => <li key={b.bucket}>{raceClock(report.minimumMs+b.bucket*report.binWidthMs)}–{raceClock(report.minimumMs+(b.bucket+1)*report.binWidthMs)}: {b.count.toLocaleString()} results</li>)}</ul></details>
    </section>
    {r.rank_time_ms > 0 && <p><Link href={`/pace/replay?edition=${r.event_edition_id}&distance=${distance?.slug}&sex=all&clock=${report.splits?.clock ?? (r.rank_clock === "chip" ? "chip" : "gun")}&ids=${r.id}`}>Replay this performance →</Link></p>}
    <SplitReport splits={report.splits} distance={r.distance_slug} />
    <section className="race-neighbors"><AppHeading level={2} role="heading">Nearby finishers</AppHeading>{report.neighbors.map(n => <Link key={n.id} href={`/pace/result/${n.id}`}><span>{n.athlete_name}</span><strong>{raceClock(n.rank_time_ms)}</strong></Link>)}{!report.neighbors.length && <p>No other results in this field.</p>}</section>
    <footer className="rankings-source">{r.attribution}{source && <> · <a href={source} target="_blank" rel="noreferrer">View source ↗</a></>}</footer>
  </main>;
}
