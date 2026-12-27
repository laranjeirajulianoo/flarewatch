(() => {
  const toggle = document.getElementById("page-theme-toggle");
  if (toggle) {
    toggle.addEventListener("click", () => {
      const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      localStorage.setItem("toudai_site_theme", next);
    });
  }

  // Mobile sidebar drawer
  const sidebar = document.getElementById("site-sidebar");
  const openBtn = document.getElementById("sidebar-toggle");
  const closeBtn = document.getElementById("sidebar-close");
  const backdrop = document.getElementById("sidebar-backdrop");

  function setDrawerOpen(open) {
    if (!sidebar || !openBtn) return;
    sidebar.classList.toggle("open", open);
    openBtn.setAttribute("aria-expanded", String(open));
    if (backdrop) backdrop.hidden = !open;
    document.body.classList.toggle("drawer-open", open);
  }

  if (openBtn && sidebar) {
    openBtn.addEventListener("click", () => setDrawerOpen(!sidebar.classList.contains("open")));
    if (closeBtn) closeBtn.addEventListener("click", () => setDrawerOpen(false));
    if (backdrop) backdrop.addEventListener("click", () => setDrawerOpen(false));
    sidebar.querySelectorAll("a").forEach((a) => {
      a.addEventListener("click", () => setDrawerOpen(false));
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && sidebar.classList.contains("open")) {
        setDrawerOpen(false);
        openBtn.focus();
      }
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
