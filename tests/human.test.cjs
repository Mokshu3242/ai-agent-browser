// Checks that what is written for the person sounds like them, and that their own lines pass.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { fillApplication } = require("../apps/desktop/electron/apply.cjs");
const { fromElsewhere, mendLetter, ownLines, plain, soundsUnlike, stiffIn, voiceOf, wrongWith } = require("../apps/desktop/electron/human.cjs");
const { createJobs } = require("../apps/desktop/electron/jobs.cjs");
const { stiffIn: fromTailor, tailor } = require("../apps/desktop/electron/tailor.cjs");

/** Lines the way students and new grads write them, not all of them pretty. */
const RESUME_LINES = `Built a REST API in FastAPI that serves 3 fine-tuned BERT models to a React frontend
Trained a ResNet-50 on 42k chest X-rays and reached 0.91 AUC on the held-out set
Wrote unit and integration tests with pytest, raising coverage from 48% to 83%
Reduced p95 latency from 900 ms to 210 ms by caching embeddings in Redis
Led a team of 4 students to build a campus ride-sharing app used by 300 people
Set up CI/CD with GitHub Actions, Docker, and AWS ECS
Implemented dynamic programming and graph algorithms for a route planner in C++
Raised GPU utilization from 35% to 80% by batching requests
Graded homework and held weekly office hours for 120 students in Data Structures
Fixed 30+ bugs in an open-source Kubernetes operator
Built a test harness that replays production traffic against new builds
Migrated 14 cron jobs to Airflow, cutting failed runs by 60%
Scraped 2.1M product reviews and stored them in PostgreSQL
Designed a schema for orders, payments and refunds
Worked with two designers to rebuild the onboarding screens in React Native
Deployed a RAG chatbot over 5,000 PDF pages with LangChain and FAISS
Compared XGBoost, random forests, and logistic regression for churn prediction
Presented results to the operations team every two weeks
Improved F1 from 0.72 to 0.81 by relabeling 3,000 noisy samples
Automated weekly sales reports with Python and SQL, saving the team about 6 hours a week
Won 2nd place of 60 teams at a university hackathon with a sign language translator
Used Terraform to manage staging and production on AWS
Developed a Chrome extension that summarizes long articles on the device
Ported a MATLAB signal processing pipeline to NumPy, making it 12x faster
Wrote a tokenizer and a small transformer from scratch in PyTorch to learn how they work
Maintained the lab's Linux servers and user accounts
Created dashboards in Tableau for store managers
Helped onboard 3 new interns and wrote the setup guide
Tuned Postgres indexes, improving the slowest query from 8 s to 300 ms
Added role-based access control so admins can no longer edit audit logs
Collected and cleaned survey data from 1,200 participants
Built an LSTM model to predict bus delays from GPS traces
Published a paper on few-shot text classification at a NeurIPS workshop
Integrated Stripe payments and webhooks into a Django store
Handled customer tickets and passed the hard ones to engineering
Simulated a 5-stage pipelined CPU in Verilog
Moved the front end from JavaScript to TypeScript, catching 40 type errors on the way
Processed 1TB of logs a day with Spark on EMR
Co-authored a tool for annotating medical images, now used by 3 labs
Ran A/B tests on email subject lines
Wrote a parser for LaTeX resumes in plain JavaScript
Taught Python basics to high school students on Saturdays
Built real-time object detection on a Jetson Nano with YOLOv5 at 22 FPS
Managed inventory and closing at a coffee shop while studying full time
Profiled the training loop and found that data loading took 70% of the time
Designed and developed a full-stack budgeting app with Next.js, Prisma, and Supabase
Quantized Llama 3 8B to 4 bits and served it with vLLM
Collaborated with the backend team to document 25 endpoints in OpenAPI
Replaced a manual spreadsheet process with a small Flask app
Analyzed 10 years of weather data to forecast solar output, beating the baseline by 14%
Developed microservices in Go and gRPC for order tracking
Beat the state-of-the-art baseline on two of five datasets
Created an iOS app in SwiftUI with 1,500 downloads
Responsible for weekly backups and restoring files when asked
Built data pipelines in Python, enabling analysts to query fresh data every hour
Implemented OAuth login, password reset, and email verification
Extracted features from accelerometer data to detect falls in older adults
Optimized image loading, improving page speed on mobile
Studied how prompt length affects accuracy in small language models
Organized a reading group on reinforcement learning with 15 regular members`.split("\n");

