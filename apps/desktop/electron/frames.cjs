// Pages can hold other pages in a frame, such as a cookie notice or a form. A frame
// from another site runs on its own, and the debugger reaches it through a session.

const LIMITS = { frames: 5, minWidth: 100, minHeight: 30 };

/** The frames right inside the page: their id, and the session that reaches them. */
async function listFrames(contents, send) {
  const { frameTree } = await send("Page.getFrameTree");
  const main = frameTree.frame.id;
  const found = (frameTree.childFrames ?? []).map(({ frame }) => ({ frameId: frame.id, url: frame.url }));

  const onMessage = (_event, method, { sessionId, targetInfo } = {}) => {
    if (method !== "Target.attachedToTarget" || targetInfo.type !== "iframe") return;
    if (targetInfo.parentFrameId === main) found.push({ frameId: targetInfo.targetId, url: targetInfo.url, sessionId });
  };
  contents.debugger.on("message", onMessage);
  try {
    // This answers once the frames that are there have been reported.
    await send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
  } finally {
    contents.debugger.off("message", onMessage);
  }
  return { main, frames: found };
}

module.exports = { listFrames, LIMITS };
