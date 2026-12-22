/**
 * Speaking requests for techmaharaj.in
 *
 * Setup (once), as a standalone Apps Script project (script.google.com > New project):
 * 1. Check the account in the top-right corner of the Apps Script editor. Requests are emailed to
 *    that account, confirmations are sent from it, and the Sheet must be in its Drive.
 * 2. Replace everything in Code.gs with this file and save.
 * 3. Project Settings (gear icon) > Script properties > add two properties:
 *      SHEET_ID      = the long ID in your Sheet's URL: docs.google.com/spreadsheets/d/<SHEET_ID>/edit
 *      REQUEST_TOKEN = the same random value you put in the Cloudflare Worker as REQUEST_TOKEN
 * 4. Run the function `setup` once from the editor and accept the permissions it asks for
 *    (Sheets and sending email as you). It adds a "Requests" tab with a header row.
 * 5. Deploy > New deployment > type Web app. Execute as: Me. Who has access: Anyone.
 *    Copy the web app URL (ends in /exec) into the Cloudflare Worker as the secret REQUEST_WEBHOOK.
 *
 * After editing this file later: Deploy > Manage deployments > edit > Version: New version,
 * so the same URL keeps working.
 */

var FIELDS = [
  ['name', 'Name'], ['email', 'Email'], ['org', 'Event or company'], ['website', 'Event website'],
  ['kind', 'Looking for'], ['topic', 'Topic'], ['dates', 'Date(s)'], ['format', 'In person or virtual'],
  ['audience', 'Audience'], ['budget', 'Travel and honorarium'], ['message', 'Anything else'],
];
var SHEET = 'Requests';

function setup() {
  sheet_();
}

function doPost(e) {
  try {
    var d = JSON.parse(e.postData.contents);
    var token = PropertiesService.getScriptProperties().getProperty('REQUEST_TOKEN');
    if (!token || d.token !== token) return json_({ ok: false, error: 'forbidden' });

    // At most 3 requests per email address per hour, so the confirmation email can't be used to spam someone.
    var cache = CacheService.getScriptCache();
    var key = 'n:' + String(d.email).toLowerCase();
    var n = Number(cache.get(key) || 0);
    if (n >= 3) return json_({ ok: false, error: 'rate limited' });
    cache.put(key, String(n + 1), 3600);

    var row = [new Date()];
    FIELDS.forEach(function (f) { row.push(str_(d[f[0]])); });
    row.push(str_(d.ip), str_(d.userAgent));
    sheet_().appendRow(row);

    var owner = Session.getEffectiveUser().getEmail();
    notifyOwner_(owner, d);
    confirmRequester_(owner, d);
    return json_({ ok: true });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: String(err) });
  }
}

function sheet_() {
  var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  var ss = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Set the SHEET_ID script property to your Sheet\'s ID');
  var sh = ss.getSheetByName(SHEET) || ss.insertSheet(SHEET);
  if (sh.getLastRow() === 0) {
    var head = ['Received'];
    FIELDS.forEach(function (f) { head.push(f[1]); });
    head.push('IP', 'Browser');
    sh.appendRow(head);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, head.length).setFontWeight('bold');
  }
  return sh;
}

function notifyOwner_(owner, d) {
  var rows = FIELDS.map(function (f) {
    var v = esc_(str_(d[f[0]])).replace(/\n/g, '<br>');
    if (f[0] === 'website' && v) v = '<a href="' + v + '">' + v + '</a>';
    return '<tr><td style="padding:6px 14px 6px 0;color:#6c6458;vertical-align:top;white-space:nowrap">' + f[1] +
      '</td><td style="padding:6px 0">' + (v || '<span style="color:#aaa">(not given)</span>') + '</td></tr>';
  }).join('');
  MailApp.sendEmail({
    to: owner,
    replyTo: str_(d.email),
    subject: 'Speaking request: ' + str_(d.kind || 'request') + ', ' + str_(d.org),
    htmlBody: '<div style="font:15px/1.5 Arial,sans-serif;color:#18150f">' +
      '<p>New request from techmaharaj.in. Reply to this email to answer ' + esc_(str_(d.name)) + ' directly.</p>' +
      '<table style="border-collapse:collapse">' + rows + '</table></div>',
  });
}

function confirmRequester_(owner, d) {
  var first = str_(d.name).split(/\s+/)[0] || 'there';
  MailApp.sendEmail({
    to: str_(d.email),
    replyTo: owner,
    name: 'Atulpriya Sharma',
    subject: 'Got your request, ' + first,
    body:
      'Hi ' + first + ',\n\n' +
      'Thanks for reaching out about ' + (str_(d.org) || 'your event') + '. Your request reached me, ' +
      'and I\'ll reply within a week.\n\n' +
      'If anything changes before then, just reply to this email.\n\n' +
      'Atul\n' +
      'techmaharaj.in\n',
  });
}

function str_(v) { return v == null ? '' : String(v).slice(0, 4000); }
function esc_(s) { return s.replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