const LETTER_LINES = `I'm applying for the machine learning engineer role at Acme.
Last summer I built a search service for 200,000 support tickets at a small startup.
The part I'd most like to talk about is how we measured it.
We started with keyword search, and it failed on typos and short questions.
I added embeddings, compared three models on 500 labeled queries, and kept the cheapest one that worked.
Your posting asks for Kubernetes, which I have only used in class.
I have used Docker and AWS ECS at work, though.
In my last internship, I wrote most of the data loading code.
I graduate in May 2026 and can start in June.
My thesis is about detecting errors in medical notes.
It taught me to look at the data before I touch the model.
I also run a small open-source project that converts LaTeX tables to CSV.
About 40 people use it, and I answer their issues myself.
I don't have five years of experience, but I have shipped two products from start to finish.
Your team works on speech, and my last two projects were about audio.
One was a keyword spotter that runs on a microcontroller.
The other one cleans up recorded lectures.
I read your engineering blog post about batching, and I ran into the same problem in my own project.
We solved it with a queue and a 20 ms timeout.
I work mostly in Python, with some C++ when speed matters.
At school I was a teaching assistant for two semesters.
I explained recursion to about a hundred people, so I got decent at explaining things.
I'd be happy to walk you through the code.
You can see it at github.com/samcarter.
I live in Boston and can come to the office any day.
Thank you for reading this.
I look forward to hearing from you.
Before college I repaired phones for two years, which is where I learned to debug.
The job says you need someone who can work with doctors. I did that for a year in the hospital lab.
Best, Sam Carter`.split("\n");

/** What models like to write. */
const TYPICAL = `Leveraged cutting-edge machine learning techniques to drive impactful results
Spearheaded the development of a scalable platform, enhancing user engagement
Utilized Python to streamline data workflows, ensuring efficiency and accuracy
Designed a seamless user experience, fostering collaboration across teams
Developed a robust and scalable backend, improving overall system performance and reliability
Built data pipelines, enabling data-driven decision-making across the organization
Orchestrated cross-functional initiatives to deliver innovative solutions
Harnessed the power of deep learning to unlock valuable insights
Played a pivotal role in the success of the project
Engineered a comprehensive testing framework, significantly enhancing code quality
Architected a holistic solution that elevated the customer experience
Demonstrated strong problem-solving skills and a commitment to excellence
Built a React app — a modern solution for modern teams
Implemented not only the backend but also the user interface of the store
Optimized models for scalability, reliability, and performance
Contributed to a fast-paced environment with a focus on continuous improvement
Delivered high-quality software solutions that exceeded expectations
Showcased the ability to adapt to dynamic environments
Championed best practices, driving efficiency and innovation
Results-driven engineer with a proven track record of success
I am thrilled to apply for the Machine Learning Engineer position at Acme.
I am excited about the opportunity to contribute to your innovative team.
I am writing to express my strong interest in the Software Engineer role.
As a passionate developer, I thrive in fast-paced environments.
Your commitment to innovation resonates deeply with me.
My background aligns perfectly with the requirements of this role.
I am confident that my skills and experience make me an ideal candidate.
I would welcome the opportunity to discuss how my skills can contribute to your team's success.
In today's rapidly evolving technological landscape, AI is more important than ever.
This experience honed my skills in problem-solving, communication, and teamwork.
I have always been fascinated by the intersection of technology and people.
I am eager to bring my unique blend of technical expertise and creativity to Acme.
Throughout my academic journey, I have developed a deep understanding of machine learning.
I am particularly drawn to Acme because of its mission to make a difference.
Moreover, my internship equipped me with the tools to tackle complex challenges.
It's not just about writing code, it's about solving real problems.
I am deeply impressed by Acme's reputation as an industry leader.
This role is the perfect opportunity for me to grow and make a meaningful impact.
I possess excellent communication skills and a strong work ethic.
My passion for technology drives me to constantly learn and improve.
I believe my experience would be a valuable asset to your team.
Furthermore, I am adept at collaborating with cross-functional teams.
I look forward to the possibility of contributing to your continued success.
I am honored to be considered for this position.
I love building products that delight users.
The project stands as a testament to my dedication and hard work.
With a strong foundation in computer science, I am well-equipped to excel in this role.
I bring a wealth of experience in developing scalable solutions.
Acme's groundbreaking work in AI is truly inspiring.
I am committed to delivering high-quality results and exceeding expectations.
I pride myself on my attention to detail and ability to learn quickly.
Dear [Hiring Manager], I am applying for the role at [Company Name].
Working on this project underscored the importance of collaboration and adaptability.
I delved into the intricacies of natural language processing.
My diverse skill set allows me to navigate complex problems with ease.
I seamlessly integrated the models into production, highlighting my versatility.
This invaluable experience taught me the importance of teamwork, dedication, and perseverance.
I would be a great fit for your team because I am a quick learner and a team player.
Acme is at the forefront of innovation, and I want to be part of that journey.
I am a highly motivated and detail-oriented computer science graduate.`.split("\n");

