import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic();
const MODEL = process.env.CLAUDE_MODEL ?? "claude-opus-5-5";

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
- completed_ids: ids of open commitments the new messages show are now done.`;

  const res = await client.messages.create({
    model: MODEL,
    max_tokens: 4000,
    output_config: { effort: "low", format: { type: "json_schema", schema } },
    messages: [{ role: "user", content: prompt }],
  });
  if (res.stop_reason === "refusal") return { commitments: [], completed_ids: [] };
  const text = res.content.find((b) => b.type === "text");
  return text && text.type === "text" ? JSON.parse(text.text) : { commitments: [], completed_ids: [] };
}

export async function brief(items: { direction: string; who: string | null; what: string; due: string | null; chat_name: string | null }[]) {
  if (!items.length) return "Nothing open. You're all clear. ✅";
  const res = await client.messages.create({
    model: MODEL,
    max_tokens: 2000,
    output_config: { effort: "low" },
    messages: [{
      role: "user",
      content: `Write a short WhatsApp-friendly morning brief (plain text, no markdown headers) from these open commitments. Today is ${new Date().toISOString().slice(0, 10)}. Put overdue/due-soon first, split into "You owe" and "Owed to you".\n${JSON.stringify(items)}`,
    }],
  });
  const t = res.content.find((b) => b.type === "text");
  return t && t.type === "text" ? t.text : "";
}
