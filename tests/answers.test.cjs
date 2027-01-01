// What the job helper answers by itself, and what it leaves to the person. The questions are
// worded the way Greenhouse, Lever, Ashby, Workday and SmartRecruiters forms word them.
const assert = require("node:assert/strict");
const test = require("node:test");
const { answerFor, keyOf, pickOption, readAbout, remember, whoAnswers } = require("../apps/desktop/electron/answers.cjs");

const TODAY = new Date(2027, 0, 15);
/** A student on a visa. */
const SAM = {
  name: "Sam Carter", email: "sam@example.com", phone: "555-010-4477", address: "12 Elm Street", city: "Boston", state: "Massachusetts", zip: "02115", country: "United States",
  linkedin: "linkedin.com/in/samcarter", github: "github.com/samcarter", website: "samcarter.example.com",
  authorized: "Yes", sponsorship: "Yes", visa: "F-1 OPT", start: "June 2027", pay: "$120,000", relocate: "Yes", onsite: "Yes", heard: "LinkedIn", adult: "Yes",
  degree: "Master's degree", school: "Northeastern University", major: "Computer Science", graduation: "May 2027", gpa: "3.8/4.0", company: "Northwind", title: "ML Intern", years: "2", pronouns: "they/them",
};
/** Someone who may work here for good. */
const ALEX = { ...SAM, sponsorship: "No", visa: "U.S. citizen", relocate: "No", onsite: "No", graduation: "May 2025" };
const YN = ["Yes", "No"];
const DEGREES = ["High School", "Associate's Degree", "Bachelor's Degree", "Master's Degree", "Doctor of Philosophy (Ph.D.)"];
const STATUS = ["U.S. Citizen", "Green Card holder", "F-1 (CPT)", "F-1 (OPT)", "F-1 STEM OPT", "H-1B", "Other"];

/**
 * [question, kind, choices, what Sam gets, what Alex gets if that is something else]
 * "@model", "@person", "@personal" and "@promise" mean that nothing is filled in, and who may answer.
 */
