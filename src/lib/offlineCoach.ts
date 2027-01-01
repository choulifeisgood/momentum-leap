// Deterministic coach used when the AI model cannot be reached. It never
// pretends to be the model: replies are rule-based and labelled as such in the UI.
import type { CoachContext } from "@/lib/coachContext.server";
import type { PlaybookSnippet } from "@/lib/playbook";
import type { RawProposal } from "@/lib/proposals";
import { addDays, localTime, zonedToUtc } from "@/lib/schedule";

export type WeekStats = { planned: number; done: number; checkins: number; avgEnergy: number | null; carried: number };
export type OfflineResult = { reply: string; proposals: RawProposal[]; cited: PlaybookSnippet[] };

const open = (s: string) => s === "pending" || s === "in_progress";

export function parseCapture(message: string, ctx: Pick<CoachContext, "today" | "tz">): RawProposal[] {
  const pieces = message
    .split(/\n|;|\band then\b|(?<=\w)\.\s+(?=[A-Z])/i)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 8);
  const out: RawProposal[] = [];
  for (const piece of pieces) {
    let text = piece
      .replace(/^[-*•\d.)\s]+/, "")
      .replace(/^(please\s+)?(add|create|capture|new)\s+(a\s+)?(task|todo|to-do)s?\s*(to|for|:|-)?\s*/i, "")
      .replace(/^(remind me to|i need to|i have to|i must|i should|todo:?|to-do:?|task:?)\s*/i, "");
    let minutes: number | undefined;
    const mm = /\b(?:for\s+)?(\d{1,3})\s*(?:min|mins|minutes|m)\b/i.exec(text);
    const hh = /\b(?:for\s+)?(\d(?:\.\d)?)\s*(?:h|hr|hrs|hours?)\b/i.exec(text);
    if (mm?.[1]) {
      minutes = Number(mm[1]);
      text = text.replace(mm[0], "");
    } else if (hh?.[1]) {
      minutes = Math.round(Number(hh[1]) * 60);
      text = text.replace(hh[0], "");
    }
    let date = ctx.today;
    if (/\btomorrow\b/i.test(text)) {
      date = addDays(ctx.today, 1);
      text = text.replace(/\b(by|for|on)?\s*tomorrow\b/i, "");
    } else {
      text = text.replace(/\b(for\s+)?today\b/i, "");
    }
    let preferredStart: number | undefined;
    const at = /\bat\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i.exec(text);
    if (at?.[1] && (at[2] || at[3])) {
      let h = Number(at[1]);
      const ap = at[3]?.toLowerCase();
      if (ap === "pm" && h < 12) h += 12;
      if (ap === "am" && h === 12) h = 0;
      if (h < 24) {
        preferredStart = zonedToUtc(date, `${String(h).padStart(2, "0")}:${at[2] ?? "00"}`, ctx.tz);
        text = text.replace(at[0], "");
      }
    }
    const title = text
      .replace(/\s+/g, " ")
      .replace(/[\s,.:-]+$/, "")
      .trim();
    if (title.length < 2) continue;
    const p: RawProposal = { type: "task", title: title.charAt(0).toUpperCase() + title.slice(1), date };
    if (minutes) p.minutes = minutes;
    if (preferredStart != null) p.preferredStart = preferredStart;
    out.push(p);
  }
  return out;
}

