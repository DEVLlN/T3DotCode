export const stages = {
  preparing: "Preparing update…",
  verifying: "Verifying and unpacking…",
  building: "Building the interface…",
  installing: "Installing update…",
  reloading: "Reloading T3DotCode…",
};

export type UpdateProgress = number | keyof typeof stages;

// A streamed HTTP 200 only opens the channel. Require the final install result.
export async function updateStatus(response: Response, report: (progress: UpdateProgress) => void) {
  if (response.status !== 200 || response.headers.get("content-type") !== "application/x-ndjson")
    return response.status;
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) throw Error("Update connection lost");
      const lines = (pending + value).split("\n");
      pending = lines.pop()!;
      if (pending.length > 128) throw Error("Invalid update progress");
      for (const line of lines) {
        const event = JSON.parse(line);
        if (typeof event === "number" && Number.isInteger(event) && event >= 0 && event <= 100)
          report(event);
        else if (typeof event === "string" && Object.hasOwn(stages, event))
          report(event as keyof typeof stages);
        else if (typeof event?.status === "number") return event.status;
        else throw Error("Invalid update progress");
      }
    }
  } finally {
    await reader.cancel();
  }
}
