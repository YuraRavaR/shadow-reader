#!/bin/zsh
# Starts real, headed Google Chrome for an exploratory session, with a throwaway profile and DevTools on :9333.
# Headed on purpose: headless Chrome has no macOS voices (only the Google network ones) and says "HeadlessChrome".
# Leave it running; the scripts in this folder connect to it, and their pages stay open between runs.
# Stop it with: pkill -f remote-debugging-port=9333
PROFILE="${TMPDIR:-/tmp}/shadow-reader-exploratory-profile"
exec "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --remote-debugging-port=9333 --user-data-dir="$PROFILE" --no-first-run --no-default-browser-check \
  --mute-audio --use-fake-ui-for-media-stream --use-fake-device-for-media-stream \
  --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-background-timer-throttling \
  --window-size=1366,900 --lang=en-US about:blank