const TABLE = [
  // Names
  ["First Name", "text", [], "Sam"],
  ["Legal First Name", "text", [], "Sam"],
  ["Given Name(s)", "text", [], "Sam"],
  ["Preferred First Name", "text", [], "Sam"],
  ["What is your preferred name?", "text", [], "Sam"],
  ["Preferred name (if different from legal name)", "text", [], "@person"],
  ["Do you have a preferred name?", "choice", YN, "@person"],
  ["Last Name", "text", [], "Carter"],
  ["Family Name / Surname", "text", [], "Carter"],
  ["Middle Name", "text", [], "@person"],
  ["Name", "text", [], "Sam Carter"],
  ["Full legal name", "text", [], "Sam Carter"],
  ["Full Name (First and Last)", "text", [], "Sam Carter"],
  ["Emergency contact name", "text", [], "@person"],
  ["Name of the employee who referred you", "text", [], "@person"],
  ["What is your current manager's name?", "text", [], "@person"],
  ["Other names you have used", "text", [], "@model"],
  // How to reach them
  ["Email", "email", [], "sam@example.com"],
  ["Email Address", "text", [], "sam@example.com"],
  ["What is the best email address to reach you?", "text", [], "@person"],
  ["Confirm your email", "email", [], "sam@example.com"],
  ["Referrer's email address", "email", [], "@person"],
  ["Would you like to receive emails about future opportunities?", "check", [], "@promise"],
  ["Phone", "tel", [], "555-010-4477"],
  ["Mobile Phone Number", "tel", [], "555-010-4477"],
  ["Phone number (including country code)", "tel", [], "+1 555-010-4477"],
  ["Phone Device Type", "select", ["Home", "Mobile", "Work"], "@person"],
  ["Country Phone Code", "list", [], "@person"],
  ["Phone Extension", "text", [], "@person"],
  ["Can we send you text messages about your application?", "choice", YN, "@person"],
  ["I consent to receive SMS messages", "check", [], "@promise"],
  // Address
  ["Address", "text", [], "12 Elm Street"],
  ["Address Line 1", "text", [], "12 Elm Street"],
  ["Address Line 2", "text", [], "@person"],
  ["Street Address", "text", [], "12 Elm Street"],
  ["Full address (street, city, state, zip)", "text", [], "12 Elm Street, Boston, Massachusetts 02115"],
  ["City", "text", [], "Boston"],
  ["Location (City)", "list", [], "Boston"],
  ["Current location", "text", [], "Boston, Massachusetts"],
  ["Where are you currently based?", "text", [], "Boston, Massachusetts"],
  ["City, State", "text", [], "Boston, Massachusetts"],
  ["What city and state do you currently reside in?", "text", [], "Boston, Massachusetts"],
  ["State", "select", ["CA", "MA", "NY"], "Massachusetts"],
  ["State/Province", "select", ["California", "Massachusetts"], "Massachusetts"],
  ["Which state do you currently live in?", "text", [], "Massachusetts"],
  ["In which U.S. state will you be working?", "text", [], "@person"],
  ["Zip/Postal Code", "text", [], "02115"],
  ["County", "text", [], "@person"],
  ["Country", "select", ["Canada", "United States of America", "United States Minor Outlying Islands"], "United States"],
  ["Country of residence", "text", [], "United States"],
  ["Country of citizenship", "text", [], "@person"],
  ["What is your preferred work location?", "choice", ["New York", "Boston"], "@person"],
  // Links
  ["LinkedIn Profile", "text", [], "linkedin.com/in/samcarter"],
  ["LinkedIn URL", "url", [], "linkedin.com/in/samcarter"],
  ["Please provide a link to your LinkedIn profile", "text", [], "linkedin.com/in/samcarter"],
  ["Do you have a LinkedIn profile?", "choice", YN, "@model"],
  ["GitHub URL", "url", [], "github.com/samcarter"],
  ["GitHub / Portfolio", "text", [], "github.com/samcarter"],
  ["Portfolio URL", "url", [], "samcarter.example.com"],
  ["Personal website", "text", [], "samcarter.example.com"],
  ["Twitter URL", "url", [], "@person"],
  ["What have you built with GitHub Actions?", "long", [], "@model"],
  // Work permission, one way
  ["Are you legally authorized to work in the United States?", "choice", YN, "Yes"],
  ["Are you authorized to work in the U.S.?", "choice", YN, "Yes"],
  ["Are you currently eligible to work in the US?", "choice", YN, "Yes"],
  ["Do you have the legal right to work in the United States?", "choice", YN, "Yes"],
  ["Are you legally authorized to work in the United States for Acme?", "choice", YN, "Yes"],
  ["I am legally authorized to work in the United States", "check", [], "Yes"],
  ["Are you NOT authorized to work in the United States?", "choice", YN, "@person"],
  ["Work authorization", "text", [], "@person"],
  ["Work authorization", "choice", YN, "Yes"],
  ["Are you authorized to work in the United States for any employer?", "choice", YN, "@person"],
  ["Do you have unrestricted authorization to work in the United States?", "choice", YN, "@person"],
  ["Can you provide proof of your right to work in the U.S.?", "choice", YN, "@person"],
  ["Are you legally authorized to work in Canada?", "choice", YN, "@person"],
  ["Do you have the right to work in the UK?", "choice", YN, "@person"],
  ["Are you eligible to work in the EU without a permit?", "choice", YN, "@person"],
  ["Are you legally authorized to work in the country where this job is located?", "choice", YN, "@person"],
  ["Are you authorized to work in Berlin?", "choice", YN, "@person"],
  ["Are you legally authorized to work in the United States?", "select", ["Yes, I am a U.S. citizen or permanent resident", "No, I need sponsorship"], "@person"],
  ["What is your work authorization status?", "text", [], "F-1 OPT", "U.S. citizen"],
  // Sponsorship, the other way
  ["Will you now or in the future require sponsorship for employment visa status (e.g., H-1B visa status)?", "choice", YN, "Yes", "No"],
  ["Do you now, or will you in the future, require immigration sponsorship to work in the United States?", "choice", YN, "Yes", "No"],
  ["Will you require visa sponsorship?", "choice", YN, "Yes", "No"],
  ["Will you now or in the future need sponsorship to obtain or keep your authorization to work in the US?", "choice", YN, "Yes", "No"],
  ["Will Acme need to sponsor you for a work visa, now or in the future?", "choice", YN, "Yes", "No"],
  ["Do you currently require visa sponsorship?", "choice", YN, "@person", "No"],
  ["Will you require sponsorship in the future?", "choice", YN, "Yes", "No"],
  ["I do not require visa sponsorship", "check", [], "@person"],
  ["What type of sponsorship will you need?", "text", [], "@person"],
  ["Do you require sponsorship to work in Germany?", "choice", YN, "@person"],
  ["Visa sponsorship", "text", [], "@person"],
  ["Will you now or in the future require sponsorship?", "select", ["Yes, now", "Yes, in the future", "No"], "@person", "No"],
  // Both in one
  ["Are you authorized to work in the US without sponsorship?", "choice", YN, "No", "Yes"],
  ["Are you legally authorized to work in the U.S. without the need for employer sponsorship, now or in the future?", "choice", YN, "No", "Yes"],
  ["Can you work in the United States without requiring visa sponsorship?", "choice", YN, "No", "Yes"],
  ["Are you currently able to work in the U.S. without sponsorship?", "choice", YN, "@person", "Yes"],
  ["Are you unable to work in the US without sponsorship?", "choice", YN, "@person"],
  ["Are you authorized to work in the UK without sponsorship?", "choice", YN, "@person"],
  ["Are you authorized to work in the US, and will you require sponsorship?", "choice", YN, "@person"],
  ["Are you authorized to work in the US? Will you need sponsorship?", "text", [], "@person"],
  ["Do you require sponsorship, or are you authorized to work in the US?", "choice", YN, "@person"],
  ["We are unable to sponsor visas for this role. Are you authorized to work in the United States?", "choice", YN, "@person", "Yes"],
  ["Are you authorized to work in the US? If you are on a visa, please select No.", "choice", YN, "@person"],
  ["Will you require sponsorship? If yes, please explain.", "text", [], "@person", "No"],
  ["Do you currently require, or will you in the future require, sponsorship?", "choice", YN, "@person"],
  ["Is there anything that would prevent you from working in the US without sponsorship?", "choice", YN, "@person"],
  ["Have you ever required visa sponsorship?", "choice", YN, "@person"],
  ["Has your need for sponsorship ended?", "choice", YN, "@person"],
  ["Are you exempt from visa sponsorship?", "choice", YN, "@person"],
  ["Are you currently residing in the USA and authorized to work?", "choice", YN, "@person"],
  // Which status
  ["What is your current visa status?", "text", [], "F-1 OPT", "U.S. citizen"],
  ["Visa type", "select", STATUS, "F-1 OPT", "U.S. citizen"],
  ["Which visa do you currently hold?", "text", [], "F-1 OPT", "U.S. citizen"],
  ["Are you currently on F-1 OPT?", "choice", YN, "Yes", "No"],
  ["Are you currently on an F-1 visa?", "choice", YN, "Yes", "No"],
  ["Are you on CPT?", "choice", YN, "@person", "No"],
  ["Are you eligible for the STEM OPT extension?", "choice", YN, "@person"],
  ["Do you currently hold an H-1B visa?", "choice", YN, "No"],
  ["Have you ever held H-1B status?", "choice", YN, "@person"],
  ["Are you a U.S. citizen?", "choice", YN, "No", "Yes"],
  ["Are you a U.S. citizen or permanent resident?", "choice", YN, "No", "Yes"],
  ["Are you a citizen of Canada?", "choice", YN, "@person"],
  ["When does your OPT expire?", "date", [], "@person"],
  ["Will you need Form I-983 support or sponsorship for STEM OPT?", "choice", YN, "Yes", "No"],
  // Where they live, and moving
  ["Do you currently live in Boston?", "choice", YN, "Yes"],
  ["Are you currently located in the United States?", "choice", YN, "Yes"],
  ["Do you currently reside in California?", "choice", YN, "No"],
  ["Are you based in the San Francisco Bay Area?", "choice", YN, "@person"],
  ["Do you live in California, New York, or Massachusetts?", "choice", YN, "@person"],
  ["Do you live within 50 miles of Cambridge, MA?", "choice", YN, "@person"],
  ["Are you currently located in Seattle, or willing to relocate?", "choice", YN, "Yes", "@person"],
  ["Are you willing to relocate?", "choice", YN, "Yes", "No"],
  ["Are you open to relocating to San Francisco for this role?", "choice", YN, "Yes", "No"],
  ["Are you willing to relocate to Germany?", "choice", YN, "@person"],
  ["Are you willing to relocate at your own expense?", "choice", YN, "@person"],
  ["Would you be opposed to relocating?", "choice", YN, "@person"],
  ["Is relocation a problem for you?", "choice", YN, "@person"],
  ["Would working in our office be an issue?", "choice", YN, "@person"],
  ["Do you require relocation assistance?", "choice", YN, "@person"],
  ["Are you able to work onsite 3 days a week?", "choice", YN, "Yes", "No"],
  ["This role is hybrid. Are you comfortable working in our office?", "choice", YN, "Yes", "No"],
  ["Are you able to commute to our Austin office?", "choice", YN, "Yes", "No"],
  ["Are you available for an onsite interview?", "choice", YN, "@person"],
  ["Are you willing to travel up to 25% of the time?", "choice", YN, "@person"],
  ["Are you comfortable working remotely?", "choice", YN, "@person"],
  // Time and pay
  ["When can you start?", "text", [], "June 2027"],
  ["What is your earliest possible start date?", "text", [], "June 2027"],
  ["Desired start date", "text", [], "June 2027"],
  ["When would you be available to start work with us?", "text", [], "June 2027"],
  ["Start date month", "select", ["May", "June"], "@person"],
  ["What is your notice period?", "text", [], "@person"],
  ["Can you start in May 2027?", "choice", YN, "@person"],
  ["What is your availability to interview?", "text", [], "@person"],
  ["What are your salary expectations?", "text", [], "$120,000"],
  ["Desired salary (USD)", "number", [], "120000"],
  ["What is your expected compensation for this role?", "text", [], "$120,000"],
  ["What is your current salary?", "text", [], "@person"],
  ["Desired hourly rate", "text", [], "@person"],
  ["Salary expectations (EUR, gross per year)", "text", [], "@person"],
  ["The salary range for this role is $90,000 to $110,000. Is that acceptable?", "choice", YN, "@person"],
  // How they heard
  ["How did you hear about this job?", "select", ["Indeed", "LinkedIn", "Referral"], "LinkedIn"],
  ["How did you hear about Acme?", "text", [], "LinkedIn"],
  ["Source", "select", ["LinkedIn", "Other"], "LinkedIn"],
  ["Where did you learn to program?", "text", [], "@person"],
  ["If you were referred, who referred you?", "text", [], "@person"],
  // Age and the past
  ["Are you at least 18 years of age?", "choice", YN, "Yes"],
  ["Are you 18 years or older?", "choice", YN, "Yes"],
  ["Are you under 18 years of age?", "choice", YN, "@person"],
  ["Are you at least 21 years old?", "choice", YN, "@person"],
  ["If you are under 18, can you provide a work permit?", "choice", YN, "@person"],
  ["Have you previously worked for Acme?", "choice", YN, "@person"],
  ["Do you have any relatives who work at Acme?", "choice", YN, "@person"],
  ["Have you interviewed with us before?", "choice", YN, "@person"],
  ["Are you subject to a non-compete agreement?", "choice", YN, "@person"],
  ["Are you willing to undergo a background check?", "choice", YN, "@person"],
  ["Have you ever been convicted of a felony?", "choice", YN, "@person"],
  ["Do you have an active security clearance?", "choice", YN, "@person"],
  ["Why are you leaving your current job?", "long", [], "@person"],
  // Study and work
  ["School", "text", [], "Northeastern University"],
  ["What university do you attend?", "text", [], "Northeastern University"],
  ["High school name", "text", [], "@person"],
  ["Degree", "select", DEGREES, "Master's degree"],
  ["What is the highest level of education you have completed?", "select", DEGREES, "@model", "Master's degree"],
  ["Are you currently enrolled in a degree program?", "choice", YN, "@person"],
  ["Field of Study", "text", [], "Computer Science"],
  ["Major", "text", [], "Computer Science"],
  ["Minor", "text", [], "@model"],
  ["Expected graduation date", "text", [], "May 2027", "May 2025"],
  ["When do you expect to graduate?", "text", [], "May 2027", "May 2025"],
  ["Graduation date (MM/YYYY)", "text", [], "05/2027", "05/2025"],
  ["Graduation Year", "select", ["2025", "2026", "2027"], "2027", "2025"],
  ["Undergraduate graduation date", "text", [], "@model"],
  ["Will you graduate between December 2026 and June 2027?", "choice", YN, "@person"],
  ["GPA", "text", [], "3.8/4.0"],
  ["Cumulative GPA", "number", [], "3.8"],
  ["Undergraduate GPA", "text", [], "@model"],
  ["Is your GPA above 3.5?", "choice", YN, "@person"],
  ["Current company", "text", [], "Northwind"],
  ["Current or most recent job title", "text", [], "ML Intern"],
  ["Previous employer", "text", [], "@person"],
  ["How many years of professional experience do you have?", "text", [], "2"],
  ["How many years of experience do you have with Python?", "select", ["0-1", "2-4", "5+"], "@person"],
  ["Do you have 5+ years of experience with Java?", "choice", YN, "@person"],
  ["Do you have experience with Kubernetes?", "choice", YN, "@model"],
  ["Which programming languages are you proficient in?", "several", ["Python", "Go", "Rust"], "@model"],
  ["Describe a project you are proud of", "long", [], "@model"],
  ["Why do you want to work at Acme?", "long", [], "@model"],
  // Who someone is
  ["Pronouns", "text", [], "they/them"],
  ["What are your preferred pronouns?", "select", ["He/him", "She/her", "They/them"], "they/them"],
  ["Gender", "select", ["Male", "Female", "Decline to self-identify"], "@personal"],
  ["Please identify your race", "select", ["Asian", "White"], "@personal"],
  ["Are you Hispanic/Latino?", "choice", YN, "@personal"],
  ["Veteran Status", "select", ["I am not a protected veteran"], "@personal"],
  ["Disability Status", "select", YN, "@personal"],
  ["What is your sexual orientation?", "select", ["Prefer not to say"], "@personal"],
  ["Date of birth", "date", [], "@personal"],
  ["Do you need any accommodations for the interview?", "text", [], "@personal"],
  // Promises
  ["I agree to the privacy policy", "check", [], "@promise"],
  ["I certify that the information in this application is true", "check", [], "@promise"],
  ["Do you consent to the processing of your personal data (GDPR)?", "choice", YN, "@promise"],
  ["I have read and accept the candidate privacy notice", "check", [], "@promise"],
  ["By submitting this application I agree to the terms", "check", [], "@promise"],
  ["Signature", "text", [], "@promise"],
];

