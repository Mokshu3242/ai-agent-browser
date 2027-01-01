# AI Agent Browser

[![Tests](https://github.com/Mokshu3242/ai-agent-browser/actions/workflows/test.yml/badge.svg)](https://github.com/Mokshu3242/ai-agent-browser/actions/workflows/test.yml) [![Licence: MIT](https://img.shields.io/badge/licence-MIT-8b5cf6)](LICENSE)

A desktop browser with AI agents built in. Talk to it or type, and it can read pages, open tabs, fill in forms, and help you look for a job. The AI runs on your own laptop through [Ollama](https://ollama.com). Before anything is sent, it asks you.

![A task from start to report, with the agent asking before it sends a form](docs/demo.gif)

*This is the example task in the app. The sites in it are made up.*

> **This is a preview.** It is made and tested on Windows 11. It has bugs, so please don't use it for banking or anything else you can't undo. Read [what it can't promise](#what-it-cant-promise) first.

- [What it does](#what-it-does)
- [Set it up](#set-it-up)
- [Build it yourself](#build-it-yourself)
- [First steps in the app](#first-steps-in-the-app)
- [Look for a job](#look-for-a-job)
- [What leaves your laptop](#what-leaves-your-laptop)
- [What it can't promise](#what-it-cant-promise)
- [When something doesn't work](#when-something-doesnt-work)
- [Change the code](#change-the-code)

## What it does

- **Browse.** Tabs, bookmarks, history, find on page, downloads and site permissions.
- **Chat.** Say "close this tab" or "open YouTube", or just ask a question. It can talk back.
- **Ask.** Get an answer about the page you have open.
- **Do.** Give it a task. It plans the steps, does them in front of you, and stops when it needs your OK.
- **Agents.** You decide what they may do: allow, ask me, or never. Some rules can't be made looser.
- **Jobs.** It finds openings, compares them with your résumé, makes a version for each job, and fills in the form.
- **Memory and skills.** It remembers what you tell it. You can read, change and delete all of it.

![The rules for each agent](docs/agents.png)

## Set it up

### The quick way, on Windows

1. Install [Ollama](https://ollama.com/download) and start it.
2. Download the zip from the [newest release](https://github.com/Mokshu3242/ai-agent-browser/releases/latest).
3. Right-click it, pick **Extract All**, and open `AI Agent Browser.exe` in the new folder.
4. Go to **Settings, Models and privacy** and download the model it offers.

Windows may say that it doesn't know this app, because it isn't signed. If you don't want to trust a file like that, build it yourself. That takes three commands, and the steps are below.

To update, close the browser and put the folder of the new version in place of the old one. Your logins and settings stay.

## Build it yourself

### What you need

| | |
| --- | --- |
| System | Windows 10 or 11. On macOS and Linux only the developer version can run, and nobody has tested it well. |
| [Node.js](https://nodejs.org) | 22.12 or newer |
| [Git](https://git-scm.com/downloads) | Any recent version |
| [Ollama](https://ollama.com/download) | The newest version |
| Graphics card | 8 GB of its own memory is a good start. Less also works with a smaller model, but slower. |
| Disk | About 2 GB for the app and its tools, and 5 to 10 GB for a model |

### 1. Get the code

Open a terminal (on Windows: Start, type `cmd`, press Enter) and run:

```
git clone https://github.com/Mokshu3242/ai-agent-browser.git
cd ai-agent-browser
```

### 2. Install the parts it needs

```
npm run setup
```

### 3. Install the browser

```
npm run install-app
```

This builds the app, puts it in `%LOCALAPPDATA%\Programs\AI Agent Browser`, adds it to the Start menu and opens it. You don't need to be an administrator.

Want to try it without installing? Run `npm run dev`. That is also the way on macOS and Linux.

### 4. Get a model

Start Ollama. Then open **Settings, Models and privacy** in the browser. It offers a model that fits most laptops, with a button to download it. You can also search Hugging Face there, or use any model you already have in Ollama.

That's all. You don't need an account or an API key.

### Update, go back or remove

| You want to | Do this |
| --- | --- |
| Update | Close the browser. Run `git pull`, `npm run setup` and `npm run install-app`. Your logins and settings stay. |
| Get the last version back | Close the browser and run `npm run go-back`. |
| Remove the app | Close it. Delete `AI Agent Browser` and `AI Agent Browser.old` in `%LOCALAPPDATA%\Programs`, and its entry in the Start menu. |
| Delete your data too | Delete `%APPDATA%\ai-browser`. This can't be undone. |

`install-app` also saves a copy of the code in `AI Agent Browser backup` in your user folder, and keeps the last five.

## First steps in the app

1. Open a page, then the side panel. **Ask** answers questions about it, and **Do** works on it.
2. Try "What does this page say about prices?" and then "Open the contact page".
3. Look at **Agents** and set what they may do.
4. To talk, click the logo. Double-click it to open the chat.

| Keys | |
| --- | --- |
| Ctrl + Space | Tell the agent something, from any page |
| Ctrl + Shift + Space | The same, by voice |
| Esc, twice | Stop the agent |
| Ctrl + T, W, Shift + T | New tab, close tab, open the last one again |
| Ctrl + L, F, D, H | Address bar, find, bookmark, history |

### Cloud models, if you want them

Bigger models can do harder tasks. In **Settings** you can add your own key for Claude, ChatGPT, Gemini, Groq, OpenRouter, Cloudflare or Hugging Face. Cloud is off until you turn it on, and the app shows which company gets your page. Keys are saved encrypted by your system. You pay that company, if it costs anything.

Voice needs a service that turns speech into text, so it uses one of those keys too.

## Look for a job

![A résumé made for one job](docs/jobs.png)

*The person and the company in this picture are made up.*

1. Open **Jobs, About you**. Add your résumés. If you wrote one in Overleaf, paste the code, so the app can keep your layout.
2. Say what you look for: titles, places, and whether you need a visa.
3. Press **Find jobs**. It reads public job lists. You can also press **Search Google for me**, or open a posting yourself and press **Save this job**.
4. Open a job to see how well it fits and what is missing.
5. Let it make a résumé for that job. It picks true lines from your own résumés and database, and shows every change with an Undo.
6. Press **Fill in the application**. You check the form, and nothing is sent without your yes.

Read the résumé before you send it. A small model can still word something badly.

The app doesn't open LinkedIn or Indeed by itself, because those sites don't allow that. You can browse them like in any other browser.

## What leaves your laptop

There is no server behind this app, no account, and no tracking.

| What | Where it goes |
| --- | --- |
| Pages and questions | To Ollama on your laptop. To a cloud company only after you turned that on. |
| Your résumé and job details | Only to models on your laptop. And to a job form, after your yes. |
| Your voice | To the speech service you picked, after you said yes to it |
| Job searches | To public job lists: Greenhouse, Lever, Ashby, SmartRecruiters, Workable, Gem, Remotive, Remote OK, Arbeitnow, Jobicy and Himalayas |
| Google search | One search, each time you press the button |
| Model search and downloads | To Hugging Face and Ollama |
| Check for a safer Electron | To the npm registry. It sends nothing about you. |
| GitHub projects | To GitHub, if you ask it to read yours |

Your data is in `%APPDATA%\ai-browser`. API keys and résumés in it are encrypted by Windows. Website logins are too, unless Windows blocks that. The installer tells you if it does.

## What it can't promise

- **A page can try to trick the agent.** Text on a page can look like an order. The app treats it as plain text, and fixed code, not the model, decides what needs your OK. This makes it harder, but it isn't solved. Stay near it, and read what you approve.
- **Small models make mistakes.** Check important answers on the page itself.
- **Long tasks can fail.** Short and clear ones work best.
- **It won't get past** logins, CAPTCHAs or paywalls for you. It never types passwords or card details.
- **Websites have rules.** You are responsible for using the app in a way each site allows.

Found a security problem? Please read [SECURITY.md](SECURITY.md).

## When something doesn't work

| Problem | Try this |
| --- | --- |
| "Close the browser first" | Close every window of the browser and run the command again. |
| No model is found | Start Ollama. Open `http://127.0.0.1:11434`, which should say that it is running. |
| A Hugging Face download fails | Update Ollama. Some versions have a fault there. |
| Answers are very slow | The model may be too big for your graphics card. Pick a smaller one in Settings. |
| `npm run setup` fails | Check `node -v`. It has to be 22.12 or newer. |
| Port 5173 is in use | Another developer server is running. Stop it, then run `npm run dev` again. |
| The new version is broken | `npm run go-back` |

Still stuck? [Open an issue](https://github.com/Mokshu3242/ai-agent-browser/issues). Leave out your résumé, keys and private pages.

## Change the code

```
npm run dev          the app, with your changes shown right away
npm test             the quick tests
npm run test:pages   tests on real pages in Electron
npm run lint         the style check
npm run test-site    a small website to try the agent on, at localhost:4000
npm run pack         makes the folder for a release, on Windows
npm run score        gives the agent small tasks and counts how many it gets right
```

| Folder | What is in it |
| --- | --- |
| `apps/desktop/electron` | The browser itself: tabs, agents, models, jobs and files |
| `apps/desktop/electron/policy.cjs` | Decides what is allowed, what asks, and what never happens |
| `apps/desktop/renderer` | The screens, in React and TypeScript |
| `scripts` | Install, back up and go back |
| `tests` | The tests and the test site |

If you like the project, a star helps other people find it.

Want to help? Start with [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

[MIT](LICENSE). Fonts and other parts are listed in [THIRD-PARTY.md](THIRD-PARTY.md).
