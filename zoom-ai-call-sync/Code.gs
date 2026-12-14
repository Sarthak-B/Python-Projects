/**
 * Zoom Auto register  ->  August 2026 UTM   (AI Call session tabs)
 *
 * Install this script in the "Zoom Auto register" spreadsheet
 * (Extensions > Apps Script), then run installTrigger() once.
 *
 * Every minute it reads the "10 min session reg" tab. For each row whose
 * Webinar tag looks like  "10 min session 13 dec 7:30 pm"  it makes sure the
 * August 2026 UTM spreadsheet has a tab called
 *     "13 Dec 7:30 PM Flexi Genie 10 Mins Business AI Call"
 * (creating it with Name / Email / Phone headers if it doesn't exist yet) and
 * copies the person's Name, Email and Phone into it.
 *
 * People already in the target tab (same email, or same phone) are skipped,
 * so running it again never makes duplicates.
 */

// ---------- Settings ----------
const SOURCE_SHEET_NAME = '10 min session reg';
const TARGET_SPREADSHEET_ID = '1M-1GJ_W6xyTehUH_o_uikYy49rp-SP_WUsxmBNNR_Wo'; // August 2026 UTM
const TAB_SUFFIX = 'Flexi Genie 10 Mins Business AI Call';
const HEADERS = ['Name', 'Email', 'Phone'];

// Source column positions (0-based): A=Name, B=Email, C=Phone, D=Webinar tag
const COL_NAME = 0, COL_EMAIL = 1, COL_PHONE = 2, COL_TAG = 3;

const MONTHS = {
  jan: 'Jan', feb: 'Feb', mar: 'Mar', apr: 'Apr', may: 'May', jun: 'Jun',
  jul: 'Jul', aug: 'Aug', sep: 'Sept', oct: 'Oct', nov: 'Nov', dec: 'Dec'
};

/**
 * "10 min session 13 dec 7:30 pm"  ->  "13 Dec 7:30 PM Flexi Genie 10 Mins Business AI Call"
 * Returns null if the tag isn't a 10-min session tag.
 */
function tagToTabName(tag) {
  const m = String(tag || '').trim().match(
    /10\s*min\w*\s+session\s+(\d{1,2})\s+([a-z]+)\.?\s*,?\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)/i
  );
  if (!m) return null;
  const month = MONTHS[m[2].slice(0, 3).toLowerCase()];
  if (!month) return null;
  const day = parseInt(m[1], 10);
  const time = parseInt(m[3], 10) + (m[4] ? ':' + m[4] : '') + ' ' + m[5].toUpperCase();
  return day + ' ' + month + ' ' + time + ' ' + TAB_SUFFIX;
}

function normEmail(v) { return String(v || '').trim().toLowerCase(); }
function normPhone(v) {
  const d = String(v || '').replace(/\D/g, '');
  return d.length > 10 ? d.slice(-10) : d; // treat +91XXXXXXXXXX and XXXXXXXXXX as the same
}

/** Main job: run by the 1-minute trigger (you can also run it by hand). */
function syncSessions() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return; // a previous run is still going
  try {
    const src = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SOURCE_SHEET_NAME);
    if (!src) throw new Error('Source tab not found: ' + SOURCE_SHEET_NAME);
    const lastRow = src.getLastRow();
    if (lastRow < 2) return;
    const rows = src.getRange(2, 1, lastRow - 1, Math.max(src.getLastColumn(), 4)).getDisplayValues();

    // Group new rows by target tab name
    const groups = {};
    rows.forEach(function (r) {
      const tab = tagToTabName(r[COL_TAG]);
      if (!tab) return;
      if (!r[COL_EMAIL] && !r[COL_PHONE]) return;
      (groups[tab] = groups[tab] || []).push(r);
    });

    const tabs = Object.keys(groups);
    if (!tabs.length) return;
    const target = SpreadsheetApp.openById(TARGET_SPREADSHEET_ID);

    tabs.forEach(function (tabName) {
      let sh = target.getSheetByName(tabName);
      if (!sh) {
        sh = target.insertSheet(tabName, 0); // put newest session tab first
        sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold');
        sh.setFrozenRows(1);
        sh.getRange('C:C').setNumberFormat('@'); // keep phone numbers as text
        Logger.log('Created tab: ' + tabName);
      }

      // What's already in the tab
      const seenEmail = {}, seenPhone = {};
      const n = sh.getLastRow();
      if (n >= 2) {
        sh.getRange(2, 1, n - 1, 3).getDisplayValues().forEach(function (e) {
          if (e[1]) seenEmail[normEmail(e[1])] = true;
          if (e[2]) seenPhone[normPhone(e[2])] = true;
        });
      }

      const toAdd = [];
      groups[tabName].forEach(function (r) {
        const em = normEmail(r[COL_EMAIL]), ph = normPhone(r[COL_PHONE]);
        if ((em && seenEmail[em]) || (ph && seenPhone[ph])) return;
        if (em) seenEmail[em] = true;
        if (ph) seenPhone[ph] = true;
        toAdd.push([String(r[COL_NAME]).trim(), String(r[COL_EMAIL]).trim(), String(r[COL_PHONE]).trim()]);
      });

      if (toAdd.length) {
        const start = sh.getLastRow() + 1;
        sh.getRange(start, 3, toAdd.length, 1).setNumberFormat('@');
        sh.getRange(start, 1, toAdd.length, 3).setValues(toAdd);
        Logger.log(tabName + ': added ' + toAdd.length);
      }
    });
  } finally {
    lock.releaseLock();
  }
}

/** Run ONCE to start the every-minute automation. */
function installTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'syncSessions') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('syncSessions').timeBased().everyMinutes(1).create();
  syncSessions(); // first sync right away
}

/** Run to stop the automation. */
function removeTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'syncSessions') ScriptApp.deleteTrigger(t);
  });
}
