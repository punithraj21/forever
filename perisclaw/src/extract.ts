// Free models (":free"), tried in order via OpenRouter's native fallback. The free list changes -
// see https://openrouter.ai/models?q=free and override with OPENROUTER_MODELS (comma-separated).
const MODELS = (process.env.OPENROUTER_MODELS ??
  "google/gemma-4-31b-it:free,google/gemma-4-26b-a4b-it:free,baidu/ernie-5.5-flash-preview:free")
  .split(",").map((m) => m.trim()).filter(Boolean);

/** One OpenRouter chat-completions call (OpenAI-compatible). */
async function chat(prompt: string, json = false): Promise<string> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error("Set OPENROUTER_API_KEY");
  const body = JSON.stringify({
    models: MODELS,
    max_tokens: 4000,
    messages: [{ role: "user", content: prompt }],
    ...(json && { response_format: { type: "json_object" } }), // ignored by models that lack it; we also parse defensively
  });
  let res!: Response;
  for (let attempt = 0; attempt < 4; attempt++) { // free tiers are rate limited: back off on 429
    res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body,
    });
    if (res.status !== 429) break;
    await new Promise((r) => setTimeout(r, 5000 * 2 ** attempt));
  }
  if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${await res.text()}`);
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  return data.choices?.[0]?.message?.content ?? "";
}

/** Models may wrap JSON in prose or code fences; take the outermost object. */
const parseJson = (t: string) => JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));

export type Extracted = {
  direction: "i_owe" | "owed_to_me";
  who: string;
  what: string;
  due: string | null;
  source_index: number;
};

const schema = {
  type: "object",
  properties: {
    commitments: {
      type: "array",
      items: {
        type: "object",
        properties: {
          direction: { type: "string", enum: ["i_owe", "owed_to_me"] },
          who: { type: "string" },
          what: { type: "string" },
          due: { type: ["string", "null"] },
          source_index: { type: "integer" },
        },
        required: ["direction", "who", "what", "due", "source_index"],
        additionalProperties: false,
      },
    },
    completed_ids: { type: "array", items: { type: "integer" } },
  },
  required: ["commitments", "completed_ids"],
  additionalProperties: false,
} as const;

type Line = { from_me: number; sender: string | null; body: string; ts: number };
const fmt = (l: Line, i: number) =>
  `[${i}] ${new Date(l.ts * 1000).toISOString()} ${l.from_me ? "ME" : l.sender ?? "THEM"}: ${l.body}`;

export async function extract(opts: {
  chatName: string;
  context: Line[];
  fresh: Line[];
  open: { id: number; direction: string; who: string | null; what: string }[];
}): Promise<{ commitments: Extracted[]; completed_ids: number[] }> {
  const prompt = `You track promises in the user's WhatsApp chats. "ME" is the user.
Chat: ${opts.chatName}
Today: ${new Date().toISOString().slice(0, 10)}

Earlier messages (context only):
${opts.context.map((l, i) => fmt(l, i)).join("\n") || "(none)"}

New messages (extract from these):
${opts.fresh.map((l, i) => fmt(l, i)).join("\n")}

Currently open commitments in this chat:
${opts.open.map((c) => `#${c.id} ${c.direction} (${c.who}): ${c.what}`).join("\n") || "(none)"}

Return:
- commitments: concrete promises/requests made in the NEW messages. i_owe = ME must do something; owed_to_me = someone else promised ME. Skip pleasantries and vague talk. "due" is an ISO date if stated or implied, else null. source_index = index into the NEW messages.
- completed_ids: ids of open commitments the new messages show are now done.
Reply with JSON only.`;

  try {
    return parseJson(await chat(prompt + `\nJSON schema:\n${JSON.stringify(schema)}`, true));
  } catch (e) {
    if (e instanceof SyntaxError) return { commitments: [], completed_ids: [] };
    throw e;
  }
}

export async function brief(items: { direction: string; who: string | null; what: string; due: string | null; chat_name: string | null }[]) {
  if (!items.length) return "Nothing open. You're all clear. ✅";
  return chat(
    `Write a short WhatsApp-friendly morning brief (plain text, no markdown headers) from these open commitments. Today is ${new Date().toISOString().slice(0, 10)}. Put overdue/due-soon first, split into "You owe" and "Owed to you".\n${JSON.stringify(items)}`,
  );
}
