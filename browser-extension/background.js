// AuraStage's extension, in the background: of all the pages that have media, the one playing last is the
// one AuraStage shows. What it does goes to AuraStage through Safari's native messaging (AuraStage's helper writes
// it where AuraStage reads it), and the helper's reply carries AuraStage's command back to that page.
const api = globalThis.browser ?? globalThis.chrome;
let current = null;   // { tab, frame }

const same = (sender) => current && current.tab === sender.tab?.id && current.frame === sender.frameId;

api.runtime.onMessage.addListener((message, sender) => {
  if (!sender.tab) return;
  if (message.kind === 'media') {
    // a video starting anywhere takes over; a paused one elsewhere doesn't
    if (message.media.p || !current) current = { tab: sender.tab.id, frame: sender.frameId };
    if (same(sender)) relay({ kind: 'state', media: message.media });
  } else if (message.kind === 'gone' && same(sender)) {
    current = null;
    relay({ kind: 'state', media: null });
  }
});

api.tabs.onRemoved.addListener((tab) => {
  if (current && current.tab === tab) {
    current = null;
    relay({ kind: 'state', media: null });
  }
});

async function relay(message) {
  try {
    const reply = await api.runtime.sendNativeMessage('app.aurastage.linux', message);
    const command = reply && reply.command;
    if (command && current) await api.tabs.sendMessage(current.tab, command, { frameId: current.frame });
  } catch (e) {
    // AuraStage's helper didn't answer (AuraStage not installed any more, or Safari closing): nothing to do
  }
}
