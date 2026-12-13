export const HOME = "/Users/alex";

/** USD per million tokens. */
interface Pricing {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export interface ModelSpec {
  provider: string;
  id: string;
  pricing: Pricing;
  /** How the provider reports prompt caching. */
  caching: "write-and-read" | "read-only" | "none";
  thinking: string;
  weight: number;
  /** Months ago the model was first and last used. */
  activeMonths: [from: number, to: number];
}

const opus = {
  provider: "anthropic",
  pricing: { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
  caching: "write-and-read",
  thinking: "high",
} as const;
const fireworks = { provider: "fireworks", caching: "read-only", thinking: "medium" } as const;
const free: Pricing = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

export const MODELS: ModelSpec[] = [
  { ...opus, id: "claude-opus-4-7", weight: 3, activeMonths: [14, 9] },
  { ...opus, id: "claude-opus-4-8", weight: 3, activeMonths: [9, 4] },
  { ...opus, id: "claude-opus-5-5", weight: 4, activeMonths: [4, 0] },
  {
    provider: "anthropic",
    id: "claude-sonnet-4-6",
    pricing: { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3.75 },
    caching: "write-and-read",
    thinking: "medium",
    weight: 2,
    activeMonths: [14, 2],
  },
  {
    provider: "github-copilot",
    id: "claude-opus-4.7",
    pricing: free,
    caching: "read-only",
    thinking: "high",
    weight: 1,
    activeMonths: [13, 7],
  },
  {
    provider: "openai",
    id: "gpt-6-astra",
    pricing: { input: 2.5, output: 15, cacheRead: 0.25, cacheWrite: 0 },
    caching: "read-only",
    thinking: "high",
    weight: 1.5,
    activeMonths: [10, 4],
  },
  {
    provider: "openai",
    id: "gpt-6.2-astra",
    pricing: { input: 2, output: 12, cacheRead: 0.2, cacheWrite: 0 },
    caching: "read-only",
    thinking: "high",
    weight: 2,
    activeMonths: [3, 0],
  },
  {
    provider: "openai",
    id: "gpt-6.2-sol",
    pricing: { input: 0.4, output: 2.4, cacheRead: 0.04, cacheWrite: 0 },
    caching: "read-only",
    thinking: "medium",
    weight: 1,
    activeMonths: [2, 0],
  },
  {
    provider: "google",
    id: "gemini-4-neon",
    pricing: { input: 2, output: 12, cacheRead: 0.2, cacheWrite: 0 },
    caching: "read-only",
    thinking: "medium",
    weight: 1.5,
    activeMonths: [6, 0],
  },
  {
    ...fireworks,
    id: "accounts/fireworks/models/kimi-k3",
    pricing: { input: 0.8, output: 3.5, cacheRead: 0.15, cacheWrite: 0 },
    weight: 2,
    activeMonths: [12, 5],
  },
  {
    ...fireworks,
    id: "accounts/fireworks/models/deepseek-v4p1-flash",
    pricing: { input: 0.1, output: 0.4, cacheRead: 0.01, cacheWrite: 0 },
    weight: 3,
    activeMonths: [7, 0],
  },
  {
    ...fireworks,
    id: "accounts/fireworks/models/glm-5p3",
    pricing: { input: 0.6, output: 2.2, cacheRead: 0.11, cacheWrite: 0 },
    weight: 1,
    activeMonths: [3, 0],
  },
  {
    provider: "ollama",
    id: "qwen3.6-coder:32b",
    pricing: free,
    caching: "none",
    thinking: "off",
    weight: 0.5,
    activeMonths: [8, 0],
  },
];

export interface Task {
  name: string;
  prompt: string;
}

export interface Project {
  cwd: string;
  weight: number;
  files: string[];
  searches: string[];
  testCommand: string;
  tasks: Task[];
}

export const PROJECTS: Project[] = [
  {
    cwd: `${HOME}/code/tide`,
    weight: 5,
    files: [
      "src/routes/+page.svelte",
      "src/lib/forecast/hourly.ts",
      "src/lib/forecast/HourlyChart.svelte",
      "src/lib/api/tides.ts",
      "src/lib/stores/location.ts",
      "src/lib/units.ts",
      "src/app.css",
      "tests/hourly.test.ts",
    ],
    searches: ["rg -n \"highTide\" src", "rg -n \"useLocation\" src", "rg -n \"formatTemp\" src tests"],
    testCommand: "pnpm vitest run",
    tasks: [
      { name: "Chart jumps on day switch", prompt: "The hourly forecast chart jumps when switching days. Can you find out why?" },
      { name: "Tide times in local zone", prompt: "Tide times are shown in UTC for some stations. They should always use the station's local time zone." },
      { name: "Add wind gusts", prompt: "Add wind gusts to the hourly chart as a dashed line on the same axis as wind speed." },
      { name: "Offline cache", prompt: "Cache the last forecast in IndexedDB so the page works offline. Keep it simple." },
      { name: "Unit toggle", prompt: "Add a °C / °F toggle in the header and remember the choice." },
      { name: "Flaky tides test", prompt: "tests/hourly.test.ts fails about one in five runs on CI. Find the cause." },
      { name: "Dark mode contrast", prompt: "In dark mode the low tide labels are barely readable. Fix the contrast without changing the light theme." },
      { name: "Upgrade to Svelte 6", prompt: "Upgrade to Svelte 6 and fix whatever breaks." },
      { name: "Station search", prompt: "Make station search fuzzy, so 'brest' finds 'Brest (Port)'." },
      { name: "Sunrise markers", prompt: "Show sunrise and sunset as vertical markers on the hourly chart." },
    ],
  },
  {
    cwd: `${HOME}/code/ledger`,
    weight: 4,
    files: [
      "src/main.rs",
      "src/import/csv.rs",
      "src/import/mod.rs",
      "src/report/monthly.rs",
      "src/model.rs",
      "src/rules.rs",
      "tests/import.rs",
      "Cargo.toml",
    ],
    searches: ["rg -n \"fn parse_amount\" src", "rg -n \"Category::\" src", "rg -n \"chrono\" Cargo.toml src"],
    testCommand: "cargo test",
    tasks: [
      { name: "CSV import", prompt: "Add CSV import for bank statements. Column mapping should come from a small TOML file per bank." },
      { name: "Negative amounts", prompt: "Amounts like `(12.50)` should be parsed as negative. Right now they're skipped." },
      { name: "Monthly report", prompt: "Add a `ledger report monthly` command that prints totals per category for each month." },
      { name: "Dedupe transactions", prompt: "Importing the same statement twice creates duplicates. Detect and skip them." },
      { name: "Categorisation rules", prompt: "Let me write categorisation rules as regexes on the description, first match wins." },
      { name: "Clippy warnings", prompt: "Fix the clippy warnings, but don't change behaviour." },
      { name: "Currency support", prompt: "Some of my accounts are in EUR. Add a currency field and convert in reports using a fixed rate table." },
      { name: "Faster import", prompt: "Importing 40k rows takes 9 seconds. Profile it and make it faster." },
    ],
  },
  {
    cwd: `${HOME}/code/pi-session-explorer`,
    weight: 3,
    files: [
      "src/App.tsx",
      "src/Dashboard.tsx",
      "src/SessionList.tsx",
      "src/usage.ts",
      "server/sessions.ts",
      "server/summarize.ts",
      "shared/types.ts",
      "README.md",
    ],
    searches: ["rg -n \"subagentCost\" src server", "rg -n \"formatCost\" src", "rg -n \"periodBounds\" src"],
    testCommand: "pnpm typecheck",
    tasks: [
      { name: "Usage by week", prompt: "Group the usage chart by week when the range is a year." },
      { name: "Keyboard navigation", prompt: "Add up/down keyboard navigation in the session list." },
      { name: "Subagent costs", prompt: "Subagent costs are counted twice in the folder total. Can you check?" },
      { name: "Summary cache", prompt: "Listing a big folder is slow. Cache session summaries on disk keyed by mtime and size." },
      { name: "Model aliases", prompt: "Merge model names that only differ by provider formatting, like `claude-opus-4.7` and `claude-opus-4-7`." },
      { name: "Readme", prompt: "Rewrite the README. Short, practical, no marketing." },
    ],
  },
  {
    cwd: `${HOME}/code/recipe-box`,
    weight: 3,
    files: [
      "app/recipes/[slug]/page.tsx",
      "app/recipes/page.tsx",
      "lib/db.ts",
      "lib/scale.ts",
      "lib/parse-ingredients.ts",
      "components/IngredientList.tsx",
      "prisma/schema.prisma",
      "tests/scale.test.ts",
    ],
    searches: ["rg -n \"servings\" app lib", "rg -n \"prisma.recipe\" app lib", "rg -n \"fraction\" lib"],
    testCommand: "pnpm test",
    tasks: [
      { name: "Scale servings", prompt: "Add a servings stepper that scales ingredient amounts. Show fractions like ½ instead of 0.5." },
      { name: "Import from URL", prompt: "Import a recipe from a URL using the JSON-LD on the page, if there is one." },
      { name: "Shopping list", prompt: "Build a shopping list from selected recipes, merging the same ingredients." },
      { name: "Search is slow", prompt: "Recipe search gets slow past ~2k recipes. What would you do?" },
      { name: "Metric conversion", prompt: "Convert cups and ounces to grams and millilitres when the locale is metric." },
      { name: "Print layout", prompt: "Make the recipe page print nicely on one A4 page." },
    ],
  },
  {
    cwd: `${HOME}/code/homelab`,
    weight: 2,
    files: [
      "ansible/site.yml",
      "ansible/roles/caddy/templates/Caddyfile.j2",
      "ansible/roles/backup/tasks/main.yml",
      "compose/media.yml",
      "compose/monitoring.yml",
      "docs/network.md",
    ],
    searches: ["rg -n \"restic\" ansible", "rg -n \"reverse_proxy\" ansible", "rg -n \"grafana\" compose"],
    testCommand: "ansible-playbook site.yml --check",
    tasks: [
      { name: "Restic backups", prompt: "Set up nightly restic backups of /srv to the NAS, keep 7 daily and 4 weekly." },
      { name: "Caddy TLS", prompt: "Caddy fails to renew the cert for grafana.home.arpa. Here's the log, what's wrong?" },
      { name: "Uptime alerts", prompt: "Add alerting when any container restarts more than 3 times in 10 minutes." },
      { name: "Upgrade Postgres", prompt: "Plan an upgrade of the Postgres container from 16 to 18 without losing data." },
    ],
  },
  {
    cwd: `${HOME}/code/pixel-garden`,
    weight: 2,
    files: [
      "src/game.ts",
      "src/plants/growth.ts",
      "src/render/sprites.ts",
      "src/input.ts",
      "src/save.ts",
      "public/sprites.json",
    ],
    searches: ["rg -n \"tick\\(\" src", "rg -n \"localStorage\" src", "rg -n \"drawSprite\" src"],
    testCommand: "pnpm test",
    tasks: [
      { name: "Watering can", prompt: "Add a watering can tool. Watered tiles should grow plants twice as fast for one day." },
      { name: "Save slots", prompt: "Support three save slots instead of one." },
      { name: "Sprite flicker", prompt: "Sprites flicker on Safari when scrolling the map. Any idea?" },
      { name: "Seasons", prompt: "Add seasons that change every 28 in-game days and affect which seeds can grow." },
    ],
  },
  {
    cwd: `${HOME}/dotfiles`,
    weight: 1,
    files: ["zsh/.zshrc", "nvim/init.lua", "git/.gitconfig", "install.sh", "kitty/kitty.conf"],
    searches: ["rg -n \"alias\" zsh", "rg -n \"lsp\" nvim", "rg -n \"brew\" install.sh"],
    testCommand: "zsh -n zsh/.zshrc",
    tasks: [
      { name: "Faster shell startup", prompt: "My shell takes 900ms to start. Find what's slow in .zshrc." },
      { name: "Nvim LSP", prompt: "Set up the TypeScript and Rust language servers in nvim with format on save." },
      { name: "Install script", prompt: "Make install.sh idempotent and safe to rerun." },
    ],
  },
];

export const FOLLOW_UPS = [
  "Looks good. Run the full test suite once more.",
  "Can you also add a test for the empty case?",
  "Nice. Commit it with a short message.",
  "Hmm, that's more code than I expected. Can it be simpler?",
  "Why did you change the second file?",
  "Revert the formatting changes, keep only the fix.",
  "OK, and what about the edge case where the list is empty?",
  "Go ahead.",
  "Do it.",
  "Rename it to something clearer.",
];

export const STEP_NOTES = [
  "Let me look at the relevant files first.",
  "Found it. Checking the callers before changing anything.",
  "Running the tests to confirm.",
  "One test fails. Checking whether it's related.",
  "The fix is small. Applying it now.",
  "That's the only place it's used, so the change is safe.",
];

export const REPLIES = [
  "Fixed. The problem was in `{file}`: the value was computed before the data finished loading, so the first render used stale state.\n\n- Moved the calculation into `{file2}`\n- Added a regression test\n\n`{test}` passes.",
  "Done.\n\n**Changes**\n- `{file}`: new option, off by default\n- `{file2}`: reads the option and passes it through\n\nI kept the existing behaviour unchanged when the option is missing. `{test}` passes.",
  "Here's what I found:\n\n1. `{file}` is called on every render, which is the main cost.\n2. `{file2}` sorts the full list even when only the first page is shown.\n\nI fixed the first one, which brings it down to about a third. The second needs a bigger change, so I left it for now.",
  "Implemented in `{file}`. A few notes:\n\n- I reused the helper from `{file2}` instead of adding a new one\n- Invalid input is reported, not silently skipped\n\n```sh\n{test}\n```\nAll green.",
  "The root cause is an off-by-one when the range ends exactly at midnight. Fixed in `{file}` and added a test case for it in `{file2}`.",
  "I'd keep this simple: one function in `{file}`, no new config. If you later need more than one strategy, it's easy to pull out. Want me to implement it?",
  "Updated `{file}` and `{file2}`. `{test}` passes, and I checked the result manually as well.",
  "Good catch. I reverted the unrelated changes in `{file2}`. The diff is now just the fix in `{file}`.",
];

export const SUBAGENTS = [
  { agent: "scout", task: "Find every place that reads or writes {file} and summarise how data flows through it." },
  { agent: "reviewer", task: "Review the current diff for bugs and missing tests. Be brief." },
  { agent: "worker", task: "Implement the change described in the plan for {file} and run the tests." },
];

export const EXTENSION_EVENTS = [
  { customType: "git-status", content: "Working tree: 2 modified, 0 untracked" },
  { customType: "subagent-notify", content: "Background task completed: **scout**" },
  { customType: "todo", content: "- [x] Reproduce\n- [x] Fix\n- [ ] Add test" },
];
