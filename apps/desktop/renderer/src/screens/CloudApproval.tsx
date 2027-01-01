/** Asks once whether these companies may see pages. */
export function CloudApproval(props: { names: string[]; onDecide: (allowed: boolean) => void }) {
  const names = props.names.join(" and ");
  return (
    <section className="approval in-turn" aria-label="Needs your OK">
      <h3>Let {names} see your pages?</h3>
      <p>
        When you ask about a page or run a task, {names} can get what you wrote, the last answers
        and steps, and the page's address, text and picture. Notes and earlier tasks that fit go along too.
      </p>
      <p>You're only asked once. You can take it back in Settings.</p>
      <button className="btn solid" onClick={() => props.onDecide(true)}>
        Yes, from now on
      </button>
      <button className="btn outline" onClick={() => props.onDecide(false)}>
        No, use this laptop
      </button>
    </section>
  );
}
