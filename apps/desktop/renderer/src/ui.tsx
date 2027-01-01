import type { Rule } from "./api";

export function Switch(props: {
  label: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      role="switch"
      aria-checked={props.on}
      aria-label={props.label}
      className={props.on ? "sw on" : "sw"}
      onClick={() => props.onChange(!props.on)}
    >
      <span />
    </button>
  );
}

const rules: [Rule, string][] = [
  ["allow", "Allow"],
  ["ask", "Ask me"],
  ["never", "Never"],
];

export function RulePicker(props: {
  label: string;
  value: Rule;
  noAllow?: boolean;
  onChange: (rule: Rule) => void;
}) {
  return (
    <div className="seg" role="group" aria-label={props.label}>
      {rules.filter(([rule]) => !(props.noAllow && rule === "allow")).map(([rule, text]) => (
        <button
          key={rule}
          aria-pressed={props.value === rule}
          className={props.value === rule ? rule : ""}
          onClick={() => props.onChange(rule)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}
