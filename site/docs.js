(() => {
  const toggle = document.getElementById("page-theme-toggle");
  if (toggle) {
    toggle.addEventListener("click", () => {
      const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      localStorage.setItem("toudai_site_theme", next);
    });
  }

  document.querySelectorAll("[data-copy-code]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const pre = btn.closest(".doc-code-block")?.querySelector("code");
      const text = pre?.textContent || "";
      try {
        await navigator.clipboard.writeText(text);
        btn.textContent = "Copied";
        setTimeout(() => {
          btn.textContent = "Copy";
        }, 1500);
      } catch {
        btn.textContent = "Select";
        setTimeout(() => {
          btn.textContent = "Copy";
        }, 1500);
      }
    });
  });
})();
