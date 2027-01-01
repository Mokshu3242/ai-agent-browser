// Tasks at a set time. They only read, because nobody may be there to answer.

const DAYS = ["daily", "weekdays"];
const isTime = (value) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

const two = (number) => String(number).padStart(2, "0");
/** The day and time on this laptop's clock. */
const dayOf = (date) => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
const timeOf = (date) => `${two(date.getHours())}:${two(date.getMinutes())}`;

/** The first task that should run now. One that was missed today runs late, but never twice. */
function findDue(timed, now = new Date()) {
  const isWeekend = [0, 6].includes(now.getDay());
  return timed.find(
    ({ time, days, last }) => time <= timeOf(now) && last !== dayOf(now) && !(days === "weekdays" && isWeekend),
  );
}

module.exports = { DAYS, dayOf, findDue, isTime, timeOf };