/** All but one, so that a line can't excuse itself. */
const others = (list, index) => list.filter((_, other) => other !== index);

test("normal résumé lines pass", () => {
  assert.equal(RESUME_LINES.length, 60);
  const bad = RESUME_LINES.flatMap((line, index) => [soundsUnlike(line, others(RESUME_LINES, index)), soundsUnlike(line, RESUME_LINES.slice(0, 3).filter((own) => own !== line))].filter((why) => why.length > 0).map((why) => `${line}: ${why}`));
  assert.deepEqual(bad, []);
});

test("normal sentences of a letter pass, next to a résumé alone too", () => {
  assert.equal(LETTER_LINES.length, 30);
  const bad = LETTER_LINES.flatMap((line, index) => [soundsUnlike(line, others(LETTER_LINES, index)), soundsUnlike(line, RESUME_LINES)].filter((why) => why.length > 0).map((why) => `${line}: ${why}`));
  assert.deepEqual(bad, []);
  assert.deepEqual(soundsUnlike(LETTER_LINES.join(" "), RESUME_LINES), []);
});

test("typical lines of a model don't", () => {
  assert.equal(TYPICAL.length, 60);
  assert.deepEqual(TYPICAL.filter((line) => soundsUnlike(line, [...RESUME_LINES, ...LETTER_LINES]).length === 0), []);
});

test("what the person does themselves is never held against them", () => {
  const own = ["Leveraged Spark — and patience — to clean 4 TB of logs", "Built tools, improving efficiency", "Wrote docs for the team!", "I love small tools and I am excited by compilers."];
  for (const line of own) assert.deepEqual(soundsUnlike(line, own), []);
  assert.deepEqual(stiffIn("Leveraging Spark for logs", own[0]), []);
  assert.deepEqual(soundsUnlike("I love tools", own), []);
  assert.ok(soundsUnlike("I love tools", RESUME_LINES).length > 0);
  assert.equal(fromTailor, stiffIn);
});

