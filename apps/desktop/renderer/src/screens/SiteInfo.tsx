import { useEffect, useState } from "react";
import type { SiteInfo as Info, SitePermission } from "../api";
import { Icon } from "../icons";
import { permissionNames } from "../sites";
import { Switch } from "../ui";

/** What opens from the icon next to the address. */
export function SiteInfo(props: { url: string; onClose: () => void; onSettings: () => void }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [sure, setSure] = useState(false);

  useEffect(() => {
    let current = true;
    void window.browserAPI.getSiteInfo().then((result) => {
      if (current) setInfo(result);
    });
    return () => {
      current = false;
    };
  }, [props.url]);

  const reload = async () => setInfo(await window.browserAPI.getSiteInfo());

  async function change(id: SitePermission, on: boolean) {
    await window.browserAPI.setSitePermission(id, on);
    await reload();
  }

  async function reset() {
    for (const { id, on } of info?.permissions ?? []) {
      if (on) await window.browserAPI.setSitePermission(id, false);
    }
    await reload();
  }

  async function clear() {
    if (!sure) return setSure(true);
    setSure(false);
    await window.browserAPI.clearSiteData();
    await reload();
  }

  if (!info) return null;
  return (
    <aside className="site-info" aria-label="Site info">
      <div className="r sb g12">
        <h2 className="read-name">{info.host}</h2>
        <button className="ib" title="Close site info" aria-label="Close site info" onClick={props.onClose}>
          <Icon name="x" size={18} />
        </button>
      </div>

      <section>
        <div className="r g12 b">
          <Icon name={info.secure ? "lock" : "globe"} size={18} />
          {info.secure ? "Connection is secure" : "Connection isn't secure"}
        </div>
        <p className="mute gap8">
          {info.secure
            ? "Others on the network can't read what you send here. It doesn't mean the site is honest."
            : "Others on the network could read what you send here. Don't type passwords or card details."}
        </p>
      </section>

      {info.permissions.length > 0 && (
        <section>
          {info.permissions.map(({ id, on }) => (
            <div key={id} className="r sb site-permission">
              <span className="b">{permissionNames[id]}</span>
              <Switch label={permissionNames[id]} on={on} onChange={(next) => void change(id, next)} />
            </div>
          ))}
          {info.permissions.some(({ on }) => on) && (
            <button className="btn line small gap8" onClick={() => void reset()}>
              Reset permissions
            </button>
          )}
          <p className="sm mute gap8">Agents can't use these. They stop while one works here.</p>
        </section>
      )}

      <section>
        <div className="r sb g12">
          <span className="b">Cookies and site data</span>
          <span className="mute">{info.cookies === 1 ? "1 cookie" : `${info.cookies} cookies`}</span>
        </div>
        <button className="btn line small gap8" onClick={() => void clear()}>
          {sure ? "Yes, delete and sign me out" : "Delete"}
        </button>
      </section>

      <section>
        <button className="link r g8" onClick={props.onSettings}>
          <Icon name="settings" size={17} />
          Site settings
        </button>
      </section>
    </aside>
  );
}
