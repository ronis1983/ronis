// דף ההעלאה שהלקוח פותח מהקישור
export const uploadPage = (businessName) => `<!doctype html>
<html lang="he" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>העלאת תמונות לאלבום</title>
<style>
  :root { color-scheme: light dark; --accent: #8a6d3b; }
  body { font-family: system-ui, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px 16px; background: Canvas; color: CanvasText; }
  h1 { font-size: 1.4rem; margin: 0 0 4px; } p { opacity: .8; }
  label.pick { display: block; border: 2px dashed var(--accent); border-radius: 14px; padding: 36px 16px; text-align: center; cursor: pointer; font-size: 1.1rem; margin: 20px 0; }
  input[type=file] { display: none; }
  progress { width: 100%; height: 14px; } #status { margin-top: 12px; font-weight: 600; }
  button { width: 100%; padding: 14px; border: 0; border-radius: 12px; background: var(--accent); color: #fff; font-size: 1.05rem; margin-top: 16px; }
  button[disabled] { opacity: .5; }
</style></head><body>
<h1>${businessName}</h1>
<p>בחר את התמונות לאלבום. אפשר לבחור הרבה בבת אחת, ואפשר לחזור ולהוסיף עוד.</p>
<label class="pick">📷 לחץ לבחירת תמונות<input id="files" type="file" accept="image/*" multiple></label>
<progress id="bar" value="0" max="1" hidden></progress>
<div id="status"></div>
<button id="done" hidden>סיימתי להעלות</button>
<script>
  const files = document.getElementById("files"), bar = document.getElementById("bar"),
        status = document.getElementById("status"), done = document.getElementById("done");
  let uploaded = 0;
  files.addEventListener("change", async () => {
    const list = [...files.files]; if (!list.length) return;
    bar.hidden = false; bar.max = list.length; bar.value = 0; done.disabled = true;
    let failed = 0;
    for (const f of list) {
      const fd = new FormData(); fd.append("photo", f);
      try {
        const r = await fetch(location.pathname, { method: "POST", body: fd });
        if (!r.ok) throw new Error(await r.text());
        uploaded++;
      } catch (e) { failed++; }
      bar.value++; status.textContent = "הועלו " + uploaded + " תמונות" + (failed ? " (" + failed + " נכשלו)" : "");
    }
    files.value = ""; done.hidden = false; done.disabled = false;
  });
  done.addEventListener("click", async () => {
    done.disabled = true;
    await fetch(location.pathname + "/done", { method: "POST" });
    status.textContent = "תודה! אפשר לחזור לוואטסאפ 🙂";
  });
</script></body></html>`;
