export async function readAudioResponse(response: Response, message: string, mayHaveSaved = true) {
  try {
    return await response.json();
  } catch {
    if (response.status >= 500)
      throw Error(`${message} The server returned HTTP ${response.status}. ${mayHaveSaved
        ? "Reload the page before retrying to check whether the action already saved."
        : "Try refreshing in a moment."}`);
    throw Error(`${message} The server returned an unexpected response (HTTP ${response.status}).`);
  }
}
