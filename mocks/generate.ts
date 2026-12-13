import fs from "node:fs/promises";
import path from "node:path";
import {
  EXTENSION_EVENTS,
  FOLLOW_UPS,
  HOME,
  MODELS,
  PROJECTS,
  REPLIES,
  STEP_NOTES,
  SUBAGENTS,
  type ModelSpec,
  type Project,
  type Task,
} from "./catalog.ts";
import { Random } from "./random.ts";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const DAY = 24 * 60 * MINUTE;
const MONTH = 30 * DAY;
/** Where the sessions would live on the mock user's machine, as recorded in subagent results. */
const RECORDED_ROOT = `${HOME}/.pi/agent/sessions`;
const SYSTEM_PROMPT_TOKENS = 9000;
const COMPACTION_THRESHOLD = 120_000;

interface Entry {
  type: string;
  id?: string;
  parentId?: string | null;
  timestamp: string;
  [field: string]: unknown;
}

interface Usage {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  cost: number;
  turns: number;
}

interface SessionFile {
  relPath: string;
  entries: Entry[];
}

export interface MockOptions {
  dir: string;
  now?: number;
  seed?: number;
  months?: number;
}

/** Writes pi session files for the last `months` months into `dir`, replacing its contents. */
export async function generateMockSessions({ dir, now = Date.now(), seed = 1, months = 14 }: MockOptions) {
  const generator = new Generator(new Random(seed), now, months);
  const files = generator.run();

  await fs.rm(dir, { recursive: true, force: true });
  for (const file of files) {
    const absPath = path.join(dir, file.relPath);
    await fs.mkdir(path.dirname(absPath), { recursive: true });
    await fs.writeFile(absPath, file.entries.map((entry) => JSON.stringify(entry)).join("\n") + "\n");
    const modified = new Date(Math.max(...file.entries.map((entry) => Date.parse(entry.timestamp))));
    await fs.utimes(absPath, modified, modified);
  }
  return files.length;
}

function folderName(cwd: string): string {
  return `--${cwd.replace(/^\//, "").replaceAll("/", "-")}--`;
}

function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match);
}

function sumUsage(usages: Usage[]): Usage {
  const total: Usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: 0, turns: 0 };
  for (const usage of usages) {
    total.input += usage.input;
    total.output += usage.output;
    total.cacheRead += usage.cacheRead;
    total.cacheWrite += usage.cacheWrite;
    total.cost += usage.cost;
    total.turns += usage.turns;
  }
  return total;
}

function recordedUsage(usage: Usage) {
  const { turns, cost, ...tokens } = usage;
  return { ...tokens, totalTokens: tokens.input + tokens.output + tokens.cacheRead + tokens.cacheWrite, cost: { total: cost } };
}

class Generator {
  #random: Random;
  #now: number;
  #months: number;
  #files: SessionFile[] = [];
  #taskDecks = new Map<Project, Task[]>();
  #lastSessionByProject = new Map<Project, SessionFile>();

  constructor(random: Random, now: number, months: number) {
    this.#random = random;
    this.#now = now;
    this.#months = months;
  }