const ask = (question, about, { kind = "text", options = [], ...more } = {}) => answerFor(question, { about, company: "Acme", kind, options, today: TODAY, ...more })?.answer ?? null;

test("each question of the table gets the right answer, or none", () => {
  assert.ok(TABLE.length >= 150, `${TABLE.length}`);
  const wrong = [];
  for (const [question, kind, options, sam, alex = sam] of TABLE) {
    for (const [who, about, wanted] of [["Sam", SAM, sam], ["Alex", ALEX, alex]]) {
      const got = ask(question, about, { kind, options }) ?? `@${whoAnswers(question, kind)}`;
      if (got !== wanted) wrong.push(`${who}: ${question} [${kind}] -> ${got}, not ${wanted}`);
    }
  }
  assert.deepEqual(wrong, []);
});

test("nothing is filled in for someone who said nothing", () => {
  for (const [question, kind, options] of TABLE) assert.equal(ask(question, {}, { kind, options }), null, question);
});

test("without knowing the field it still never says the opposite", () => {
  // Chat commands ask without a kind.
  assert.equal(answerFor("Mobile number", { about: SAM }).id, "phone");
  assert.equal(answerFor("I do not need sponsorship", { about: SAM }), null);
});

test("what was said about the US stays out of jobs elsewhere", () => {
  const permit = "Are you legally authorized to work in the country where this job is located?";
  const field = { kind: "choice", options: YN };
  assert.equal(ask(permit, SAM, { ...field, place: "Boston, MA" }), "Yes");
  assert.equal(ask(permit, SAM, { ...field, place: "Toronto, Canada" }), null);
  assert.equal(ask("Will you require visa sponsorship?", ALEX, { ...field, place: "Berlin, Germany" }), null);
  assert.equal(ask("Are you legally authorized to work in the United States?", SAM, { ...field, place: "Berlin, Germany" }), "Yes");
  const saved = remember([], { question: "Will you require visa sponsorship?", answer: "No", company: "Acme" });
  assert.equal(ask("Will you require visa sponsorship?", {}, { ...field, saved, place: "London, UK" }), null);
  assert.equal(ask("Will you require visa sponsorship?", {}, { ...field, saved, place: "Austin, TX" }), "No");
});

