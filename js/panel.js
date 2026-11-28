"use strict";

document.addEventListener("DOMContentLoaded", () => {
  const savedTheme = localStorage.getItem("vozycontrol-theme");
  if (savedTheme === "dark" || savedTheme === "light") {
    document.documentElement.dataset.theme = savedTheme;
  }

  const themeHost = document.querySelector(".dashboard-header-inner");
  if (themeHost) {
    const themeButton = document.createElement("button");
    themeButton.type = "button";
    themeButton.className = "theme-toggle";

    function updateThemeButton() {
      const dark = document.documentElement.dataset.theme === "dark";
      themeButton.setAttribute("aria-pressed", String(dark));
      themeButton.setAttribute("aria-label", dark ? "Activar modo claro" : "Activar modo oscuro");
      themeButton.textContent = dark ? "☀ Claro" : "☾ Oscuro";
    }

    updateThemeButton();
    themeHost.append(themeButton);

    themeButton.addEventListener("click", () => {
      const dark = document.documentElement.dataset.theme !== "dark";
      document.documentElement.dataset.theme = dark ? "dark" : "light";
      localStorage.setItem("vozycontrol-theme", dark ? "dark" : "light");
      updateThemeButton();
    });
  }

  async function loadSession() {
    try {
      const response = await fetch("/api/auth/perfil", {
        credentials: "same-origin"
      });

      if (!response.ok) {
        window.location.replace("login.html");
        return null;
      }

      const result = await response.json();
      const user = result.usuario;
      const dashboardName = document.querySelector("#dashboard-name");
      if (dashboardName) dashboardName.textContent = user.nombre;

      const reportsHeading = document.querySelector("#reports-heading");
      if (reportsHeading && user.rol === "admin") {
        reportsHeading.textContent = "Gestión de reportes";
      }

      return user;
    } catch {
      window.location.replace("login.html");
      return null;
    }
  }

  document.querySelectorAll("[data-auth-logout]").forEach((link) => {
    link.addEventListener("click", async (event) => {
      event.preventDefault();
      try {
        await fetch("/api/auth/logout", {
          method: "POST",
          credentials: "same-origin"
        });
      } finally {
        window.location.replace("index.html");
      }
    });
  });

  const reportList = document.querySelector("#report-list");
  if (!reportList) return;

  const reportSearch = document.querySelector("#report-search");
  const reportFilterButtons = [...document.querySelectorAll("[data-report-status]")];
  let activeReportStatus = "all";

  reportSearch?.addEventListener("input", applyReportFilters);
  reportFilterButtons.forEach((button) => {
    button.addEventListener("click", () => {
      activeReportStatus = button.dataset.reportStatus || "all";
      reportFilterButtons.forEach((filterButton) => {
        const selected = filterButton === button;
        filterButton.classList.toggle("is-active", selected);
        filterButton.setAttribute("aria-pressed", String(selected));
      });
      applyReportFilters();
    });
  });

  loadSession().then(async (user) => {
    if (!user) return;

    try {
      const response = await fetch("/api/reportes", {
        credentials: "same-origin"
      });

      if (response.status === 401) {
        window.location.replace("login.html");
        return;
      }

      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.message || "No se pudieron cargar los reportes.");
      }

      renderReports(result.reports || [], user);
    } catch (error) {
      reportList.replaceChildren();
      const message = document.createElement("p");
      message.className = "service-desc";
      message.textContent = error.message || "No se pudieron cargar los reportes.";
      reportList.append(message);
    }
  });

  function renderReports(reports, user) {
    reportList.replaceChildren();
    updateReportCounts();

    if (!reports.length) {
      showEmptyReports();
      applyReportFilters();
      return;
    }

    reports.forEach((report) => {
      const row = document.createElement("article");
      row.className = "report-row";
      row.dataset.status = report.status || "Pendiente";
      row.dataset.search = [
        report.description,
        report.category,
        report.location,
        report.reporterName,
        user.rol === "admin"
          ? report.createdByRole === "admin" ? "administrador privado" : "usuario"
          : ""
      ].filter(Boolean).join(" ").toLocaleLowerCase("es");

      const content = document.createElement("div");
      const title = document.createElement("h3");
      title.className = "report-title";
      title.textContent = report.description.length > 82
        ? `${report.description.slice(0, 79)}...`
        : report.description;

      const date = document.createElement("p");
      date.className = "report-date";
      const created = report.createdAt
        ? new Date(report.createdAt).toLocaleDateString("es-CO")
        : "";
      date.textContent = [created, report.category, report.location].filter(Boolean).join(" · ");
      content.append(title, date);

      if (user.rol === "admin") {
        const origin = document.createElement("p");
        origin.className = "report-origin";
        if (report.createdByRole === "admin") {
          origin.classList.add("is-private");
          origin.textContent = "Creado por administrador · Privado";
        } else {
          origin.textContent = "Creado por usuario";
        }
        content.append(origin);
      }

      if (report.evidence?.mimetype?.startsWith("image/")) {
        const evidenceImage = document.createElement("img");
        evidenceImage.className = "report-evidence";
        evidenceImage.src = `/api/reportes/${encodeURIComponent(report._id)}/evidencia`;
        evidenceImage.alt = "Imagen adjunta al reporte";
        evidenceImage.loading = "lazy";
        content.append(evidenceImage);
      }

      const badge = document.createElement("span");
      badge.className = "badge " + badgeClass(report.status);
      badge.textContent = report.status || "Pendiente";
      row.append(content, badge);

      if (user.rol === "admin") {
        const actions = document.createElement("div");
        actions.className = "admin-report-actions";

        const statusSelect = document.createElement("select");
        statusSelect.setAttribute("aria-label", "Cambiar estado del reporte");

        ["Pendiente", "En curso", "Resuelto"].forEach((status) => {
          const option = document.createElement("option");
          option.value = status;
          option.textContent = status;
          statusSelect.append(option);
        });

        statusSelect.value = report.status || "Pendiente";

        const saveButton = document.createElement("button");
        saveButton.type = "button";
        saveButton.className = "btn btn-secondary";
        saveButton.textContent = "Guardar estado";

        saveButton.addEventListener("click", async () => {
          saveButton.disabled = true;
          try {
            const response = await fetch(
              `/api/reportes/${encodeURIComponent(report._id)}/estado`,
              {
                method: "PATCH",
                credentials: "same-origin",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ status: statusSelect.value })
              }
            );
            const result = await response.json();
            if (!response.ok) {
              throw new Error(result.message || "No se pudo actualizar el estado.");
            }

            badge.textContent = result.report.status;
            badge.className = "badge " + badgeClass(result.report.status);
            row.dataset.status = result.report.status;
            saveButton.textContent = "Actualizado";
            updateReportCounts();
            applyReportFilters();
          } catch (error) {
            saveButton.textContent = error.message;
          } finally {
            saveButton.disabled = false;
          }
        });

        const deleteButton = document.createElement("button");
        deleteButton.type = "button";
        deleteButton.className = "btn btn-delete";
        deleteButton.textContent = "Borrar";
        deleteButton.addEventListener("click", async () => {
          if (!window.confirm("¿Eliminar este reporte de forma permanente?")) return;

          deleteButton.disabled = true;
          deleteButton.textContent = "Borrando...";
          try {
            const response = await fetch(`/api/reportes/${encodeURIComponent(report._id)}`, {
              method: "DELETE",
              credentials: "same-origin"
            });
            const result = await response.json();
            if (!response.ok) {
              throw new Error(result.message || "No se pudo eliminar el reporte.");
            }

            row.remove();
            updateReportCounts();
            if (!reportList.querySelector(".report-row")) {
              reportList.replaceChildren();
              showEmptyReports();
            }
            applyReportFilters();
          } catch (error) {
            deleteButton.textContent = error.message || "No se pudo eliminar";
            deleteButton.disabled = false;
          }
        });

        actions.append(statusSelect, saveButton, deleteButton);
        row.append(actions);
      }

      reportList.append(row);
    });
    updateReportCounts();
    applyReportFilters();
  }

  function applyReportFilters() {
    const searchTerm = (reportSearch?.value || "").trim().toLocaleLowerCase("es");
    const rows = [...reportList.querySelectorAll(".report-row")];
    let visibleCount = 0;

    rows.forEach((row) => {
      const matchesStatus = activeReportStatus === "all" || row.dataset.status === activeReportStatus;
      const matchesSearch = !searchTerm || row.dataset.search.includes(searchTerm);
      row.hidden = !(matchesStatus && matchesSearch);
      if (!row.hidden) visibleCount += 1;
    });

    const resultCount = document.querySelector("#report-filter-count");
    if (resultCount) {
      resultCount.textContent = rows.length
        ? `Mostrando ${visibleCount} de ${rows.length} reporte(s)`
        : "";
    }

    const noMatches = reportList.querySelector(".report-filter-empty");
    if (rows.length && visibleCount === 0) {
      if (!noMatches) {
        const message = document.createElement("p");
        message.className = "service-desc report-filter-empty";
        message.textContent = "No se encontraron reportes con esos filtros.";
        reportList.append(message);
      }
    } else {
      noMatches?.remove();
    }
  }

  function updateReportCounts() {
    const badges = [...reportList.querySelectorAll(".badge")];
    const active = badges.filter((badge) => badge.textContent !== "Resuelto").length;
    const resolved = badges.filter((badge) => badge.textContent === "Resuelto").length;
    const activeCount = document.querySelector("#active-count");
    const resolvedCount = document.querySelector("#resolved-count");

    if (activeCount) activeCount.textContent = active;
    if (resolvedCount) resolvedCount.textContent = resolved;
  }

  function showEmptyReports() {
    const empty = document.createElement("p");
    empty.className = "service-desc report-list-empty";
    empty.textContent = "Todavía no tienes reportes registrados.";
    reportList.append(empty);
  }

  function badgeClass(status) {
    if (status === "Resuelto") return "badge-done";
    if (status === "En curso") return "badge-progress";
    return "badge-pending";
  }

  document.querySelectorAll(".skip-link").forEach((link) => {
    link.addEventListener("click", () => {
      const target = document.querySelector(link.getAttribute("href"));
      target?.setAttribute("tabindex", "-1");
      target?.focus();
    });
  });
});
