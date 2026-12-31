import type { PluginClientContext } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { createRenameActions, registerCommands, TITLES_SCREEN, TITLES_SETTINGS } from "./client/commands";
import { TitleScreen, TitleSettingsScreen } from "./client/settings-screen";
import { contributePills } from "./client/pills";
import { chatTitleTrace } from "./shared/rpc";
import { traceSink } from "./shared/trace";

/** Batched client trace lines, so one click can be read from the host's log. */
let note: ((line: string) => void) | undefined;
function forwardTrace(client: PluginClientContext): () => void {
  const buffer: string[] = [];
  let timer: ReturnType<typeof setInterval> | undefined;
  const stopTimer = () => {
    if (timer !== undefined) {
      clearInterval(timer);
      timer = undefined;
    }
  };
  note = (line) => {
    buffer.push(line);
    if (buffer.length > 400) buffer.splice(0, buffer.length - 400);
    timer ??= setInterval(() => {
      if (buffer.length === 0) {
        stopTimer();
        return;
      }
      const lines = buffer.splice(0, buffer.length);
      void client.rpc(chatTitleTrace, { lines }).catch(() => undefined);
    }, 1000);
  };
  traceSink(note);
  return () => {
    stopTimer();
    buffer.length = 0;
  };
}

export default function contribute(client: PluginClientContext) {
  const stopTrace = forwardTrace(client);
  const actions = createRenameActions(client);
  const removers = [
    stopTrace,
    () => actions.dispose(),
    client.addSettingsScreen({ id: TITLES_SETTINGS, title: "Chat titles", icon: "CaseSensitive", Component: TitleSettingsScreen }),
    client.addSidebarHeaderItem({
      id: "settings", title: "Rename Chat Title",
      Component: () => <SidebarRow icon="CaseSensitive" label="Rename Chat Title" onPress={() => client.openSettings(TITLES_SETTINGS)} />,
    }),
    client.addScreen({ id: TITLES_SCREEN, title: "Chat titles", Component: TitleScreen }),
    registerCommands(client, actions),
    contributePills(client, actions),
  ];
  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    for (const remove of removers.reverse()) remove();
  };
}
