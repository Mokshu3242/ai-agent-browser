import { useEffect, useState } from "react";
import type { Privacy, Provider } from "../api";
import { useVoiceApproval } from "../jobs";
import { Switch } from "../ui";

function KeyForm({ provider, onSaved }: { provider: Provider; onSaved: () => Promise<void> }) {
  const [key, setKey] = useState("");
  const [account, setAccount] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const ready = key.trim() !== "" && (!provider.needsAccount || account.trim() !== "");

  async function save() {
    if (!ready || saving) return;
    setSaving(true);
    setError("");
    const result = await window.browserAPI.saveKey(provider.id, { key, account });
    if ("error" in result) {
      setError(result.error);
      setSaving(false);
    } else {
      await onSaved();
    }
  }

  return (
    <form
      className="provider-key"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      {provider.needsAccount && (
        <input
          className="key-field"
          value={account}
          aria-label={`${provider.name} account ID`}
          placeholder="Account ID"
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => setAccount(event.target.value)}
        />
      )}
      <div className="r g8">
        <input
          className="key-field f"
          type="password"
          value={key}
          aria-label={`${provider.name} API key`}
          placeholder="API key"
          autoComplete="off"
          onChange={(event) => setKey(event.target.value)}
        />
        <button className="btn" disabled={!ready || saving}>
          {saving ? "Checking" : "Save"}
        </button>
      </div>
      {error && (
        <p className="sm ask-text" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

/** Signs in through the user's normal browser. */
function SignIn({ provider, onSaved }: { provider: Provider; onSaved: () => Promise<void> }) {
  const [state, setState] = useState<"idle" | "waiting">("idle");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const unsubscribe = window.browserAPI.onSignInCode(setCode);
    return () => {
      unsubscribe();
      void window.browserAPI.stopSignIn();
    };
  }, []);

  async function start() {
    setState("waiting");
    setCode("");
    setError("");
    const result = await window.browserAPI.signIn();
    if ("saved" in result) return onSaved();
    setState("idle");
    if ("error" in result) setError(result.error);
  }

  if (state === "waiting") {
    return (
      <div className="c g8">
        <span aria-live="polite">
          {code ? (
            <>
              Finish in your browser. The code there should be <span className="b">{code}</span>.
            </>
          ) : (
            "Opening your browser"
          )}
        </span>
        <button
          className="btn line small key-page"
          onClick={() => void window.browserAPI.stopSignIn()}
        >
          Cancel
        </button>
      </div>
    );
  }
  return (
    <>
      <button className="btn" onClick={() => void start()}>
        Sign in with {provider.name}
      </button>
      {error && (
        <p className="sm ask-text" role="alert">
          {error}
        </p>
      )}
      <span className="sm mute">Or use a key:</span>
    </>
  );
}

/** One row per provider, with a field for its API key. */
export function CloudProviders(props: {
  providers: Provider[] | null;
  privacy: Privacy;
  onPrivacy: (privacy: Privacy) => void;
  onChange: () => Promise<void>;
}) {
  const { privacy, onPrivacy } = props;
  const anyKey = props.providers?.some(({ keyEnd }) => keyEnd !== null);

  const [hearing, setHearing] = useVoiceApproval();

  function approve(id: string, on: boolean) {
    const others = privacy.approved.filter((item) => item !== id);
    onPrivacy({ ...privacy, approved: on ? [...others, id] : others });
  }

  async function remove(id: string) {
    await window.browserAPI.removeKey(id);
    // A new key later has to be approved again.
    approve(id, false);
    setHearing(hearing.filter((item) => item !== id));
    await props.onChange();
  }

  return (
    <>
      <h2 className="section">Cloud providers</h2>
      <p className="mute">
        Add a key to use a company's models. Windows encrypts it on this laptop, and it only goes
        to that company.
      </p>
      {anyKey && !privacy.cloudOn && (
        <div className="r sb g16 gap16">
          <span className="ask-text">Your keys aren't used while "Only this laptop" is on.</span>
          <button
            className="btn line small"
            onClick={() => onPrivacy({ ...privacy, cloudOn: true })}
          >
            Use cloud models too
          </button>
        </div>
      )}
      <div className="gap16">
        {props.providers?.map((provider) => (
          <div key={provider.id} className="row provider">
            <div className="c f g4">
              <span className="b">{provider.name}</span>
              <span className="mute">{provider.about}</span>
            </div>
            {provider.keyEnd === null ? (
              <div className={provider.canSignIn ? "provider-key" : "c g4"}>
                {provider.canSignIn && <SignIn provider={provider} onSaved={props.onChange} />}
                <KeyForm provider={provider} onSaved={props.onChange} />
                <button
                  className="link sm key-page"
                  onClick={() => window.browserAPI.openKeyPage(provider.id)}
                >
                  Get a key
                </button>
              </div>
            ) : (
              <div className="provider-key">
                <div className="r sb g12">
                  <span className="r g8 ok-text">
                    <span className="dot ok" />
                    {provider.signedIn ? "Signed in" : `Key ending in ${provider.keyEnd}`}
                  </span>
                  <button className="btn line small" onClick={() => void remove(provider.id)}>
                    {provider.signedIn ? "Sign out" : "Remove"}
                  </button>
                </div>
                {privacy.cloudOn && (
                  <div className="r sb g12">
                    <span className="mute">May see your pages</span>
                    <Switch
                      label={`${provider.name} may see your pages`}
                      on={privacy.approved.includes(provider.id)}
                      onChange={(on) => approve(provider.id, on)}
                    />
                  </div>
                )}
                {privacy.cloudOn && hearing.includes(provider.id) && (
                  <div className="r sb g12">
                    <span className="mute">May hear you</span>
                    <Switch
                      label={`${provider.name} may hear you`}
                      on
                      onChange={() => setHearing(hearing.filter((item) => item !== provider.id))}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
