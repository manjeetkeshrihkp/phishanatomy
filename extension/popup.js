document.addEventListener("DOMContentLoaded", () => {
  const scanBtn = document.getElementById("scan");
  const statusEl = document.getElementById("status");
  const resultEl = document.getElementById("result");

  function setStatus(msg) {
    if (statusEl) statusEl.textContent = msg;
  }

  function renderReport(report) {
    const level = (report.risk_badge || "LOW").toUpperCase();
    const color = level === "HIGH" ? "#ef4444" : level === "MEDIUM" ? "#f59e0b" : "#10b981";

    const flags = (report.red_flags || []).slice(0, 3).map(f => `
      <div style="border-left:3px solid ${f.source === 'rule' ? '#8b5cf6' : f.source === 'both' ? '#2dd4bf' : '#6366f1'};
                  background:rgba(255,255,255,0.03);padding:8px;margin:6px 0;border-radius:6px;">
        <div style="font-size:11px;font-weight:600;color:#fff;">${f.type}
          <span style="font-size:9px;opacity:0.8;margin-left:6px;text-transform:uppercase;">[${f.source || 'model'}]</span>
        </div>
        <div style="font-family:monospace;font-size:11px;color:#d4d4d8;margin-top:4px;">"${f.quote}"</div>
      </div>
    `).join("");

    resultEl.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <span style="background:${color};color:#fff;padding:4px 10px;border-radius:999px;font-weight:700;font-size:12px;">
          ${level}
        </span>
        <span style="font-family:monospace;font-size:16px;font-weight:700;color:#fff;">
          ${(report.final_score ?? 0).toFixed(2)}
        </span>
      </div>
      <div style="font-family:monospace;font-size:11px;color:#a1a1aa;margin-bottom:10px;">
        Gemma 4: ${(report.model_score ?? 0).toFixed(2)} · Rules: ${(report.rule_score ?? 0).toFixed(2)}
      </div>
      ${flags || '<div style="font-size:12px;color:#a1a1aa;">No red flags.</div>'}
    `;
  }

  scanBtn.addEventListener("click", async () => {
    setStatus("Extracting email...");
    resultEl.innerHTML = "";

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

      if (!tab || !tab.url || !tab.url.includes("mail.google.com")) {
        throw new Error("Open Gmail (mail.google.com) and an email first.");
      }

      let email;
      try {
        email = await chrome.tabs.sendMessage(tab.id, { action: "extract" });
      } catch (e) {
        throw new Error("Gmail tab not ready. Refresh the Gmail tab (press F5), then try again.");
      }

      if (email && email.error) {
        throw new Error(email.error);
      }

      if (!email || !email.body || email.body.trim().length < 10) {
        throw new Error("No email body found. Open a specific email in Gmail, then scan again.");
      }

      setStatus("Analyzing with Gemma 4...");

      const resp = await fetch("http://localhost:8000/analyze/text", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: email.subject || "",
          sender_display: email.sender_display || "",
          sender_address: email.sender_address || "",
          reply_to: null,
          body: email.body
        })
      });

      if (!resp.ok) {
        const txt = await resp.text();
        throw new Error(`Backend ${resp.status}: ${txt.slice(0, 150)}`);
      }

      const report = await resp.json();
      setStatus("Done.");
      renderReport(report);
    } catch (err) {
      setStatus("Error: " + (err.message || String(err)));
    }
  });
});