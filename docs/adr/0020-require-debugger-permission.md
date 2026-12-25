# 0020 — Declare the debugger permission at installation

Status: Accepted · Date: 2026-12-25 · Partially supersedes:
[0002](0002-extension-stack-and-local-storage.md), [0004](0004-capture-lifecycle.md)

## Context

The manifest listed `debugger` under `optional_permissions`. Chrome does not support
that: its [permissions reference](https://developer.chrome.com/docs/extensions/reference/api/permissions)
names `debugger` among the permissions that cannot be optional, and
`chrome.permissions.request` fails with "Only permissions specified in the manifest may
be requested." Diagnostics could therefore never be turned on.

## Decision

Declare `debugger` as a required permission. The owner chose this on 2026-12-25.
Diagnostics stay off by default and are chosen per recording. The extension attaches
only to the recorded tab, during the setup check and the recording, and detaches
afterwards. The separate "Allow diagnostics" step in Settings is removed.

## Alternatives

- Collect console and network data with a page script: no installation warning, but it
  misses browser messages, and the tested page can notice or alter it.
- Ship without diagnostics: no warning, but reports lose errors and failed requests.

## Consequences

Every user sees Chrome's debugger warnings at installation, including "Read and change
all your data on all websites", also without using diagnostics. Store review may take
longer. Chrome shows a debugging notice while diagnostics record; it reduces the height
of the page. Removing the permission later needs no new consent.