export function offlineCoach(
  message: string,
  ctx: CoachContext,
  snippets: PlaybookSnippet[],
  week: WeekStats | null,
): OfflineResult {
  const m = message.toLowerCase();
  // A request for guidance is not consent to create a task.
  const explicitAction =
    /^(?:please\s+)?(?:add|schedule|create|remind|capture|book|plan my day|new task|set a reminder)\b/i.test(m.trim());
  if (!explicitAction && /\b(?:lose weight|weight loss|losing weight|weight management)\b/i.test(m)) {
    return {
      reply:
        "What would you like to improve most in your daily routine, and what usually gets in the way? I can help you plan a habit around your schedule. For a personal weight target, talk with a qualified healthcare professional.",
      proposals: [],
      cited: [],
    };
  }
  if (!explicitAction && /^(?:hi|hello|hey|thanks|thank you)[!.,?\s]*$/i.test(m.trim())) {
    return { reply: "What would you like to work on today?", proposals: [], cited: [] };
  }
  const pending = ctx.todayTasks.filter((t) => open(t.status));
  const unscheduled = pending.filter((t) => !t.scheduled_start);
  // The user's own matching entry comes first; a built-in starter backs it up.
  const cite = (id?: string) => {
    const own = snippets.find((x) => !x.starter);
    const starter = (id ? snippets.find((x) => x.id === id) : undefined) ?? snippets.find((x) => x.starter);
    return [own, starter].filter((x): x is PlaybookSnippet => !!x);
  };
  const calNote = !ctx.calendar.connected
    ? "Google Calendar isn't connected, so I only avoided blocks already planned here."
    : ctx.calendar.ok
      ? `I avoided the ${ctx.calendar.events.filter((e) => !e.allDay).length} timed event(s) on your Google Calendar.`
      : "I couldn't read your Google Calendar just now, so these times are not checked against it.";

  if (/\b(stuck|overwhelm|procrastinat|avoid|can'?t (start|focus|get going)|don'?t know where)/.test(m)) {
    const target = pending[0] ?? ctx.missed[0];
    const goal = ctx.outcomes[0];
    const cited = cite("starter-mvns");
    if (target) {
      return {
        reply: `**Next move:** spend 10 minutes on "${target.title}" — open it and do only the first visible step.\n\n**Why:** being stuck is usually a starting problem, not an effort problem. A step small enough to finish in ten minutes gets you moving, and you can decide what's next once you're in it.`,
        proposals: [
          {
            type: "task",
            title: `10-minute start: ${target.title}`,
            minutes: 10,
            timed: true,
            ...(target.outcome_id ? { outcome_id: target.outcome_id } : {}),
          },
        ],
        cited,
      };
    }
    return {
      reply: goal
        ? `**Next move:** write down the smallest visible action that moves "${goal.title}" forward, then do ten minutes of it.\n\n**Why:** you have no tasks for today, so there is nothing concrete to start. One tiny step turns the goal into something you can act on.`
        : `**Next move:** tell me the one thing that matters most this week — a sentence is enough.\n\n**Why:** you have no active goal or tasks yet, so there's nothing to get unstuck on. Once I have it I'll turn it into a first ten-minute step.`,
      proposals: goal
        ? [
            {
              type: "task",
              title: `10-minute start: first step for ${goal.title}`,
              minutes: 10,
              timed: true,
              outcome_id: goal.id,
            },
          ]
        : [],
      cited,
    };
  }

  if (/\b(review|recap|summar)\w*\b.*\bweek|\bweek(ly)?\b.*\b(review|recap|summary)|how (was|did) my week/.test(m)) {
    const w = week ?? { planned: 0, done: 0, checkins: 0, avgEnergy: null, carried: 0 };
    if (w.planned === 0) {
      return {
        reply: `**Your last 7 days:** no tasks were planned and ${w.checkins} check-in(s) were logged, so there's nothing to review yet.\n\n**Next move:** capture the three things that must happen this week. Type them here and I'll turn them into cards you can save.`,
        proposals: [],
        cited: [],
      };
    }
    const rate = Math.round((w.done / w.planned) * 100);
    const energy = w.avgEnergy != null ? ` Average energy was ${w.avgEnergy}/10 across ${w.checkins} check-in(s).` : "";
    const move =
      w.carried > 0
        ? `reschedule the ${w.carried} task(s) still open from earlier days — open Today and use "Reschedule missed".`
        : rate < 60
          ? "plan one fewer task per day next week than you did this week."
          : "keep the same daily load and put your hardest task first tomorrow.";
    return {
      reply: `**Your last 7 days:** ${w.done} of ${w.planned} planned tasks done (${rate}%).${energy}\n\n**Next move:** ${move}\n\n**Why:** ${rate < 60 ? "finishing under 60% of a plan usually means the plan was too big for the hours you had, not that you worked too little." : "the plan matched your capacity, so the gain now comes from doing the most important work while your energy is highest."}`,
      proposals: [],
      cited: cite("starter-timeboxing"),
    };
  }

  if (
    /\b(plan|replan|re-plan|reschedul\w*|organi[sz]e)\b|\bschedule (my|the|what|everything)\b|\bmy day\b|\bwhat i missed\b/.test(
      m,
    )
  ) {
    const items = [...ctx.missed, ...unscheduled.filter((t) => !ctx.missed.some((x) => x.id === t.id))].slice(0, 6);
    if (items.length === 0) {
      const next = pending.find((t) => t.scheduled_start);
      return {
        reply: next?.scheduled_start
          ? `Everything open today already has a time. **Next move:** "${next.title}" at ${localTime(Date.parse(next.scheduled_start), ctx.tz)}.\n\n**Why:** the day is already sequenced — adding more would only crowd it.`
          : `There's nothing to schedule yet. **Next move:** type the tasks you need to get done (one per line, add "45 min" if you know the length) and I'll propose times.\n\n${calNote}`,
        proposals: [],
        cited: [],
      };
    }
    return {
      reply: `Here's a plan for ${items.length} open task(s), each in the next free slot inside your working hours (${ctx.work.start}–${ctx.work.end}). ${calNote}\n\n**Next move:** save the first block and start it on time.\n\n**Why:** a task with a start time gets done far more often than one on a list. Edit any time before you save — tasks are added only after you confirm.`,
      proposals: items.map((t) => ({
        type: "task",
        title: t.title,
        minutes: t.estimated_minutes ?? 30,
        timed: true,
        task_id: t.id,
      })),
      cited: cite("starter-timeboxing"),
    };
  }

  if (
    /\b(decide|decision|choose|choosing|trade-?offs?|should (i|we)|negotiat\w*|delegat\w*|counter-?offer|term sheet|pricing)\b/.test(
      m,
    )
  ) {
    const subject = message
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^help me (decide|choose)( between)?\s*/i, "")
      .slice(0, 80);
    return {
      reply: `I can't weigh this for you offline, so here is the fastest way to make it decidable.\n\n**Next move:** write a one-page decision memo — the options, what each costs in money and hours, what you give up by choosing it, and the one piece of evidence that would change your mind.\n\n**Why:** a decision stalls when the trade-off is still in your head. On paper, most of them come down to one number or one assumption you can check today.`,
      proposals: !explicitAction
        ? []
        : [{ type: "task", title: `Decision memo${subject ? `: ${subject}` : ""}`, minutes: 25, timed: true }],
      cited: cite("starter-premortem"),
    };
  }

  if (
    !explicitAction &&
    (/^(?:please\s+)?(?:help me|advise|tell me|explain|how|why|what|when|where|which|can |could |should |do you|i feel|i'm struggling)\b/i.test(
      m.trim(),
    ) ||
      m.trim().endsWith("?"))
  ) {
    const focus = ctx.outcomes[0]?.title;
    const question = focus
      ? "Is this about your goal “" + focus + "”, or something else?"
      : "What outcome do you want, and what is blocking it right now?";
    return {
      reply: "I can help structure a plan here, but I can’t give a full AI answer right now. " + question,
      proposals: [],
      cited: [],
    };
  }

  const goalMatch =
    /^(?:my\s+)?(?:new\s+)?goal(?:\s+is)?\s*[:\-–]?\s*(?:to\s+)?(.{4,})$/i.exec(message.trim()) ??
    /^i\s+want\s+to\s+(.{4,})$/i.exec(message.trim());
  if (goalMatch?.[1]) {
    const title = goalMatch[1].replace(/[.!]+$/, "").trim();
    const goalTitle = title.charAt(0).toUpperCase() + title.slice(1);
    return {
      reply: `I turned that into a goal and a first step.\n\n**Next move:** save the goal, then do the 10-minute first step today.\n\n**Why:** a goal only starts moving when it has one concrete action with a time attached. Edit either card before saving.`,
      proposals: [
        { type: "goal", title: goalTitle },
        {
          type: "task",
          title: `Write the first three steps for: ${goalTitle}`,
          minutes: 10,
          timed: true,
          goal_index: 0,
        },
      ],
      cited: cite("starter-premortem"),
    };
  }

  const captured = parseCapture(message, ctx);
  if (captured.length > 0) {
    return {
      reply: `I captured ${captured.length === 1 ? "this as a task" : `these as ${captured.length} tasks`}. Check the details and save what you want to keep — nothing is saved until you confirm.\n\n**Next move:** save ${captured.length === 1 ? "it" : "them"}, then ask me to "plan my day" to give ${captured.length === 1 ? "it" : "each"} a time.`,
      proposals: captured,
      cited: [],
    };
  }

  return {
    reply: `Tell me a task, a goal, a decision you're weighing, or ask me to plan your day, and I'll turn it into cards you can review and save.`,
    proposals: [],
    cited: [],
  };
}
