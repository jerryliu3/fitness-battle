import { describe, expect, it } from "vitest";
import { MYRACE_LONDON_2026, myRaceResultsUrl, parseMyRaceResultsHtml } from "./myrace";

describe("MyRace HTML parser", () => {
  it("builds paginated results URL", () => {
    expect(myRaceResultsUrl(MYRACE_LONDON_2026, { page: 2, limit: 100 })).toBe(
      "https://myrace.ai/races/london-marathon-mass-2026/results?page=2&limit=100",
    );
  });

  it("parses finisher rows, decodes entities, and skips under-18 divisions", () => {
    const html = `
      <table>
        <tr data-slot="table-row"><th>Place</th></tr>
        <tr data-slot="table-row">
          <td>1</td>
          <td>2129</td>
          <td><span class="athlete-name">O&#39;Connor &amp; Co</span></td>
          <td>GB</td>
          <td>1 / M</td>
          <td>1 / M18-39</td>
          <td>2:12:54</td>
          <td>5:04/mi</td>
        </tr>
        <tr data-slot="table-row">
          <td>2</td>
          <td>9999</td>
          <td><span class="athlete-name">Young Runner</span></td>
          <td>GB</td>
          <td>1 / F</td>
          <td>1 / U18</td>
          <td>2:59:00</td>
          <td>6:50/mi</td>
        </tr>
      </table>
    `;
    const parsed = parseMyRaceResultsHtml(html, {
      config: MYRACE_LONDON_2026,
      pageUrl: "https://myrace.ai/races/london-marathon-mass-2026/results?page=1&limit=100",
      pageSize: 100,
    });
    expect(parsed.inputCount).toBe(2);
    expect(parsed.skippedYouth).toBe(1);
    expect(parsed.skippedUnparsed).toBe(0);
    expect(parsed.results).toHaveLength(1);
    expect(parsed.results[0]).toMatchObject({
      externalResultId: "myrace:london-marathon-mass-2026:1:2129",
      athleteName: "O'Connor & Co",
      sex: "male",
      chipTimeMs: (2 * 3600 + 12 * 60 + 54) * 1000,
    });
  });
});
