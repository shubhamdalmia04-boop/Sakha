/**
 * Help examples shown by the Browser CLI root command.
 */
/** Core Browser CLI examples for lifecycle and inspection commands. */
export const browserCoreExamples = [
  "sakha browser status",
  "sakha browser start",
  "sakha browser start --headless",
  "sakha browser stop",
  "sakha browser tabs",
  "sakha browser open https://example.com",
  "sakha browser focus abcd1234",
  "sakha browser close abcd1234",
  "sakha browser screenshot",
  "sakha browser screenshot --full-page",
  "sakha browser screenshot --ref 12",
  "sakha browser snapshot",
  "sakha browser snapshot --format aria --limit 200",
  "sakha browser snapshot --efficient",
  "sakha browser snapshot --labels",
];

/** Browser CLI examples for interaction/action commands. */
export const browserActionExamples = [
  "sakha browser navigate https://example.com",
  "sakha browser resize 1280 720",
  "sakha browser click 12 --double",
  "sakha browser click-coords 120 340",
  'sakha browser type 23 "hello" --submit',
  "sakha browser press Enter",
  "sakha browser hover 44",
  "sakha browser drag 10 11",
  "sakha browser select 9 OptionA OptionB",
  "sakha browser upload /tmp/sakha/uploads/file.pdf",
  "sakha browser upload media://inbound/file.pdf",
  'sakha browser fill --fields \'[{"ref":"1","value":"Ada"}]\'',
  "sakha browser dialog --accept",
  'sakha browser wait --text "Done"',
  "sakha browser evaluate --fn '(el) => el.textContent' --ref 7",
  "sakha browser evaluate --fn 'const title = document.title; return title;'",
  "sakha browser console --level error",
  "sakha browser pdf",
];
