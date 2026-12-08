const r = document.getElementById("r");
document.getElementById("go").onclick = async () => {
  let txt = "";
  try { txt = await navigator.clipboard.readText(); } catch { r.textContent = "No pude leer el portapapeles. Permite el acceso y vuelve a intentar."; return; }
  if (!/Nombre:/i.test(txt) || !/Monto a cobrar:/i.test(txt)) { r.textContent = "El portapapeles no tiene un pedido. Pulsa «Copiar para Boxful» en el panel primero."; return; }
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !/goboxful\.com/.test(tab.url || "")) { r.textContent = "Abre primero la página de Boxful en esta pestaña."; return; }
  try {
    const res = await chrome.tabs.sendMessage(tab.id, { type: "fill", txt });
    r.textContent = res ? `Listo. Llenados: ${res.ok.join(", ") || "ninguno"}.${res.miss.length ? "\nNo encontré: " + res.miss.join(", ") + " (están en el cuadro rosa de la página para copiar)." : ""}` : "Recarga la página de Boxful y vuelve a intentar.";
  } catch { r.textContent = "Recarga la página de Boxful (F5) y vuelve a intentar."; }
};