  run(): SessionFile[] {
    const firstDay = new Date(this.#now - this.#months * MONTH);
    firstDay.setHours(0, 0, 0, 0);

    for (const date = new Date(firstDay); date.getTime() < this.#now; date.setDate(date.getDate() + 1)) {
      const day = date.getTime();
      const weekend = date.getDay() === 0 || date.getDay() === 6;
      // Usage grows over time, so recent months look busier.
      const progress = (day - firstDay.getTime()) / (this.#now - firstDay.getTime());
      const expected = (weekend ? 2 : 7) * (0.3 + 0.7 * progress);
      const count = Math.max(1, Math.round(expected * (0.7 + this.#random.next() * 0.6)));

      for (let index = 0; index < count; index++) {
        const start = new Date(day);
        start.setHours(this.#random.weighted([9, 10, 11, 13, 14, 15, 16, 17, 20, 21, 22], (hour) => (hour < 19 ? 3 : 1)));
        start.setMinutes(this.#random.int(0, 59), this.#random.int(0, 59), this.#random.int(0, 999));
        const latest = this.#now - 30 * MINUTE;
        this.#session(start.getTime() > latest ? latest - this.#random.int(0, 4 * 60) * MINUTE : start.getTime());
      }
    }
    return this.#files;
  }

  #activeModels(time: number): ModelSpec[] {
    const monthsAgo = Math.max(0, Math.min((this.#now - time) / MONTH, this.#months));
    return MODELS.filter((model) => monthsAgo <= model.activeMonths[0] && monthsAgo >= model.activeMonths[1]);
  }

  #pickModel(time: number, exclude?: ModelSpec): ModelSpec {
    const candidates = this.#activeModels(time).filter((model) => model !== exclude);
    return this.#random.weighted(candidates, (model) => model.weight);
  }

  #nextTask(project: Project): Task {
    if (this.#random.chance(0.3)) {
      const file = this.#random.pick(project.files);
      return this.#random.pick([
        { name: `Explain ${path.basename(file)}`, prompt: `Explain how \`${file}\` works. I haven't touched it in a while.` },
        { name: `Refactor ${path.basename(file)}`, prompt: `\`${file}\` has grown too big. Split it up without changing behaviour.` },
        { name: "Review my changes", prompt: "Review my uncommitted changes. Anything I missed?" },
        { name: "Failing tests", prompt: `\`${project.testCommand}\` started failing after the last commit. Can you look?` },
        { name: "Commit message", prompt: "Write a commit message for the staged changes and commit." },
      ]);
    }
    let deck = this.#taskDecks.get(project);
    if (!deck?.length) {
      deck = this.#random.shuffle(project.tasks);
      this.#taskDecks.set(project, deck);
    }
    return deck.pop()!;
  }

  #session(start: number): void {
    const project = this.#random.weighted(PROJECTS, (candidate) => candidate.weight);
    const folder = folderName(project.cwd);
    const previous = this.#lastSessionByProject.get(project);
    const forkOf = previous && this.#random.chance(0.03) ? previous : undefined;

    const session = new SessionBuilder(this.#random, start, project.cwd, this.#pickModel(start));
    const relPath = path.join(folder, `${session.fileStem}.jsonl`);
    const file: SessionFile = { relPath, entries: session.entries };

    let prompt: string;
    let images = 0;
    if (forkOf) {
      session.forkFrom(forkOf, `${RECORDED_ROOT}/${forkOf.relPath}`);
      prompt = "Let's try a different approach from here.";
    } else {
      const task = this.#nextTask(project);
      session.begin(this.#random.chance(0.55) ? task.name : undefined);
      prompt = task.prompt;
      images = this.#random.chance(0.06) ? this.#random.int(1, 2) : 0;
    }

    const canDelegate = this.#now - start < 6 * MONTH && this.#random.chance(0.25);
    const turns = this.#random.weighted([1, 2, 3, 4, 6, 9], (count) => (count < 4 ? 3 : 1));
    for (let turn = 0; turn < turns; turn++) {
      if (turn > 0) {
        session.wait(this.#random.int(1, 15) * MINUTE);
        prompt = this.#random.pick(FOLLOW_UPS);
        if (this.#random.chance(0.12)) session.switchModel(this.#pickModel(session.time, session.model));
      }
      if (this.#random.chance(0.06)) session.shell(this.#random.pick(["git status --short", "git log --oneline -3"]));
      if (this.#random.chance(0.1)) session.extensionEvent();
      this.#turn(session, project, prompt, turn === 0 ? images : 0, canDelegate && turn === 0 ? relPath : undefined);
    }
    session.finish();

    this.#files.push(file);
    this.#lastSessionByProject.set(project, file);
  }

  #turn(session: SessionBuilder, project: Project, prompt: string, images = 0, parentRelPath?: string): void {
    session.user(prompt, images);

    const steps = this.#random.int(2, 12);
    let pendingFailure = false;
    for (let step = 0; step < steps; step++) {
      if (parentRelPath && step === 1) {
        this.#delegate(session, project, parentRelPath);
        continue;
      }
      const note = this.#random.chance(0.4) ? this.#random.pick(STEP_NOTES) : undefined;
      const calls = pendingFailure
        ? [session.tool("edit", { path: this.#random.pick(project.files), edits: [] }), session.tool("bash", { command: project.testCommand })]
        : this.#randomToolCalls(session, project);
      pendingFailure = session.assistantWithTools(note, calls, this.#random.chance(0.12));
    }
    session.reply(this.#reply(project));
  }

  #randomToolCalls(session: SessionBuilder, project: Project) {
    const count = this.#random.weighted([1, 2, 3], (size) => 4 - size);
    return Array.from({ length: count }, () => {
      const kind = this.#random.weighted(["read", "search", "edit", "test", "write"], (name) =>
        name === "write" ? 0.3 : name === "read" ? 3 : 1,
      );
      if (kind === "read") return session.tool("read", { path: this.#random.pick(project.files) });
      if (kind === "search") return session.tool("bash", { command: this.#random.pick(project.searches) });
      if (kind === "test") return session.tool("bash", { command: project.testCommand });
      if (kind === "write") return session.tool("write", { path: this.#random.pick(project.files), content: "" });
      return session.tool("edit", { path: this.#random.pick(project.files), edits: [] });
    });
  }

  #reply(project: Project): string {
    const [file, file2] = this.#random.shuffle(project.files);
    return fill(this.#random.pick(REPLIES), { file, file2, test: project.testCommand });
  }

  /** A subagent tool call, with a session file for each child unless the run left none. */
  #delegate(session: SessionBuilder, project: Project, parentRelPath: string): void {
    const children = this.#random.weighted([1, 2, 3], (count) => 4 - count);
    const runId = this.#random.uuid();
    const parentDir = parentRelPath.replace(/\.jsonl$/, "");
    const results = [];
    let finished = session.time;

    for (let index = 0; index < children; index++) {
      const spec = this.#random.pick(SUBAGENTS);
      const task = fill(spec.task, { file: this.#random.pick(project.files) });
      const model = this.#pickModel(session.time);
      const child = new SessionBuilder(this.#random, session.time + 2 * SECOND, project.cwd, model);
      child.begin(`subagent-${spec.agent}-${runId}-${index + 1}`);
      this.#turn(child, project, task);
      child.finish();
      finished = Math.max(finished, child.time);

      const childRelPath = path.join(parentDir, runId, `run-${index}`, "session.jsonl");
      const orphan = this.#random.chance(0.15);
      if (!orphan) this.#files.push({ relPath: childRelPath, entries: child.entries });
      results.push({
        agent: spec.agent,
        task,
        model: `${model.provider}/${model.id}:${model.thinking}`,
        sessionFile: orphan ? undefined : `${RECORDED_ROOT}/${childRelPath}`,
        usage: child.usage(),
      });
    }

    session.subagent(
      { agent: results[0].agent, task: results[0].task },
      { mode: children > 1 ? "parallel" : "single", runId, results },
      sumUsage(results.map((result) => result.usage)),
      finished,
    );
  }
}

type ToolCall = { type: "toolCall"; id: string; name: string; arguments: Record<string, unknown> };

class SessionBuilder {
  entries: Entry[] = [];
  time: number;
  model: ModelSpec;
  fileStem: string;
  #random: Random;
  #cwd: string;
  #lastId: string | null = null;
  #context = 0;
  #pendingTokens = SYSTEM_PROMPT_TOKENS;
  #usages: Usage[] = [];
  #turnStart = 0;

  constructor(random: Random, start: number, cwd: string, model: ModelSpec) {
    this.#random = random;
    this.time = start;
    this.#cwd = cwd;
    this.model = model;
    this.fileStem = `${new Date(start).toISOString().replace(/[:.]/g, "-")}_${random.uuid()}`;
  }

  begin(name: string | undefined, extraHeader: Record<string, unknown> = {}): void {
    this.entries.push({ type: "session", version: 3, id: this.#random.uuid(), timestamp: this.#stamp(), cwd: this.#cwd, ...extraHeader });
    this.#append("model_change", { provider: this.model.provider, modelId: this.model.id });
    this.#append("thinking_level_change", { thinkingLevel: this.model.thinking });
    if (name) this.#append("session_info", { name });
  }

  forkFrom(parent: SessionFile, recordedPath: string): void {
    this.begin(undefined, { parentSession: recordedPath });
    // Forks copy the parent's path with its original ids and timestamps.
    const copied = parent.entries.filter((entry) => entry.type !== "session");
    this.entries.splice(1, this.entries.length - 1, ...copied);
    this.#lastId = copied.at(-1)?.id ?? null;
    this.#pendingTokens = SYSTEM_PROMPT_TOKENS + 20_000;
  }

  wait(milliseconds: number): void {
    this.time += milliseconds;
  }

  switchModel(model: ModelSpec): void {
    this.model = model;
    this.#append("model_change", { provider: model.provider, modelId: model.id });
  }

  user(text: string, images = 0): void {
    const content: unknown[] = [{ type: "text", text }];
    for (let index = 0; index < images; index++) content.push({ type: "image", mimeType: "image/png", data: "" });
    this.#message({ role: "user", content });
    this.#pendingTokens += 50 + Math.round(text.length / 4) + images * 1500;
    this.#turnStart = this.time;
  }

  shell(command: string): void {
    const output = command.startsWith("git status") ? " M src/main.ts\n?? notes.md" : "a1b2c3d Fix import\n9f8e7d6 Add tests\n4c5d6e7 Initial commit";
    this.#message({ role: "bashExecution", command, output, exitCode: 0 });
    this.#pendingTokens += 80;
  }

  extensionEvent(): void {
    this.#append("custom_message", { display: true, ...this.#random.pick(EXTENSION_EVENTS) });
  }

  tool(name: string, args: Record<string, unknown>): ToolCall {
    return { type: "toolCall", id: `call_${this.#random.hex(24)}`, name, arguments: args };
  }

  /** Returns whether a tool call failed. */
  assistantWithTools(note: string | undefined, calls: ToolCall[], failLast: boolean): boolean {
    const content: unknown[] = note ? [{ type: "text", text: note }, ...calls] : calls;
    this.#assistant(content, "toolUse", this.#random.int(80, 600));
    for (const [index, call] of calls.entries()) {
      const isError = failLast && index === calls.length - 1;
      const tokens = call.name === "read" ? this.#random.int(800, 6000) : this.#random.int(100, 2500);
      this.#message({
        role: "toolResult",
        toolCallId: call.id,
        toolName: call.name,
        content: [{ type: "text", text: isError ? "1 failed, 41 passed" : "ok" }],
        isError,
      });
      this.#pendingTokens += tokens;
    }
    return failLast;
  }

  subagent(args: Record<string, unknown>, details: Record<string, unknown>, usage: Usage, finished: number): void {
    const call = this.tool("subagent", args);
    this.#assistant([call], "toolUse", this.#random.int(150, 500));
    this.time = Math.max(this.time, finished) + SECOND;
    this.#message({
      role: "toolResult",
      toolCallId: call.id,
      toolName: "subagent",
      content: [{ type: "text", text: `Run: ${details.runId}\nChildren: ${usage.turns ? "completed" : "none"}` }],
      details,
      usage: recordedUsage(usage),
      isError: false,
    });
    this.#pendingTokens += this.#random.int(500, 3000);
  }

  reply(text: string): void {
    this.#assistant([{ type: "text", text }], "stop", this.#random.int(150, 1200));
  }

  /** Ends the session, sometimes the way real sessions do: aborted or failed. */
  finish(): void {
    const ending = this.#random.weighted(["ok", "aborted", "error"], (kind) => (kind === "ok" ? 30 : 1));
    if (ending === "ok") return;
    this.wait(this.#random.int(1, 6) * MINUTE);
    this.user(this.#random.pick(FOLLOW_UPS));
    if (ending === "aborted") this.#assistant([], "aborted", 20);
    else this.#assistant([], "error", 0, "429 Too Many Requests: rate limit exceeded, retry in 30s");
  }

  usage(): Usage {
    return sumUsage(this.#usages);
  }

  #assistant(content: unknown[], stopReason: string, output: number, errorMessage?: string): void {
    if (this.#context + this.#pendingTokens > COMPACTION_THRESHOLD) this.#compact();

    this.time += this.#random.int(2, 12) * SECOND + output * 20;
    const usage = this.#usageFor(this.#context, this.#pendingTokens, output);
    this.#usages.push(usage);
    this.#context += this.#pendingTokens + output;
    this.#pendingTokens = 0;

    this.#message({
      role: "assistant",
      content,
      api: "openai-completions",
      provider: this.model.provider,
      model: this.model.id,
      usage: recordedUsage(usage),
      stopReason,
      ...(errorMessage ? { errorMessage } : {}),
      durationMs: this.time - this.#turnStart,
    });
  }

  #compact(): void {
    const tokensBefore = this.#context + this.#pendingTokens;
    const usage = this.#usageFor(this.#context, this.#pendingTokens, this.#random.int(2000, 4000));
    this.#usages.push(usage);
    this.time += 40 * SECOND;
    this.#append("compaction", {
      tokensBefore,
      summary:
        "## Goal\nFinish the change discussed above.\n\n## Progress\n- Root cause found and fixed\n- Tests updated\n\n## Next steps\n- Address review comments\n- Run the full suite",
      usage: recordedUsage(usage),
    });
    this.#context = this.#random.int(12_000, 20_000);
    this.#pendingTokens = 0;
  }

  #usageFor(cached: number, fresh: number, output: number): Usage {
    const { pricing, caching } = this.model;
    let input = fresh;
    let cacheRead = cached;
    let cacheWrite = 0;
    if (caching === "write-and-read") {
      input = this.#random.int(1, 8);
      cacheWrite = fresh;
    } else if (caching === "none") {
      input = cached + fresh;
      cacheRead = 0;
    }
    input = Math.round(input);
    cacheWrite = Math.round(cacheWrite);
    const cost =
      (input * pricing.input + output * pricing.output + cacheRead * pricing.cacheRead + cacheWrite * pricing.cacheWrite) /
      1_000_000;
    return { input, output, cacheRead, cacheWrite, cost, turns: 1 };
  }

  #message(message: Record<string, unknown>): void {
    this.#append("message", { message: { ...message, timestamp: this.time } });
  }

  #append(type: string, fields: Record<string, unknown>): void {
    const id = this.#random.hex(8);
    this.entries.push({ type, id, parentId: this.#lastId, timestamp: this.#stamp(), ...fields });
    this.#lastId = id;
    this.time += this.#random.int(5, 300);
  }

  #stamp(): string {
    return new Date(this.time).toISOString();
  }
}
