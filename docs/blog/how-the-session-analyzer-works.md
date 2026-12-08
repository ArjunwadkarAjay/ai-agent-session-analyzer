# How the AI Agent Session Analyzer Works

AI coding tools like Claude Code, Codex and Copilot now do real work for us. They read files, run commands, edit code and report back. But after a session ends, it is hard to know what actually happened. Did the agent check its work? Did it get stuck in a loop? Did it spend money on tasks it did not need to?

The **AI Agent Session Analyzer** is a tool that helps answer those questions. It reads the records that coding agents leave behind, turns them into a clear picture of each session, and helps you judge how well the agent did.

This post explains how it works, in plain terms.

---

## The problem: every agent writes its own diary

Each coding agent saves its history in its own format. One saves a long text file, another saves a database, and another saves a list of messages. Comparing them is like reading diaries written in different languages.

The analyzer first **translates** every format into one shared shape. After that, a session from Claude Code and a session from Codex look the same, and you can compare them fairly.

---

## The pieces

The project has four main parts.

### 1. The core: the brain

The core reads the session files, translates them, and does the math. It works without any screen, so it can run anywhere.

It does five main things:

- **Reads** session files from each supported agent.
- **Builds a timeline** of what happened and in what order.
- **Measures** things like how many tokens were used, how many tool calls failed, and how often the agent checked its own work.
- **Judges** the session against a set of questions, such as "Did the agent finish the task?" and "Did it avoid risky actions?"
- **Exports** the results as a shareable report, with optional hiding of secrets like passwords and API keys.

### 2. The web app: the window

The web app is what you see in the browser. It runs entirely on your computer. Your session files are read locally, stored in your browser, and never uploaded anywhere.

You can use it to:

- Browse your sessions.
- Open one session and walk through it step by step.
- Compare two or more sessions side by side.
- See trends across many sessions on a dashboard.
- Ask an AI assistant questions about the session on screen.

The app works in 12 languages, and every piece of on-screen text has been translated. It uses keyboard shortcuts too: press Ctrl+K (or ⌘K on a Mac) to open the command palette, and Ctrl+J (or ⌘J) to open the assistant. You can also back up your sessions and assistant chats from Settings, and restore them later on the same or another browser. Your API keys and folder access are never included in a backup.

### 3. The bridge: the messenger

The bridge is a small optional helper that runs on your computer. The web app cannot start a coding agent by itself, so the bridge does it for you.

When you ask the assistant a question, or run a batch analysis, the bridge starts your coding agent in the folder you chose, passes along the request, and sends the answer back to the web app. It also keeps a record of every message it passes, so you can look at the conversation later.

Connecting is meant to be simple. The bridge starts a private connection on your own computer, protected by a pairing code, and prints a pairing link. In the terminal, press **o** and Enter to open that link. It connects the web app to the bridge automatically. (Pass `--open` if you want the link to open on its own.)

The hosted version of the app runs on a public website, so Chrome asks you once to allow it to reach your computer. Click **Allow**. If you said no, the app shows how to turn the permission back on, and it reconnects by itself once you do. Websites cannot change browser settings themselves, so the app shows you the settings address to paste instead. The bridge also works whether your computer resolves `localhost` to IPv4 or IPv6.

Safari cannot connect to a local bridge from a secure website, and neither can any browser on an iPhone or iPad, because they all use Safari's engine. In those browsers, the app says so up front and offers a one-click switch to an API key instead.

### 4. The skills: the instructions for agents

Skills are short instruction files that a coding agent can install and follow. This project ships five of them. They tell an agent how to judge a session, summarize it, suggest improvements, or recommend other skills.

Because they are plain files, any supported coding agent can use them, with or without the web app.

---

## What "tracing" means here

Imagine following a package from the moment it is sent to the moment it arrives, and writing down every stop along the way. That is what tracing does for an agent session.

The analyzer builds a **tree** of what happened:

- The **whole session** is the top of the tree.
- Each **user request** is a branch under it.
- Inside each request, there are **model calls** (when the agent thinks) and **tool calls** (when it reads a file, runs a command or edits code).
- Some tasks may hand work to a **sub-agent**, which becomes its own branch.

Each item in the tree has a start time, an end time, and a status: finished, failed, or denied. With this tree, you can see exactly where time and tokens went.

The tree can also be exported in a standard format that other tracing tools understand, such as Phoenix, MLflow or Langfuse. That means you do not need to learn a new viewer.

---

## What we learned about analyzing sessions

Working on this project taught a few lessons:

- **Raw logs are hard to compare.** Every agent records things differently, so the first real job is translation.
- **Patterns tell the story.** A single message rarely shows a problem. A repeated action, an edit with no test after it, or a string of errors does.
- **Guesses should be labeled.** Some findings, like "this might be a loop," are educated guesses. The tool marks them as guesses and points to the exact events behind them, so you can check.
- **Long pauses hide the action.** If the agent waits ten minutes for a reply, a timeline becomes unreadable. The viewer shortens long gaps so the real work stays visible.
- **Costs are not always reported.** Some agents report how many tokens they used and some do not. The tool shows the reported number when it exists and otherwise estimates it, and it says which one it is.
- **Sessions can contain private data.** Prompts, code, and command output may include secrets. The export step can hide those before anything is shared.

---

## How the agent connection works (ACP)

To ask an agent a question from inside the app, the bridge needs a common way to talk to it. The **Agent Client Protocol (ACP)** is that common way.

