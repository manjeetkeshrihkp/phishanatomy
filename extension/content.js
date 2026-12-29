function extractEmailFromGmail() {
  // Subject only exists when an actual email is open
  const subjectEl = document.querySelector("h2.hP");
  const senderEl = document.querySelector("span.gD");

  const senderDisplay = senderEl ? senderEl.innerText.trim() : "";
  const senderAddress =
    (senderEl && senderEl.getAttribute("email")) ||
    (senderDisplay.match(/<([^>]+)>/)?.[1] || senderDisplay);

  // Collect all possible Gmail body containers
  const candidates = Array.from(document.querySelectorAll(
    "div.a3s, div.a3s.aiL, div.ii.gt"
  ));

  // Pick the longest visible body
  const bodyEl = candidates
    .filter(el => el && el.innerText && el.innerText.trim().length > 0)
    .sort((a, b) => (b.innerText?.length || 0) - (a.innerText?.length || 0))[0];

  // Fallback: main reading pane
  const fallbackMain = !bodyEl ? document.querySelector('div[role="main"]') : null;
  const target = bodyEl || fallbackMain;

  let bodyText = target ? target.innerText.trim() : "";

  // Include real hrefs so the backend rule engine catches shorteners/typosquats
  if (target) {
    const links = Array.from(target.querySelectorAll("a[href]"))
      .map(a => {
        const text = (a.innerText || a.textContent || "").trim();
        const href = a.href;
        if (!href || href.startsWith("mailto:")) return null;
        return text ? `${text} <${href}>` : href;
      })
      .filter(Boolean);

    if (links.length) {
      bodyText += "\n\n[LINKS]\n" + links.join("\n");
    }
  }

  if (!subjectEl && (!bodyText || bodyText.length < 20)) {
    return { error: "Open a specific email in Gmail first (not the inbox list), then scan." };
  }

  if (!bodyText || bodyText.length < 10) {
    return { error: "Email body is empty. Click the email so its content is visible, then scan again." };
  }

  return {
    subject: subjectEl ? subjectEl.innerText.trim() : "(no subject)",
    sender_display: senderDisplay || senderAddress,
    sender_address: senderAddress,
    reply_to: null,
    body: bodyText
  };
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "extract") {
    try {
      sendResponse(extractEmailFromGmail());
    } catch (e) {
      sendResponse({ error: "Extract error: " + String(e) });
    }
  }
  return true;
});