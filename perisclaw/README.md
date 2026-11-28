# Perisclaw-style WhatsApp assistant (own implementation)

Links to your WhatsApp as a **linked device** (Baileys), stores messages locally (SQLite), uses an LLM via OpenRouter to extract
commitments ("I owe" / "owed to me") once a chat goes quiet, and messages you a morning brief on your own number.

    cd perisclaw && npm i
    export OPENROUTER_API_KEY=... PHONE_NUMBER=919XXXXXXXXX   # optional: PAIRING_CODE (8 chars): OPENROUTER_MODELS (free by default), BRIEF_HOUR, QUIET_SECONDS
    npm start                           # prints a pairing code: WhatsApp > Linked devices > Link with phone number instead

Needs a long-running host (not Cloudflare Workers). Linked-device automation is against WhatsApp's terms; use at your own risk.
Next steps: reply drafts, calendar/email links, a web dashboard, "done"/"drop" commands via self-chat.
