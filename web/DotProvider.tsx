import { useEffect, useEffectEvent, useState } from "react";
import { ProviderInstanceId, ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import {
  usePrimarySettings,
  useEnvironmentSettings,
  usePersistEnvironmentProviderInstanceMutation,
} from "../hooks/useSettings";
import { usePrimaryEnvironmentId } from "../state/environments";
import { MenuItem } from "./ui/menu";
import { dotVersion } from "./DotUpdates";
import { serveDots } from "./dotTransport.js";

const id = ProviderInstanceId.make("t3dotcode");
type Install = { node: string; script: string; nonce: string };

export function useDotProvider(visible: boolean) {
  const provider = usePrimarySettings((s) => s.providerInstances[id]);
  const enabled = useEffectEvent(
    () => provider?.driver === "acpRegistry" && provider.enabled !== false,
  );
  const connectDesktop =
    visible || (provider?.driver === "acpRegistry" && provider.enabled !== false);
  const [install, setInstall] = useState<Install | null>(null);
  useEffect(() => {
    if (!connectDesktop || location.protocol !== "t3code:" || !window.dotChat) return;
    const controller = new AbortController();
    const signal = controller.signal;
    let timer: ReturnType<typeof setTimeout>;
    async function connect() {
      const marker = await fetch("/.t3dotcode.json", { signal, cache: "no-store" });
      if (!marker.ok) return;
      const { install: key, dotProvider } = await marker.json();
      if (!dotProvider?.nonce || !/^[a-f0-9]{20}$/.test(key)) return;
      const port = 49152 + (parseInt(key.slice(0, 4), 16) % 16384);
      await serveDots(
        `http://127.0.0.1:${port}/${key}/dots`,
        dotProvider.nonce,
        signal,
        dotVersion,
        () => setInstall(dotProvider),
        enabled,
      );
    }
    function start() {
      void connect()
        .catch(() => {})
        .finally(() => {
          if (signal.aborted) return;
          setInstall(null);
          timer = setTimeout(start, 30000);
        });
    }
    start();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [connectDesktop]);
  return install;
}

export function DotProviderItem({
  environmentId,
  install,
  notify,
}: {
  environmentId: NonNullable<ReturnType<typeof usePrimaryEnvironmentId>>;
  install: Install | null;
  notify: (message: string) => void;
}) {
  const persist = usePersistEnvironmentProviderInstanceMutation(environmentId);
  const exists = useEnvironmentSettings(
    environmentId,
    (settings) => !!settings.providerInstances[id],
  );
  if (exists) return null;
  async function enable() {
    if (!install)
      return notify("Dots need the updated desktop helper. Run setup with in-app updates enabled.");
    const result = await persist({
      operation: "create",
      instanceId: id,
      instance: {
        driver: ProviderDriverKind.make("acpRegistry"),
        enabled: true,
        displayName: "Dots",
        config: { source: "local", commandPath: install.node, commandArgs: [install.script] },
      },
    });
    notify(
      result._tag === "Success"
        ? "Dots added. Choose a Dot in the model selector."
        : "Couldn’t add Dots. Check provider settings.",
    );
  }
  return <MenuItem onClick={() => void enable()}>Add Dots to model selector</MenuItem>;
}
