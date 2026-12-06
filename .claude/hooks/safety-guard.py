#!/usr/bin/env python3
"""Basic guard for obvious destructive or production-changing shell commands."""
import json
import re
import sys

try:
    payload = json.load(sys.stdin)
    command = (payload.get("tool_input") or {}).get("command", "")
except Exception:
    sys.exit(0)

patterns = [
    (r"\brm\s+-rf\b", "Recursive forced deletion is blocked by the project safety hook."),
    (r"\bgit\s+reset\s+--hard\b", "Hard git reset is blocked; preserve user changes."),
    (r"\bgit\s+clean\s+-[a-zA-Z]*f", "git clean force deletion is blocked."),
    (r"\bnpm\s+publish\b|\bpnpm\s+publish\b|\byarn\s+publish\b", "Package publishing requires manual approval."),
    (r"\bvercel\s+--prod\b", "Production deployment requires explicit owner approval."),
    (r"\bnetlify\s+deploy\b.*--prod", "Production deployment requires explicit owner approval."),
    (r"\bdocker\s+system\s+prune\b", "Broad Docker cleanup is blocked."),
]

for pattern, reason in patterns:
    if re.search(pattern, command, flags=re.IGNORECASE):
        print(json.dumps({
            "hookSpecificOutput": {
                "hookEventName": "PreToolUse",
                "permissionDecision": "deny",
                "permissionDecisionReason": reason
            }
        }))
        sys.exit(0)

sys.exit(0)