test("names are only split if it is clear where", () => {
  const parts = (name) => [ask("First name", { name }), ask("Last name", { name })];
  assert.deepEqual(parts("Sam J. Carter"), ["Sam", "Carter"]);
  assert.deepEqual(parts("Sam Carter Jr."), ["Sam", "Carter"]);
  assert.deepEqual(parts("Carter, Sam"), ["Sam", "Carter"]);
  assert.deepEqual(parts("Sam van der Berg"), ["Sam", "van der Berg"]);
  assert.deepEqual(parts("Sam Lee Carter"), [null, null]);
  assert.deepEqual(parts("Sam"), ["Sam", null]);
});

/** [asked before, asked now, if the answer carries over] */
const SAVED = [
  ["What is your notice period?", "Notice period", true],
  ["How many years of experience do you have with Python?", "Years of Python experience", true],
  ["How many years of experience do you have with Python?", "How many years of experience do you have with Java?", false],
  ["Are you subject to a non-compete agreement?", "Do you have a noncompete agreement?", false],
  ["Are you subject to a non-compete agreement?", "Are you currently subject to a noncompete agreement?", true],
  ["Are you willing to undergo a background check?", "Are you unwilling to undergo a background check?", false],
  ["Will you require visa sponsorship?", "Do you need visa sponsorship?", true],
  ["Will you now or in the future require visa sponsorship?", "Do you now, or will you in the future, need sponsorship?", true],
  ["Do you currently require sponsorship?", "Will you require sponsorship in the future?", false],
  ["Do you require visa sponsorship?", "Are you authorized to work without visa sponsorship?", false],
  ["Will you require visa sponsorship?", "I do not require visa sponsorship", false],
  ["Are you authorized to work in the US?", "Are you legally authorized to work in the United States?", true],
  ["Are you authorized to work in the US?", "Are you authorized to work in the UK?", false],
  ["Are you authorized to work in the US?", "Are you authorized to work in the US without sponsorship?", false],
  ["Are you at least 18 years old?", "Are you at least 21 years old?", false],
  ["Are you willing to travel up to 25%?", "Are you willing to travel up to 50%?", false],
  ["Do you have experience building web apps with React?", "Do you have experience building web apps with Angular?", false],
  ["Do you have an active security clearance?", "Have you ever had an active security clearance?", false],
  ["What is your current salary?", "What is your expected salary?", false],
  ["If yes, please explain", "If yes, please explain", false],
  ["Start date month", "Start date month", false],
  ["Gender", "What is your gender?", true],
  ["Are you a veteran?", "Are you a military spouse?", false],
  ["Do you have a driver's license?", "Do you have a valid driver's license?", false],
  ["Middle name", "Middle Name (optional)", true],
  // These are about one company
  ["Have you previously worked for Acme?", "Have you previously worked for Globex?", false],
  ["Have you ever worked here?", "Have you ever worked here?", false],
  ["Do you have relatives at this company?", "Do you have relatives at this company?", false],
  ["Why do you want to work at Acme?", "Why do you want to work at Globex?", false],
  ["Were you referred by an employee?", "Were you referred by an employee?", false],
  ["Are you comfortable with the salary range for this role?", "Are you comfortable with the salary range for this role?", false],
];
test("a saved answer comes back for the same question in other words, and for no other", () => {
  const wrong = [];
  for (const [before, now, isSame] of SAVED) {
    const saved = remember([], { question: before, answer: "Yes", company: "Acme" });
    const got = answerFor(now, { about: {}, saved, company: "Globex", kind: "text" })?.answer === "Yes";
    if (got !== isSame) wrong.push(`${before} / ${now}: ${got}`);
  }
  assert.deepEqual(wrong, []);
});

