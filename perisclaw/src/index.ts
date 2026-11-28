import { connect, sendToSelf } from "./whatsapp.js";
import { addCommitment, markProcessed, openCommitments, pendingChats, recentContext, setStatus, unprocessed } from "./db.js";
import { brief, extract } from "./extract.js";

const QUIET_SECONDS = Number(process.env.QUIET_SECONDS ?? 120); // wait for a chat to go quiet, then analyse
const BRIEF_HOUR = Number(process.env.BRIEF_HOUR ?? 8);

async function processChats() {
  for (const chat of pendingChats(QUIET_SECONDS)) {
    const fresh = unprocessed(chat);
    if (!fresh.length) continue;
    const chatName = fresh.find((m) => !m.from_me)?.chat_name ?? chat;
    try {
      const open = openCommitments(chat);
      const r = await extract({ chatName, context: recentContext(chat), fresh, open });
      for (const c of r.commitments)
        addCommitment({ message_id: fresh[c.source_index]?.id ?? fresh[0].id, chat, chat_name: chatName, direction: c.direction, who: c.who, what: c.what, due: c.due });
      for (const id of r.completed_ids) setStatus(id, "done");
      markProcessed(fresh.map((m) => m.id));
      if (r.commitments.length) console.log(`${chatName}: +${r.commitments.length} commitment(s)`);
    } catch (e) { console.error("extract failed for", chatName, e); }
  }
}

let lastBriefDay = "";
async function maybeBrief() {
  const now = new Date(), day = now.toDateString();
  if (now.getHours() < BRIEF_HOUR || day === lastBriefDay) return;
  lastBriefDay = day;
  await sendToSelf("☀️ " + (await brief(openCommitments())));
}

await connect(() => {
  setInterval(() => processChats().catch(console.error), 30_000);
  setInterval(() => maybeBrief().catch(console.error), 60_000);
});
