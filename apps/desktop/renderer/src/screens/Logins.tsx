import { useEffect, useState } from "react";
import type { LoginId } from "../api";

const about: Record<LoginId, { name: string; note: string }> = {
  google: {
    name: "Google",
    note: "For Gmail, YouTube and \"Continue with Google\". Google may refuse to sign you in here, because it only promises to work in browsers it knows.",
  },
  github: {
    name: "GitHub",
    note: "For GitHub and \"Continue with GitHub\" on other sites.",
  },
};

/** Sign in once on the real site. Other sites can then use that login. */
export function Logins() {
  const [logins, setLogins] = useState<{ id: LoginId; signedIn: boolean }[] | null>(null);

  useEffect(() => {
    let current = true;
    void window.browserAPI.listLogins().then((result) => {
      if (current) setLogins(result);
    });
    return () => {
      current = false;
    };
  }, []);

  async function signOut(id: LoginId) {
    await window.browserAPI.signOutOf(id);
    setLogins(await window.browserAPI.listLogins());
  }

  return (
    <>
      <h2>Your logins</h2>
      <p className="lead">
        Sign in here once. After that, "Continue with Google" or "Continue with GitHub" works on
        other sites without typing your password again.
      </p>
      <div className="gap16">
        {logins?.map(({ id, signedIn }) => (
          <div key={id} className="row provider">
            <div className="c f g4">
              <span className="b">{about[id].name}</span>
              <span className="mute">{about[id].note}</span>
            </div>
            {signedIn && (
              <span className="r g8 ok-text">
                <span className="dot ok" />
                Signed in
              </span>
            )}
            {signedIn ? (
              <button className="btn line small" onClick={() => void signOut(id)}>
                Sign out
              </button>
            ) : (
              <button className="btn small" onClick={() => void window.browserAPI.signInTo(id)}>
                Sign in
              </button>
            )}
          </div>
        ))}
      </div>

      <h2 className="section">Who can use them</h2>
      <p className="mute">
        Only you. Agents can't open login pages or press "Continue with" buttons. If you're signed
        in on a site and start a task there, the agent does work as you, so read each card before
        you say yes.
      </p>
      <p className="mute gap8">
        You type your password on the real site, and this app never saves it. The login itself is
        kept on this laptop, so don't share your Windows account with people you don't trust.
      </p>
    </>
  );
}