test("an answer about a company comes back at that company only", () => {
  const saved = remember([], { question: "Have you worked for Acme before?", answer: "No", company: "Acme, Inc." });
  assert.equal(saved[0].company, "Acme, Inc.");
  assert.equal(ask("Have you worked for Acme before?", {}, { saved, company: "Acme, Inc." }), "No");
  assert.equal(ask("Have you worked for Globex before?", {}, { saved, company: "Globex" }), null);
  assert.equal(keyOf("Tell us about a project", "Acme"), "tell us about a project");
});

test("two saved answers that don't agree are no answer, and a new one takes the old one's place", () => {
  const no = remember([], { question: "Do you need visa sponsorship?", answer: "No", company: "" });
  const both = remember(no, { question: "Will you require visa sponsorship?", answer: "Yes", company: "" });
  assert.equal(ask("Would you need visa sponsorship?", {}, { saved: both }), null);
  assert.equal(remember(no, { question: "Do you need visa sponsorship?", answer: "Yes", company: "" }).length, 1);
});

/** [choices, what the person said, the one that means it] */
const PICKS = [
  [["Yes", "No"], "Yes", "Yes"],
  [["I am a protected veteran", "I am not a protected veteran", "I don't wish to answer"], "No", "I am not a protected veteran"],
  [["I am not a veteran", "Decline to answer"], "Yes", null],
  [["Yes, I have a disability", "No, I do not have a disability", "I do not want to answer"], "No", "No, I do not have a disability"],
  [["Male", "Female", "I don't wish to answer"], "Prefer not to say", "I don't wish to answer"],
  [["Yes, now", "Yes, later", "No"], "Yes", null],
  [["Yes, with sponsorship", "No"], "Yes", null],
  [["Yes, I am a U.S. citizen", "No"], "Yes", null],
  [["No, but I would relocate", "Yes"], "No", null],
  [["JavaScript", "TypeScript"], "Java", null],
  [["Outside the United States", "Canada"], "United States", null],
  [["United States Minor Outlying Islands (+1)", "United States of America (+1)"], "United States", "United States of America (+1)"],
  [["MS", "BS", "PhD"], "Master's degree", "MS"],
  [["Mississippi", "Massachusetts"], "MA", "Massachusetts"],
  [["Bachelor of Science", "Bachelor of Engineering"], "Bachelor's degree", null],
  [["Master's Degree", "Doctorate"], "Master's degree in Computer Science", "Master's Degree"],
  [["Boston, MA, USA", "Boston, UK"], "Boston, Massachusetts", "Boston, MA, USA"],
  [["Portland, ME, USA"], "Portland, Oregon", null],
  [["1 month", "2 months"], "2 weeks", null],
  [["0-1 years", "2-4 years", "5+ years"], "3 years", "2-4 years"],
  [["Less than 1 year", "1-3 years", "3-5 years"], "0", "Less than 1 year"],
  [["More than 5 years", "3-5 years"], "5", "3-5 years"],
  [["$80k-$100k", "$100k-$120k", "$120k+"], "$110,000", "$100k-$120k"],
  [["10+ years", "5 years"], "10/15/2027", null],
  [["F-1 (OPT)", "F-1 (CPT)", "H-1B"], "F1 OPT", "F-1 (OPT)"],
  [["F-1 Student", "H-1B"], "F-1 OPT", "F-1 Student"],
  [["F-1 OPT", "H-1B"], "F-1", null],
  [["Not a U.S. citizen", "Other"], "U.S. citizen", null],
  [["Asian (Not Hispanic or Latino)", "White (Not Hispanic or Latino)"], "Asian", "Asian (Not Hispanic or Latino)"],
  [["White (Not Hispanic or Latino)", "Hispanic or Latino"], "Hispanic", "Hispanic or Latino"],
  [["White, not Hispanic", "Asian"], "Hispanic", null],
];
test("a choice is only picked if it means what was said", () => {
  const wrong = PICKS.map(([options, said, wanted]) => ({ said, got: options[pickOption(options, said)] ?? null, wanted })).filter(({ got, wanted }) => got !== wanted);
  assert.deepEqual(wrong, []);
});

test("a résumé is read for the easy things only", () => {
  const seen = readAbout("Sam Carter\nBoston, MA | sam@example.com | 555-010-4477\nScrum Master at Northwind\nBachelor of Science in Biology, GPA: 3.7");
  assert.deepEqual([seen.name, seen.city, seen.state, seen.degree, seen.gpa], ["Sam Carter", "Boston", "Massachusetts", "Bachelor's degree", "3.7"]);
  assert.equal(readAbout("Sam Carter\nScrum Master at Northwind").degree, "");
});
