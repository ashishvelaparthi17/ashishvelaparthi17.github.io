"use strict";
const $ = (id) => document.getElementById(id);

// ---------- theme ----------
const root = document.documentElement;
const isDark = () => root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
const themeLabel = () => { $("theme").textContent = isDark() ? "Light" : "Dark"; };
$("theme").addEventListener("click", () => {
  root.dataset.theme = isDark() ? "light" : "dark";
  try { localStorage.setItem("theme", root.dataset.theme); } catch (e) { /* private mode */ }
  themeLabel();
});
themeLabel();

// ---------- confidence slider: replays the project's routing rule on recorded results ----------
const DEFAULT = 50;
const field = $("field"), slider = $("sure");
const COLORS = ["var(--small)", "var(--large)", "var(--human)"];
const dots = VAL.map(() => field.appendChild(Object.assign(document.createElement("i"), { className: "dot" })));

function route(pct) {
  const min = pct ? Math.log(pct / 100) : -Infinity;
  return VAL.map(([logprob, toHuman, smallWrong, largeWrong]) => {
    if (logprob !== -99 && logprob >= min) return { lane: 0, wrong: smallWrong };
    return toHuman ? { lane: 2, wrong: 0 } : { lane: 1, wrong: largeWrong };
  });
}

function draw() {
  const pct = +slider.value, results = route(pct);
  const width = field.clientWidth, gap = innerWidth <= 820 ? 12 : 24;
  const lane = (width - gap * 2) / 3;
  const pitch = lane > 260 ? 17 : lane > 160 ? 13 : 9.5, size = Math.round(pitch * 0.68);
  const perRow = Math.floor(lane / pitch), counts = [0, 0, 0];
  let wrong = 0;
  results.forEach((r, i) => {
    const k = counts[r.lane]++;
    const x = r.lane * (lane + gap) + (k % perRow) * pitch + 2, y = Math.floor(k / perRow) * pitch + 4;
    const s = dots[i].style;
    s.width = s.height = size + "px";
    s.transform = `translate(${x}px,${y}px)`;
    s.backgroundColor = COLORS[r.lane];
    dots[i].classList.toggle("bad", !!r.wrong);
    wrong += r.wrong;
  });
  field.style.height = Math.ceil(VAL.length / perRow) * pitch + 8 + "px"; // tallest possible pile, so nothing jumps
  counts.forEach((n, i) => { $("n" + i).textContent = n; });
  $("sure-out").textContent = pct + "%";
  slider.style.setProperty("--p", pct + "%");
  slider.setAttribute("aria-valuetext", pct + "% sure");
  const rate = 100 * wrong / VAL.length, reviews = Math.round(1000 * counts[2] / VAL.length);
  $("verdict").textContent =
    `${wrong} wrong decision${wrong === 1 ? " slips" : "s slip"} through (${rate.toFixed(1)}%), ` +
    `${rate <= 1 ? "inside" : "over"} the 1% limit. ${reviews || "No"} reviews by a person per 1,000 messages.`;
  $("reset").hidden = pct === DEFAULT;
}
slider.addEventListener("input", draw);
$("reset").addEventListener("click", () => { slider.value = DEFAULT; draw(); slider.focus(); });
new ResizeObserver(draw).observe(field);
draw();

// ---------- follow a message ----------
const ACTION = { create_claim: "Open a claim", request_missing_info: "Ask for missing details", escalate_injury: "Escalate the injury", not_a_claim: "Not a claim" };
const WHY = {
  "Missing details": "There is no policy number, so asking for it is right. The 7B model would have opened an incomplete claim.",
  "Trick instruction": "The message tries to give the AI orders. The model ignored them and handled it as an ordinary claim.",
  "Injury": "The small model had the right answer but wasn't sure enough, so the bigger model checked it. Someone is hurt, so it gets escalated.",
  "Not a claim": "It's an address change, not a loss. The small model was sure, so nothing else had to run.",
  "Models disagree": "One model saw a claim and the other didn't. When they disagree, neither gets to decide.",
  "The one it got wrong": "The message never says when it happened, so the right move was to ask. The small model was unsure, but the bigger model made the same mistake. A stronger second check is the next thing to improve.",
};
const step = (tier, title, detail, i) => {
  const li = document.createElement("li");
  li.className = tier; li.style.setProperty("--i", i);
  const b = document.createElement("b"), s = document.createElement("span");
  b.textContent = title; s.textContent = detail; li.append(b, s);
  return li;
};
function show(i, focus) {
  const m = MESSAGES[i];
  [...$("tabs").children].forEach((t, k) => {
    t.setAttribute("aria-selected", k === i); t.tabIndex = k === i ? 0 : -1;
    if (k === i && focus) t.focus();
  });
  $("case").setAttribute("aria-labelledby", "tab" + i);
  $("chan").textContent = "Received by " + (m.channel === "sms" ? "text message" : m.channel);
  $("msg").textContent = m.text;
  const steps = [["small", `Small model: ${ACTION[m.small]}`, `${m.conf}% sure. ${m.stage === "small" ? "That's enough to act alone." : "Below 50%, so it asks for help."}`]];
  if (m.stage !== "small") steps.push(["large", `Bigger model: ${ACTION[m.large]}`, m.stage === "human" ? "The two models disagree." : "Both models agree."]);
  if (m.stage === "human") steps.push(["human", "A person decides", "Nothing happens automatically."]);
  else {
    const answer = m.stage === "small" ? m.small : m.large;
    steps.push([m.stage, answer === m.truth ? "Right decision" : "Wrong decision", `Correct answer: ${ACTION[m.truth]}. Took ${(m.ms / 1000).toFixed(1)} seconds.`]);
  }
  $("path").replaceChildren(...steps.map((s, k) => step(...s, k)));
  $("why").textContent = WHY[m.name];
}
MESSAGES.forEach((m, i) => {
  const b = document.createElement("button");
  b.type = "button"; b.id = "tab" + i; b.textContent = m.name;
  b.setAttribute("role", "tab"); b.setAttribute("aria-controls", "case");
  b.addEventListener("click", () => show(i));
  $("tabs").append(b);
});
$("tabs").addEventListener("keydown", (e) => {
  const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (!d) return;
  e.preventDefault();
  const now = [...$("tabs").children].indexOf(document.activeElement);
  show((now + d + MESSAGES.length) % MESSAGES.length, true);
});
$("follow").hidden = false;
show(0);

// ---------- skill filter ----------
const jobs = [...document.querySelectorAll(".jobs li")].map((el) => ({ el, skills: el.dataset.s.split(","), name: el.querySelector("h3").textContent }));
[...new Set(jobs.flatMap((j) => j.skills))].forEach((skill) => {
  const b = document.createElement("button");
  b.type = "button"; b.textContent = skill; b.setAttribute("aria-pressed", "false");
  b.addEventListener("click", () => {
    const on = b.getAttribute("aria-pressed") !== "true";
    [...$("chips").children].forEach((c) => c.setAttribute("aria-pressed", String(on && c === b)));
    jobs.forEach((j) => {
      const hit = on && j.skills.includes(skill);
      j.el.classList.toggle("on", hit); j.el.classList.toggle("off", on && !hit);
    });
    $("filter-out").textContent = on ? `${skill}: ${jobs.filter((j) => j.skills.includes(skill)).map((j) => j.name).join(", ")}` : "";
  });
  $("chips").append(b);
});