test("it sees habits over several sentences", () => {
  const why = (text, own = RESUME_LINES) => soundsUnlike(text, own).join(" | ");
  assert.match(why("I have used Python for this. I have used Docker for that. I have used Go for the rest."), /Three sentences in a row/);
  assert.match(why(`It has ${"one more word and ".repeat(9)}then it ends.`), /One sentence has/);
  assert.match(why("I built the server in Python for the class. I wrote the tests in Python for the class. We moved the data to Postgres for the class. They showed the results to people in the class. She fixed the last bugs in time for the class."), /same length/);
  assert.match(why("It sorts, filters, and prints. It reads, parses, and saves. It is small, quick, and simple."), /in threes/);
  assert.match(why("It is done. I am sure it is fine. I would do it again and I am not sorry.", ["I'm from Boston and I don't mind snow.", "I've used Go, but I can't say I'm an expert."]), /I'm/);
  assert.match(soundsUnlike("I built a parser in Go", RESUME_LINES, { isLine: true }).join(), /says "I"/);
});

test("small repairs change no words and leave nothing hidden", () => {
  assert.equal(plain("\u201cHi\u201d  there \u2014 it\u2019s\u200b me\u2026"), "\"Hi\" there, it's me...");
  assert.equal(plain("May 2023 \u2013 Present, 2021\u20132023"), "May 2023 - Present, 2021-2023");
  assert.equal(plain("Dear team,\n\nI use C++ , .NET and a .env file .\n\nSam"), "Dear team,\n\nI use C++, .NET and a .env file.\n\nSam");
  assert.equal(plain("Built it \u2014 fast", "Mine \u2014 always"), "Built it \u2014 fast");
  for (const line of [...RESUME_LINES, ...LETTER_LINES]) assert.equal(plain(line), line);
});

test("numbers and names from nowhere are found, and tools of the job aren't claimed", () => {
  const from = { known: RESUME_LINES.join("\n"), around: "You need 5 years of Kafka. We use Scala.", named: "Sam Carter\nAcme" };
  assert.deepEqual(fromElsewhere("I used Kafka for 5 years at Globex.", from), ["5", "Kafka", "Globex"].filter((word) => word !== "5"));
  assert.deepEqual(fromElsewhere("Your team uses Kafka, and I haven't used it yet.", from), []);
  assert.deepEqual(fromElsewhere("I built a REST API in FastAPI at Acme. In May I start.\nSam Carter", from), []);
  assert.deepEqual(fromElsewhere("I led 41 people.", from), ["41"]);
  assert.deepEqual(fromElsewhere("Sehr geehrte Damen und Herren, ich habe an der Schule einen Dienst mit Python gebaut und die Daten geladen.", from), []);
});

test("the voice is described from what is there", () => {
  assert.match(voiceOf([...RESUME_LINES, ...LETTER_LINES]), /about \d+ words\. They often start with Built, Wrote.*I'm.*no long dashes/);
  assert.equal(voiceOf(["Built it"]), "");
  assert.deepEqual(ownLines("Sam Carter\nsam@example.com | Boston\nSkills: Python, Go, C++, SQL, Docker\n\u2022 Built a service in Go that sorts mail for\nthe whole campus\n\u2022 Wrote its tests and its docs"), ["Built a service in Go that sorts mail for the whole campus", "Wrote its tests and its docs"]);
});

test("a letter keeps its good part, or becomes their own lines", () => {
  const from = { own: RESUME_LINES, known: RESUME_LINES.join("\n"), title: "ML Engineer", company: "Acme", name: "Sam Carter", named: "ML Engineer Acme Sam Carter", lines: RESUME_LINES };
  const good = "I'm applying for the ML Engineer role at Acme. Last year I trained a ResNet-50 on 42k chest X-rays, and it reached 0.91 AUC on data it had never seen. I also built a REST API in FastAPI that serves three models to a React frontend. Your team puts models in front of doctors, so that is close to what I did.";
  const mended = mendLetter(`Dear hiring team,\n\nI am thrilled to apply. This is a dream. ${good}\n\nBest,\n[Your Name]`, from);
  assert.equal(mended, `Dear hiring team,\n\n${good}\n\nBest,\n\nSam Carter`);
  const own = mendLetter("Dear hiring team, I am thrilled to leverage my passion.", from);
  assert.match(own, /- Built a REST API in FastAPI/);
  assert.deepEqual(wrongWith(own, from), []);
});

/** A stand-in for the model that gives one answer after the other, and keeps what it was asked. */
function script(...answers) {
  const asked = [];
  const chat = async ({ messages }) => {
    asked.push(messages.at(-1).content);
    const next = answers[Math.min(asked.length, answers.length) - 1];
    if (next instanceof Error) throw next;
    return JSON.stringify(next);
  };
  return { asked, chat };
}

const TEX = String.raw`\documentclass{article}
\newcommand{\resumeItem}[1]{\item\small{{#1}}}
\newcommand{\resumeSubheading}[4]{\item \textbf{#1} & #2 \\ \textit{#3} & #4}
\begin{document}
\section{Experience}
\begin{itemize}
\resumeSubheading{ML Intern}{2025}{Northwind}{Boston}
\begin{itemize}
\resumeItem{Built a search service in Python over 12,000 papers for the research team}
\resumeItem{Compared three language models on 500 labeled tickets and shipped the best one}
\end{itemize}
\end{itemize}
\end{document}`;
const JOB = { title: "ML Engineer", company: "Acme", text: "Python search service. Language models for tickets." };

test("a reworded line gets one more try with the reasons, then their own line stays", async () => {
  const id = "b1";
  const bad = { lines: [{ id, text: "Leveraged Python to build a search service over 12,000 papers for the research team" }] };
  const good = { lines: [{ id, text: "Built a Python search service over 12,000 papers for the research team" }] };
  const first = script(bad, good);
  const fixed = await tailor({ tex: TEX, known: TEX, job: JOB, chat: first.chat });
  assert.equal(first.asked.length, 2);
  assert.match(first.asked[1], /leveraged/);
  assert.match(fixed.tex, /Built a Python search service/);
  assert.deepEqual(fixed.refused, []);
  for (const next of [bad, new Error("gone")]) {
    const second = script(bad, next);
    const kept = await tailor({ tex: TEX, known: TEX, job: JOB, chat: second.chat });
    assert.equal(second.asked.length, 2);
    assert.match(kept.tex, /Built a search service in Python/);
    assert.match(kept.refused[0].why, /didn't sound like you/);
  }
});

/** Runs one application on a form with one long question. Returns what the person was asked. */
async function askLong(label, chat, most = 0) {
  const questions = ["First name", "Email", label].map((name, index) => ({ key: `q${index}`, label: name, kind: index === 2 ? "long" : "text", options: [], value: index === 2 ? "" : "x", required: true, hint: "", most: index === 2 ? most : 0 }));
  const asked = [];
  await fillApplication({
    form: { url: () => "https://jobs.example.com/1", read: async () => questions, state: async () => ({ alerts: [] }), ways: async () => ({ apply: [], next: [], send: [] }), type: async (key, value) => (questions.find((question) => question.key === key).value = value) },
    page: { url: () => "https://jobs.example.com/1", settle: async () => {}, open: async () => true },
    policy: { open: () => ({ verdict: "allow" }), type: () => ({ verdict: "allow" }), allowSite() {}, allowTyping() {} },
    job: { ...JOB, id: "1", url: "https://jobs.example.com/1" },
    person: { about: {}, saved: [], resume: RESUME_LINES.join("\n") },
    file: null,
    askPerson: async (question) => (asked.push(question), ""),
    confirm: async () => true,
    chat,
    remember: async () => null,
    onEvent: () => {},
    signal: new AbortController().signal,
  });
  return asked.join("\n");
}

test("a written answer gets one more try, then starts from their own line, or from nothing", async () => {
  const proof = RESUME_LINES[0];
  const bad = { answers: [{ n: 1, answer: "I am passionate about leveraging AI.", proof }] };
  const good = { answers: [{ n: 1, answer: "I built a REST API in FastAPI. It serves 3 BERT models.", proof }] };
  const first = script(bad, good);
  assert.match(await askLong("Describe a project you built", first.chat), /I would write: I built a REST API/);
  assert.match(first.asked[1], /passionate/);
  const again = script(bad);
  assert.ok((await askLong("Describe a project you built", again.chat)).endsWith(`I would write: ${proof}`));
  assert.equal(again.asked.length, 2);
  assert.doesNotMatch(await askLong("Why do you want to work here?", script(bad).chat), /I would write/);
  assert.match(await askLong("Describe a project you built", script(good, { answers: [{ n: 1, answer: "I built a REST API.", proof }] }).chat, 30), /I would write: I built a REST API\.$/);
});

test("a cover letter gets one more try, then is made of what they wrote", async () => {
  const write = async (chat) => {
    const jobs = createJobs({
      file: path.join(fs.mkdtempSync(path.join(os.tmpdir(), "human-")), "jobs.json"),
      lock: async (text) => text,
      unlock: async (text) => text,
      fetch: async () => Response.json({ jobs: [{ id: 1, title: "ML Engineer", location: { name: "Boston, MA" }, absolute_url: "https://boards.greenhouse.io/acme/jobs/1", content: "Python, Kafka", first_published: new Date().toISOString() }] }),
      chat,
    });
    for (const company of (await jobs.get()).companies) await jobs.removeCompany(company);
    await jobs.addSource("https://boards.greenhouse.io/acme/jobs/1");
    await jobs.addResume({ name: "Mine", text: `Sam Carter\nsam@example.com\n${RESUME_LINES.join("\n")}` });
    await jobs.setAbout({ wishes: { titles: "ML engineer", remote: false } });
    await jobs.look();
    await jobs.write((await jobs.get()).found[0].id);
    return (await jobs.get()).tracked[0];
  };
  const bad = { letter: "Dear hiring team,\n\nI am thrilled to apply. I led 400 people with Kafka.", points: ["Led 400 people", RESUME_LINES[2]] };
  const good = { letter: `Dear hiring team,\n\n${LETTER_LINES[25]}\n\nSam Carter`, points: [] };
  const first = script(bad, good);
  assert.equal((await write(first.chat)).letter, good.letter);
  assert.match(first.asked[1], /thrilled/);
  assert.match(first.asked[1], /400/);
  const { letter, tips, check } = await write(script(bad, new Error("gone")).chat);
  assert.doesNotMatch(letter, /400|Kafka|thrilled/);
  assert.match(letter, /^- (?:Built|Wrote|Led|Trained|[A-Z][a-z]+ed) /m);
  assert.match(letter, /Sam Carter$/);
  assert.deepEqual([tips, check], [[RESUME_LINES[2]], []]);
});
