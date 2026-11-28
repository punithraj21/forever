# Perisclaw-style WhatsApp assistant (own implementation)

Links to your WhatsApp as a **linked device** (Baileys), stores messages locally (SQLite), uses Claude to extract
commitments ("I owe" / "owed to me") once a chat goes quiet, and messages you a morning brief on your own number.

    cd perisclaw && npm i
    export ANTHROPIC_API_KEY=...        # optional: CLAUDE_MODEL, BRIEF_HOUR, QUIET_SECONDS
    npm start                           # scan the QR: WhatsApp > Linked devices

Needs a long-running host (not Cloudflare Workers). Linked-device automation is against WhatsApp's terms; use at your own risk.
Next steps: reply drafts, calendar/email links, a web dashboard, "done"/"drop" commands via self-chat.
