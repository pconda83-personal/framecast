// When people's reports hide a video, in one place for the counter (worker.mjs) and the owner's tool (scripts/counter.js).

export const REPORTS_TO_HIDE = 3; // different networks, on one day

// Per video: how many reports, and the most networks that reported it on one day. Networks can be told apart only within a
// day (limits.mjs), so reports from different days are never added up: they could all be one person.
export const REPORT_COUNTS = `SELECT key, SUM(reports) AS reports, MAX(networks) AS networks FROM
  (SELECT key, COUNT(*) AS reports, COUNT(DISTINCT network) AS networks FROM reports GROUP BY key, day) GROUP BY key`;
