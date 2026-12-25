# Lead Desk – Incident Report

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