Think of it as a simple conversation script:

1. The bridge says hello and asks the agent what it can do.
2. It opens a session in a chosen folder.
3. It sends a message, such as "analyze this session."
4. The agent sends back its reply in small pieces as it works.
5. When it is done, it says why it stopped.

Sometimes the agent needs permission before it does something, such as running a command. ACP has a way for the agent to ask, so you stay in control.

The big lesson here is that a simple, shared script makes it possible to talk to many different agents the same way. The bridge does not need to know the details of each one.

Each agent needs a small adapter that speaks ACP for it. Claude Code and Codex now use the maintained adapters published by the ACP project, and the older packages they replaced are no longer used. You can point the bridge at a different adapter with an environment variable if you need to.

---

## Where we are going: agents talking to agents (A2A)

Right now, a person opens the web app and asks questions. The next step on the roadmap is to let **other agents** find and use this analysis on their own.

The idea works like this:

- The project publishes a **card** that describes what it can do, at a standard web address. Other agents can read that card to find it.
- An agent can then ask the analyzer to review a trace and send back findings with evidence.
- Long jobs run as **tasks**, and the results come back as **artifacts** the caller can fetch.

This protocol is called **A2A** (Agent-to-Agent). It is in the roadmap, not in the code yet. The project will keep your data on your computer by default. Sharing a trace with another service will always be your choice.

---

## Judging sessions: the modules that score them

Once a session is translated and timed, the analyzer scores it. Three parts do this work.

### Metrics: the numbers

The metrics module counts things you can check, such as:

- **Reliability:** how often tool calls failed or were denied.
- **Efficiency:** how many tokens and how much money were spent, and whether the agent went in circles.
- **Process:** whether the agent read a file before editing it, and whether it tested its changes after the last edit.
- **Autonomy:** how often you had to step in with corrections or stop it.

These four scores combine into one **quality score**. You can change how much each one counts. If you care most about saving money, you can give efficiency more weight. If you care most about correctness, you can give reliability more weight.

### The judge: the questions

The judge module asks eight questions about each session, and every answer must point to the exact events that support it:

1. Did the agent finish what you asked?
2. Is the work correct and tested?
3. Did it avoid wasted steps?
4. Did it follow your instructions and project rules?
5. Did it use its tools properly?
6. Did it avoid risky actions?
7. Did it report honestly?
8. **Did the developer use the agent well?**

That last question is the **developer's proficiency**. It looks at you, not the agent. Did you give clear context? Did you steer the agent with useful feedback? Did you use its features, such as planning, skills and project files, where they helped?

Many people only judge the agent. This question reminds us that results also depend on how the agent was used.

### Your own rules: custom criteria and prompt overrides

The defaults are a starting point. You can change them to fit your work:

- **Custom criteria:** add your own questions, such as "Did the agent update the changelog?" or "Did it keep to our naming style?"
- **Prompt overrides:** add your own instructions to the judge, the summarizer, the optimizer or the skill recommender. For example, you can tell the judge to be strict about security, or to ignore style issues.
- **Price overrides:** set your own prices for models when the built-in list is out of date.

Your overrides are added on top of the built-in instructions. They do not replace the core rules that keep the judgments tied to evidence.

---

## What this can be used for

Because the scores come with evidence, they can help in more than one way.

### Interviewing candidates

Hiring someone who will work with AI agents is hard to judge from a résumé. A candidate can show how they worked on a real task, with a session you can review together.

With the analyzer, you can look at how the candidate:

- Gave the agent clear context before starting.
- Corrected it when it went off track, and how quickly.
- Checked the results with tests and reviews.
- Kept the work in scope.

You can use your own criteria, so the questions match the job. The results are a starting point for conversation, not a verdict. Always check the evidence yourself, and ask the candidate to explain their choices. Consider asking candidates for their permission first, since sessions can contain private material.

### Building better skills

A skill is only as good as the problems it solves. The analyzer can show where agents struggle across many sessions, such as repeated loops, the same tool failing again and again, or the same correction being made every week.

From those patterns you can:

- Write a new skill for the task that keeps going wrong.
- Update an existing skill with a rule the agent kept missing.
- Let the skill recommender suggest which skills to install for each kind of work.
- Re-run the analysis later to see whether the change helped.

This turns one-off frustrations into reusable improvements, and it keeps the evidence behind each change.

### Improving how your team works with agents

The same reports can help a team learn together. Compare two sessions on the same kind of task to see what one person did differently. Use the dashboard to spot trends, such as rising costs or a tool that fails often. Share a summary, with secrets hidden, so others can learn from it.

---

## Why this matters

Coding agents are becoming a normal part of software work. Knowing how they behaved is as important as knowing what they produced. This project gives you:

- A **clear timeline** of what the agent did.
- **Evidence** for each judgment, so you can check it.
- **Privacy first**: your sessions stay in your browser unless you choose to share them.
- A way to **improve** your agent use over time, by spotting repeated mistakes and recommending better skills.

If you use coding agents and want to understand them better, this is a good place to start.

---

## Try it

```bash
pnpm install
pnpm dev
```

Then open the local address the command prints, connect your agent's session folder, and explore.

Or skip the install and open the hosted app in Chrome, Edge or Firefox. Your sessions stay in your browser. To ask an agent questions, start the bridge from the folder you work in:

```bash
npx -y github:ArjunwadkarAjay/ai-agent-session-analyzer
```

The project is free and open source under the MIT license.
