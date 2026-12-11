# Family Calendar Maker

A website version of the Excel "Automatically Changing Calendar". People make an account, enter birthdays and
anniversaries once, and every year the calendar fills itself in: ages count up ("Grandma's 77th Birthday"),
holidays land on the right dates, and each month can have its own theme. Calendars print or save as PDF,
one month per landscape page.

## What it does

| In the spreadsheet | On the website |
|---|---|
| Inputs tab: Year Started / Name / Event, 3 per day | Events tab: unlimited events per day, search, edit, delete |
| Number column + "st/nd/rd/th" | Same rules: blank year → no number; started this year → no number |
| Leave Year Started blank to hide the age | Same, plus a "hide the number" tick box that keeps the year |
| Mother's Day etc. typed as fixed dates | 28 built-in holidays calculated for every year (Easter, Thanksgiving…) |
| Pictures pasted at the top of each sheet | 53 illustrated themes (4–5 made for each month + 5 for any month) |
| Notes box | Notes box per month, saved per year |
| Change Calendar Year cell | ‹ year › buttons; everything updates |
| Week start Sunday/Monday | Same |
| — | Accounts, several calendars per account, duplicate a calendar |
| — | Import the original .xlsx, import/export CSV |
| — | Paper size: US Letter, US Legal, A4 |

**Weddings:** choose **Wedding** from the Event drop-down, plus the wedding year. That year it prints as
"Sam and Jamie's Wedding"; every year after, it automatically becomes "1st Anniversary", "2nd Anniversary" and
so on. It doesn't appear in years before the wedding. Weddings in an imported spreadsheet work the same way.

**In loving memory:** ticking this on an event puts a small golden halo before the name, on screen, in print
and in PDFs. The age keeps counting unless "Don't show the number" is ticked too.

Feb 29 events show on Feb 28 in non-leap years. A one-time event (e.g. a reunion) can be limited to a single year.

## On phones and tablets

The site works on phones and can be pinned like an app: in Safari tap **Share → Add to Home Screen**
(on Android, Chrome offers **Install app**). It then opens full-screen from its own icon. Calendars are
still printed most easily from a computer.

## Run it on your computer

Needs [Node.js](https://nodejs.org) 20 or newer.

```bash
npm install
npm start            # then open http://localhost:3000
npm test             # runs the automated tests
```

Without Turso settings, data is kept in a local test file, `data/calendar.db`.

## Put it online (free to start)

The site runs on **Render** (free web service) and keeps its data in **Turso** (free database).
Render's free computers wipe their own disk on every restart, which is why the data lives in Turso.

1. **Turso:** create a database (pick a US East / Ohio-area location). From its page, copy the
   **Database URL** (starts with `libsql://`) and create an **auth token**.
2. **GitHub:** create a repository and upload this folder's contents (not `node_modules` or `data`).
3. **Render:** New → Web Service → connect the GitHub repository.
   - Runtime **Node**, Build command `npm install`, Start command `npm start`, Instance type **Free**
   - Region: the one closest to your Turso database (e.g. Ohio)
   - Environment variables: `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `NODE_ENV=production`,
     and `PUBLIC_URL` = the address Render gives you (add it after the first deploy, then redeploy)
   - Health check path: `/api/health`
4. Open the address Render shows (e.g. `https://family-calendar.onrender.com`).

Free-plan notes: the site sleeps after 15 minutes without visitors and takes about a minute to wake.
Render's $7/month plan removes that. Turso's free plan is far more than family calendars need.

**Email ("Forgot password"):** Render's free plan blocks normal (SMTP) email, so the site sends through
**Brevo's** web API (free, 300 emails a day). In Brevo, verify a sender email address and create an API key,
then set `BREVO_API_KEY`, `MAIL_FROM_EMAIL` (the verified sender) and optionally `MAIL_FROM_NAME` on Render.
Without them, reset links are only written to the server log.

**Other settings:** `CONTACT_EMAIL` is shown on the Privacy Policy page. `OWNER_EMAIL` gives that account an
**Owner** page with sign-up totals (numbers only, nobody's details).

**Keep it awake:** Turso's free plan may archive a database after 10 days without use. A free daily visit to
`/api/health` (for example from cron-job.org) keeps both the site and the database active.

**Backups:** Turso keeps recent restore points; you can also download events from each calendar
as a CSV (Settings tab).

## How it's built

- `server.js`: Express web server, security headers, CSRF check
- `src/db.js`: database connection (Turso online, a local file for testing) and table layout
- `src/auth.js`: sign up / log in / password reset; bcrypt passwords; session cookie (httpOnly, SameSite)
- `src/calendars.js`: the calendar API; every query is limited to the logged-in user
- `src/import.js`: reads the original workbook's Inputs tab and CSV files
- `public/`: the website (plain HTML/CSS/JavaScript, no build step)
  - `js/lib/calendar-core.js`: the spreadsheet's logic: ages, ordinals, month grid, holiday dates
  - `js/lib/themes.js`: theme list (colours, fonts, art, layout per month)
  - `js/lib/icons.js`: original SVG illustrations used by the themes
  - `js/lib/render.js`: builds a printable month page
  - `css/calendar.css`: page layout in real inches, plus print rules
  - `fonts/`: bundled fonts (SIL Open Font License), so printing doesn't depend on Google Fonts
- `public/js/pdf.js` + `public/vendor/`: the **Download PDF** button. It makes the PDF in the browser
  (each month is drawn on a canvas by `public/js/lib/canvas-page.js`, then put into a PDF with jsPDF,
  MIT licensed, copied in with `npm run vendor`), which works on phones where the
  print window may not open.
- `test/`: automated tests (logic, import of a sample workbook with made-up names, API and privacy checks).
  `TEST_DB_URL=libsql://… TURSO_AUTH_TOKEN=… npm test` runs them against a Turso database; use a separate, empty test database, never the live one.

### Adding a theme
Add an entry to `TEMPLATES` in `public/js/lib/themes.js`: pick the months it suits, a title font, a layout
(`flank`, `scatter`, `garland`, `border`, `plain`), up to three icon names from `icons.js`, art colours
and page colours. New drawings go in `ICONS` in `icons.js` (100×100 SVG).

### Changing holidays
Edit `HOLIDAYS` in `public/js/lib/calendar-core.js`. Set `def: true` to have one switched on for new calendars.
