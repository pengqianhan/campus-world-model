/** Puts text on the clipboard, also where the page may not use it directly (an http: address, an old browser). */
export function copyText(text: string, onDone: () => void): void {
  if (navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(text).then(onDone, () => {});
    return;
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand("copy");
    onDone();
  } finally {
    ta.remove();
  }
}
