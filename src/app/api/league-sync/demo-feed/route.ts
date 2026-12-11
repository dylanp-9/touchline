import { NextResponse } from "next/server";
import { SAMPLE_ICAL_TEXT } from "@/lib/league-sync";

/**
 * Local/test feed endpoint simulating a live Powerleague (Spawtz) HTML division page
 * and a live RFC-5545 iCal (.ics) fixture calendar subscription feed for end-to-end testing.
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const type = searchParams.get("type") ?? "html";

  if (type === "ical") {
    return new NextResponse(SAMPLE_ICAL_TEXT, {
      status: 200,
      headers: { "Content-Type": "text/calendar; charset=utf-8" },
    });
  }

  const spawtzHtml = `<!DOCTYPE html>
<html>
  <body>
    <h2>Spawtz Division 1 Standings</h2>
    <table class="standings">
      <tr><th>Pos</th><th>Team</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GF</th><th>GA</th><th>GD</th><th>Pts</th><th>Form</th></tr>
      <tr><td>1</td><td>Oakwood Rovers First</td><td>9</td><td>7</td><td>1</td><td>1</td><td>28</td><td>9</td><td>+19</td><td>22</td><td>WWWDW</td></tr>
      <tr><td>2</td><td>Crown &amp; Anchor FC</td><td>9</td><td>6</td><td>1</td><td>2</td><td>22</td><td>13</td><td>+9</td><td>19</td><td>WWWWL</td></tr>
      <tr><td>3</td><td>Red Lion Athletic</td><td>9</td><td>5</td><td>2</td><td>2</td><td>19</td><td>13</td><td>+6</td><td>17</td><td>LWDWW</td></tr>
      <tr><td>4</td><td>Parkside United</td><td>9</td><td>4</td><td>2</td><td>3</td><td>17</td><td>16</td><td>+1</td><td>14</td><td>LDWLW</td></tr>
    </table>
    <h2>Recent Division Results</h2>
    <table class="results">
      <tr><td>13/12/2026</td><td>Oakwood Rovers First</td><td>4 - 0</td><td>Parkside United</td></tr>
      <tr><td>13/12/2026</td><td>Crown &amp; Anchor FC</td><td>3 - 1</td><td>Red Lion Athletic</td></tr>
    </table>
  </body>
</html>`;

  return new NextResponse(spawtzHtml, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}
