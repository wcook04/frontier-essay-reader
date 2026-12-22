// Reads one Argdown file away from the page, so a long file never holds up the window, and the
// parser is fetched only when a reader opens a file.

import { readArgdown } from "./parse";

self.onmessage = (event: MessageEvent<string>) => {
  self.postMessage(readArgdown(event.data));
};
