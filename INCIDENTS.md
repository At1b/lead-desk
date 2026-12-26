# Lead Desk – Incident Report

## Incident 1 - Missing leads in daily summary

### Reported Problem

Leads submitted during late-night hours were missing from
the following morning's summary.

### Investigation

Examined digestWindow() and reproduced the issue by setting
the Node.js process timezone to UTC.

The calculated start timestamp differed from the expected
timestamp by 5 hours and 30 minutes.

### Root Cause

The starting boundary relied on the server's local timezone,
while the ending boundary explicitly specified IST.

On a UTC-configured server, leads submitted between
00:00 IST and 05:29:59.999 IST were excluded.

### Fix

Explicitly specified the +05:30 timezone offset for the
starting boundary, making both boundaries independent
of the server's timezone.

### Regression Testing

Added a regression test in test/digest.test.js using a
controlled date and simulated UTC environment.

Before the fix: 9 passed, 1 failed.
After the fix: 10 passed, 0 failed.


## Incident 2 - Inconsistent Leads Today counter

### Reported Problem

The dashboard counter occasionally displayed zero or an
incorrect number of leads in production.

### Investigation

The application maintained the daily lead count using an
in-memory variable.

Multiple API instances shared the same database but maintained
independent counters. A fresh instance initialized its counter
to zero despite existing leads in the database.

Additionally, the counter reset logic executed only when a
new lead was submitted.

### Root Cause

The application depended on instance-local mutable state
for a value that needed to remain consistent across instances.

### Fix

Removed the in-memory counter and its reset logic.

Updated the stats endpoint to calculate the count directly
from SQLite using COUNT(*) and explicit IST day boundaries
converted to UTC.

Used an inclusive starting boundary and an exclusive ending
boundary.

### Regression Testing

Added test/stats.test.js with five records covering the
previous, current and following IST days.

The endpoint previously returned zero instead of three.

Before the fix: 10 passed, 1 failed.
After the fix: 11 passed, 0 failed.


## Incident 3 - Slow lead listing

### Reported Problem

The leads list took several seconds to load when the
application contained a few hundred leads.

### Investigation

The listing endpoint fetched all visible leads and then
executed additional database queries inside a map()
callback to retrieve owner names and note counts.

A regression test using 500 leads, including 300 assigned
leads, recorded 802 database reads including authentication.

### Root Cause

The endpoint exhibited an N+1 query pattern.

The number of database queries increased with the number
of leads. Each additional query introduced network overhead
in the hosted production database.

### Fix

Replaced the per-lead database queries with a single SQL
query using LEFT JOIN, COUNT(notes.id) and GROUP BY.

LEFT JOIN preserves unassigned leads and leads without
notes. Existing authorization rules and the API response
structure were preserved.

### Regression Testing

Added test/list.test.js to measure database reads and
verify owner names, note counts and unassigned leads.

Database reads before fix: 802
Database reads after fix: 2

Before the fix: 11 passed, 1 failed.
After the fix: 12 passed, 0 failed.


## Incident 4 – Unauthorized access to other teams' leads

### Reported Problem

A Sales manager could view leads belonging to the Accounts team.

### Investigation

The lead listing endpoint used the leadScope() function to
determine which records a user could access.

Reviewing this function revealed that administrators and
managers received identical access permissions.

Further investigation showed that individual lead retrieval
and note creation endpoints checked only whether the lead
existed, without checking the user's permission to access it.

### Root Cause

- Administrators and managers shared the unrestricted SQL
  condition WHERE 1 = 1.
- Individual lead retrieval bypassed the authorization scope.
- Note creation bypassed the authorization scope.

### Fix

Separated administrator and manager authorization rules.

- Administrators retain access to all leads.
- Managers can access all leads belonging to their team.
- Members retain access to their assigned leads and
  unassigned leads within their team.

Reused leadScope() across the listing, individual lead
retrieval and note creation endpoints.

Inaccessible leads return HTTP 404 to avoid disclosing
their existence.

### Regression Testing

Added five tests in test/access.test.js covering manager
visibility, individual lead access, unauthorized note
creation, administrator access and member restrictions.

Before the fix: 5 passed, 4 failed.
After the fix: 9 passed, 0 failed.


## Incident 5 - Missing notes after database migration

### Reported Problem

Existing lead notes appeared empty after the latest
database migration.

### Investigation

Migration 003 introduced a new content column and attempted
to populate it using the existing body column.

The UPDATE statement used an incorrect WHERE condition,
which excluded records requiring migration.

The seed script also inserted notes into the body column
without populating content.

### Root Cause

The migration used IS NOT NULL instead of IS NULL.
The API subsequently retrieved note text from the
unpopulated content column.

### Fix

Created migration 004 to populate missing content from
the original body column while preserving existing content.

Previously applied migrations were left unchanged.

Updated the seed script to populate both body and content
for newly generated notes.

### Regression Testing

Added tests covering database upgrades, preservation of
edited content, migration tracking and fresh database seeding.

Before the fix: 12 passed, 2 failed.
After the fix: 14 passed, 0 failed.


## Incident 6 - Duplicate submissions and thank-you emails

### Reported Problem

Some customers received multiple thank-you emails and
appeared multiple times in the leads list.

### Investigation

The frontend generated a unique submission ID but allowed
repeated submissions while a request was processing.

The backend stored submission IDs without enforcing
uniqueness. It also sent the thank-you email before
inserting the lead into the database.

Concurrent requests with identical submission IDs
reproduced the issue.

### Root Cause

The application lacked database-enforced idempotency.
Multiple requests could independently create leads and
trigger email delivery.

### Fix

Added migration 005 to enforce uniqueness on submission_id.

Existing duplicate submission IDs were cleared from later
records while preserving the original lead records and
their associated notes.

Updated the backend to use INSERT ON CONFLICT DO NOTHING.

New submissions create a lead, send a thank-you email and
return HTTP 201.

Duplicate submissions return HTTP 200 with the original
lead ID without sending another email.

Added frontend submission state to disable the Send button
while processing a request. Failed requests retain their
submission ID for retries.

### Regression Testing

Added four tests covering concurrent submissions,
sequential retries, different submission IDs from the
same customer and requests without submission IDs.

Before the fix: 16 passed, 2 failed.
After the fix: 18 passed, 0 failed.

### Production Considerations

A failure between database insertion and email delivery
could leave a lead without a confirmation email.

A transactional outbox with retry handling and delivery
deduplication would improve reliability in production.