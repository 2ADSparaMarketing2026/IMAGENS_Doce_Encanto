
const API_BASE = "https://doce-encanto-api.site-marketing-ads2026.workers.dev";
const TOKEN_KEY = "doce_encanto_images_token";
const PAGE_SIZE = 40;

const $ = (id) => document.getElementById(id);

const state = {
  token: sessionStorage.getItem(TOKEN_KEY),
  files: [],
  folders: [],
  currentFolder: "/",
  activeView: "home",
  nextPage: 0,
  hasMore: false,
  pendingDelete: null,
  searchTimer: null
};

// ========================================
// MENSAGENS
// ========================================

function setMessage(id, message, isError = true) {
  const el = $(id);
  if (!el) return;

  el.textContent = message || "";
  el.style.color = isError ? "var(--danger)" : "#4d8967";
}

// ========================================
// AUTENTICAÇÃO E API
// ========================================

function authHeaders() {
  return {
    Authorization: `Bearer ${state.token}`
  };
}

async function api(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      ...(options.headers || {}),
      ...(state.token ? authHeaders() : {})
    }
  });

  let data = {};

  try {
    data = await response.json();
  } catch (_) {}

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      logout(false);
    }

    throw new Error(
      data.error ||
      data.message ||
      `Falha na API (${response.status}).`
    );
  }

  return data;
}

function showLibrary(show) {
  $("loginPanel").classList.toggle("hidden", show);
  $("libraryPanel").classList.toggle("hidden", !show);
  $("logoutButton").classList.toggle("hidden", !show);
}

function logout(showMessage = true) {
  state.token = null;
  state.files = [];
  state.folders = [];
  state.currentFolder = "/";

  sessionStorage.removeItem(TOKEN_KEY);

  showLibrary(false);

  if (showMessage) {
    setMessage("loginMessage", "Você saiu da biblioteca.", false);
  }
}

async function login(password) {
  const button = $("loginButton");

  button.disabled = true;
  button.textContent = "Verificando...";

  setMessage("loginMessage", "");

  try {
    const response = await fetch(`${API_BASE}/api/images/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        secret: password
      })
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.token) {
      throw new Error(
        data.error || "Não foi possível autenticar."
      );
    }

    state.token = data.token;

    sessionStorage.setItem(TOKEN_KEY, data.token);

    $("passwordInput").value = "";

    state.currentFolder = "/";

    showLibrary(true);

    await loadFolders("/");
    await loadFiles(true);

  } catch (error) {
    setMessage("loginMessage", error.message);

    state.token = null;

    sessionStorage.removeItem(TOKEN_KEY);

    showLibrary(false);

  } finally {
    button.disabled = false;
    button.innerHTML = 'Entrar na biblioteca <span>→</span>';
  }
}

// ========================================
// NAVEGAÇÃO DAS PASTAS
// ========================================

function normalizePath(path) {
  if (!path || path === "/") return "/";

  let normalized = String(path).trim();

  if (!normalized.startsWith("/")) {
    normalized = "/" + normalized;
  }

  return normalized.replace(/\/+$/, "");
}

function getFolderPath(folder) {
  if (typeof folder === "string") {
    return normalizePath(folder);
  }

  return normalizePath(
    folder.folderPath ||
    folder.path ||
    folder.name ||
    ""
  );
}

function getFolderName(folder) {
  if (typeof folder === "string") {
    return folder.split("/").filter(Boolean).pop() || folder;
  }

  return (
    folder.name ||
    getFolderPath(folder).split("/").filter(Boolean).pop() ||
    "Pasta sem nome"
  );
}

function ensureFolderBrowser() {
  let browser = $("folderBrowser");

  if (browser) return browser;

  browser = document.createElement("section");
  browser.id = "folderBrowser";

  browser.style.marginBottom = "24px";

  const folderSelect = $("folderSelect");

  if (folderSelect && folderSelect.parentElement) {
    folderSelect.parentElement.insertAdjacentElement(
      "afterend",
      browser
    );
  } else {
    $("imageGrid").parentElement.insertBefore(
      browser,
      $("imageGrid")
    );
  }

  return browser;
}

function renderFolderBrowser() {
  const browser = ensureFolderBrowser();

  browser.innerHTML = "";

  const header = document.createElement("div");

  header.style.display = "flex";
  header.style.alignItems = "center";
  header.style.justifyContent = "space-between";
  header.style.flexWrap = "wrap";
  header.style.gap = "12px";
  header.style.marginBottom = "16px";

  const title = document.createElement("h3");

  title.textContent = "Pastas";
  title.style.margin = "0";

  const count = document.createElement("span");

  count.textContent = `${state.folders.length} pasta(s)`;
  count.style.fontSize = "13px";
  count.style.color = "var(--muted, #888)";

  header.append(title, count);

  browser.appendChild(header);

  // CAMINHO DE NAVEGAÇÃO

  const breadcrumb = document.createElement("div");

  breadcrumb.style.display = "flex";
  breadcrumb.style.alignItems = "center";
  breadcrumb.style.flexWrap = "wrap";
  breadcrumb.style.gap = "8px";
  breadcrumb.style.marginBottom = "18px";
  breadcrumb.style.fontSize = "14px";

  const rootButton = document.createElement("button");

  rootButton.type = "button";
  rootButton.textContent = "Todas as pastas";
  rootButton.className = "secondary-button";

  rootButton.addEventListener("click", () => {
    navigateFolder("/");
  });

  breadcrumb.appendChild(rootButton);

  const segments = state.currentFolder
    .split("/")
    .filter(Boolean);

  let accumulatedPath = "";

  for (const segment of segments) {
    const separator = document.createElement("span");

    separator.textContent = "›";

    breadcrumb.appendChild(separator);

    accumulatedPath += "/" + segment;

    const currentPath = accumulatedPath;

    const button = document.createElement("button");

    button.type = "button";
    button.textContent = segment;
    button.className = "secondary-button";

    button.addEventListener("click", () => {
      navigateFolder(currentPath);
    });

    breadcrumb.appendChild(button);
  }

  browser.appendChild(breadcrumb);

  // PASTA PAI

  if (state.currentFolder !== "/") {
    const parentButton = document.createElement("button");

    parentButton.type = "button";
    parentButton.textContent = "← Voltar uma pasta";
    parentButton.className = "secondary-button";

    parentButton.style.marginBottom = "16px";

    parentButton.addEventListener("click", () => {
      const parts = state.currentFolder
        .split("/")
        .filter(Boolean);

      parts.pop();

      navigateFolder(
        parts.length ? "/" + parts.join("/") : "/"
      );
    });

    browser.appendChild(parentButton);
  }

  // GRADE DE PASTAS

  const grid = document.createElement("div");

  grid.style.display = "grid";
  grid.style.gridTemplateColumns =
    "repeat(auto-fill, minmax(150px, 1fr))";
  grid.style.gap = "12px";

  for (const folder of state.folders) {
    const path = getFolderPath(folder);
    const name = getFolderName(folder);

    if (!path) continue;

    const card = document.createElement("button");

    card.type = "button";
    card.className = "secondary-button";

    card.style.display = "flex";
    card.style.flexDirection = "column";
    card.style.alignItems = "center";
    card.style.justifyContent = "center";
    card.style.gap = "10px";
    card.style.padding = "20px 12px";
    card.style.minHeight = "115px";
    card.style.cursor = "pointer";
    card.style.borderRadius = "12px";

    const icon = document.createElement("span");

    icon.textContent = "📁";
    icon.style.fontSize = "34px";

    const label = document.createElement("strong");

    label.textContent = name;
    label.style.fontSize = "14px";
    label.style.textAlign = "center";
    label.style.overflowWrap = "anywhere";

    card.append(icon, label);

    card.addEventListener("click", () => {
      navigateFolder(path);
    });

    grid.appendChild(card);
  }

  if (state.folders.length === 0) {
    const empty = document.createElement("p");

    empty.textContent = "Nenhuma subpasta encontrada.";
    empty.style.color = "var(--muted, #888)";
    empty.style.fontSize = "14px";

    grid.appendChild(empty);
  }

  browser.appendChild(grid);
}

async function navigateFolder(path) {
  state.currentFolder = normalizePath(path);

  const select = $("folderSelect");

  if (select) {
    select.value = "";
  }

  showView("folderFiles");

  $("sectionTitle").textContent =
    getFolderNameFromPath(state.currentFolder);

  await loadFolders(state.currentFolder);
  await loadFiles(true);
}

function getFolderNameFromPath(path) {
  return path.split("/").filter(Boolean).pop() || "Todas as imagens";
}

// ========================================
// CARREGAR PASTAS DO IMAGEKIT
// ========================================

async function loadFolders(path = state.currentFolder) {
  try {
    const params = new URLSearchParams({
      path: normalizePath(path)
    });

    const data = await api(
      `/api/images/folders?${params.toString()}`
    );

    state.folders = Array.isArray(data.folders)
      ? data.folders
      : [];

    // Mantém o seletor antigo funcionando.

    const select = $("folderSelect");

    if (select) {
      const currentValue = select.value;

      select.innerHTML =
        '<option value="">Todas as pastas</option>';

      for (const folder of state.folders) {
        const folderPath = getFolderPath(folder);

        if (!folderPath) continue;

        const option = document.createElement("option");

        option.value = folderPath;
        option.textContent = getFolderName(folder);

        select.appendChild(option);
      }

      select.value = currentValue;
    }

    $("folderCount").textContent = state.folders.length;

    renderFolderBrowser();

  } catch (error) {
    $("folderCount").textContent = "—";

    console.error("Erro ao carregar pastas:", error);

    const browser = ensureFolderBrowser();

    browser.innerHTML = "";

    const message = document.createElement("p");

    message.textContent =
      "Não foi possível carregar as pastas: " + error.message;

    message.style.color = "var(--danger)";

    browser.appendChild(message);
  }
}

// ========================================
// CARREGAR IMAGENS
// ========================================

async function loadFiles(reset = false) {
  if (reset) {
    state.files = [];
    state.nextPage = 0;

    $("imageGrid").innerHTML = "";
  }

  $("loadingState").classList.remove("hidden");
  $("libraryError").classList.add("hidden");
  $("emptyState").classList.add("hidden");
  $("loadMoreButton").classList.add("hidden");

  try {
    const params = new URLSearchParams({
      skip: String(state.nextPage),
      limit: String(PAGE_SIZE)
    });

    // Pasta atual.

    if (state.currentFolder !== "/") {
      params.set("path", state.currentFolder);
    }

    // Pesquisa.

    const search = $("searchInput").value.trim();

    if (search) {
      params.set("search", search);
    }

    const data = await api(
      `/api/images/files?${params.toString()}`
    );

    const files = Array.isArray(data.files)
      ? data.files
      : [];

    state.files = reset
      ? files
      : state.files.concat(files);

    state.hasMore =
      data.hasMore === true ||
      files.length === PAGE_SIZE;

    renderFiles(files, !reset);

    $("totalCount").textContent =
      data.total ?? state.files.length;

    $("resultsInfo").textContent =
      `${state.files.length} arquivo(s) exibido(s)`;

    $("loadingState").classList.add("hidden");

    $("emptyState").classList.toggle(
      "hidden",
      state.files.length > 0
    );

    $("loadMoreButton").classList.toggle(
      "hidden",
      !state.hasMore
    );

  } catch (error) {
    $("loadingState").classList.add("hidden");

    $("libraryError").textContent = error.message;

    $("libraryError").classList.remove("hidden");
  }
}

// ========================================
// EXIBIR IMAGENS
// ========================================

function renderFiles(files, append = false) {
  const grid = $("imageGrid");

  if (!append) {
    grid.innerHTML = "";
  }

  for (const file of files) {
    const id = file.fileId || file.id;

    const name =
      file.name ||
      file.filePath ||
      "Imagem sem nome";

    const url =
      file.url ||
      file.thumbnailUrl ||
      "";

    const path =
      file.filePath ||
      file.folder ||
      "/";

    const card = document.createElement("article");

    card.className = "image-card";

    const preview = document.createElement("div");

    preview.className = "image-preview";

    const img = document.createElement("img");

    img.src = file.thumbnailUrl || url;
    img.alt = name;
    img.loading = "lazy";

    img.onerror = () => {
      img.style.display = "none";
      preview.textContent = "Prévia indisponível";
    };

    preview.appendChild(img);

    const meta = document.createElement("div");

    meta.className = "image-meta";

    const title = document.createElement("div");

    title.className = "image-name";
    title.textContent = name;
    title.title = name;

    const folderText = document.createElement("div");

    folderText.className = "image-path";
    folderText.textContent = path;
    folderText.title = path;

    const actions = document.createElement("div");

    actions.className = "image-actions";

    const copy = document.createElement("button");

    copy.className = "secondary-button";
    copy.type = "button";
    copy.textContent = "Copiar URL";

    copy.addEventListener("click", () => {
      copyUrl(url);
    });

    const del = document.createElement("button");

    del.className = "delete-button";
    del.type = "button";
    del.textContent = "Excluir";
    del.disabled = !id;

    del.addEventListener("click", () => {
      openDelete(file);
    });

    actions.append(copy, del);

    meta.append(title, folderText, actions);

    card.append(preview, meta);

    grid.appendChild(card);
  }
}

// ========================================
// COPIAR URL
// ========================================

function copyUrl(url) {
  if (!url) {
    return toast("URL não disponível.");
  }

  navigator.clipboard.writeText(url)
    .then(() => toast("URL copiada!"))
    .catch(() => toast("Não foi possível copiar a URL."));
}

// ========================================
// EXCLUSÃO DE IMAGENS
// ========================================

function openDelete(file) {
  state.pendingDelete = file;

  $("deletePreview").src =
    file.thumbnailUrl ||
    file.url ||
    "";

  $("deleteName").textContent =
    file.name ||
    "Imagem sem nome";

  $("deleteId").textContent =
    `ID: ${file.fileId || file.id || "não disponível"}`;

  setMessage("deleteMessage", "");

  $("confirmDelete").disabled = false;

  $("confirmDelete").textContent =
    "Excluir definitivamente";

  $("deleteModal").classList.remove("hidden");
}

function closeDelete() {
  $("deleteModal").classList.add("hidden");

  state.pendingDelete = null;
}

async function deleteFile() {
  if (!state.pendingDelete) return;

  const file = state.pendingDelete;

  const fileId = file.fileId || file.id;

  const button = $("confirmDelete");

  button.disabled = true;
  button.textContent = "Excluindo...";

  setMessage("deleteMessage", "");

  try {
    await api(
      `/api/images/files/${encodeURIComponent(fileId)}`,
      {
        method: "DELETE"
      }
    );

    closeDelete();

    toast("Imagem excluída do ImageKit.");

    await loadFiles(true);

  } catch (error) {
    setMessage("deleteMessage", error.message);

    button.disabled = false;

    button.textContent =
      "Excluir definitivamente";
  }
}

// ========================================
// NOTIFICAÇÕES
// ========================================

function toast(message) {
  $("toast").textContent = message;

  $("toast").classList.remove("hidden");

  clearTimeout(toast.timer);

  toast.timer = setTimeout(() => {
    $("toast").classList.add("hidden");
  }, 3000);
}

// ========================================
// EVENTOS
// ========================================

$("loginForm").addEventListener("submit", (event) => {
  event.preventDefault();

  login($("passwordInput").value.trim());
});

$("togglePassword").addEventListener("click", () => {
  const input = $("passwordInput");

  input.type =
    input.type === "password"
      ? "text"
      : "password";
});

$("logoutButton").addEventListener("click", () => {
  logout();
});

$("refreshButton").addEventListener("click", async () => {
  await loadFolders(state.currentFolder);
  await loadFiles(true);
});

// Seleção de pasta pelo seletor existente.

$("folderSelect").addEventListener("change", async () => {
  const selected = $("folderSelect").value;

  if (selected) {
    await navigateFolder(selected);
  } else {
    await navigateFolder("/");
  }
});

// Pesquisa.

$("searchInput").addEventListener("input", () => {
  clearTimeout(state.searchTimer);

  state.searchTimer = setTimeout(() => {
    loadFiles(true);
  }, 350);
});

// Paginação.

$("loadMoreButton").addEventListener("click", () => {
  state.nextPage += PAGE_SIZE;

  loadFiles(false);
});

// Exclusão.

$("cancelDelete").addEventListener("click", closeDelete);

$("confirmDelete").addEventListener("click", deleteFile);

$("deleteModal").addEventListener("click", (event) => {
  if (event.target === $("deleteModal")) {
    closeDelete();
  }
});

// Navegação principal.

$("navAll").addEventListener("click", async () => {
  state.currentFolder = "/";

  $("folderSelect").value = "";

  showView("home");

  await loadFiles(true);
});

$("navFolders").addEventListener("click", async () => {
  state.currentFolder = "/";

  $("folderSelect").value = "";

  showView("folders");

  await loadFolders("/");
});

// ========================================
// INICIALIZAÇÃO
// ========================================

if (state.token) {
  showLibrary(true);

  state.currentFolder = "/";

  showView("home");

  loadFiles(true);
  loadFolders("/");
} else {
  showLibrary(false);
}
function showView(view) {
  state.activeView = view;

  const browser = ensureFolderBrowser();

  // Pastas só aparecem na seção Pastas.
  browser.classList.toggle("hidden", view !== "folders");

  // Imagens aparecem no início ou dentro de uma pasta.
  $("imageGrid").classList.toggle("hidden", view === "folders");

  $("loadingState").classList.toggle("hidden", view === "folders");
  $("emptyState").classList.toggle("hidden", view === "folders");
  $("loadMoreButton").classList.toggle("hidden", view === "folders");

  if (view === "home") {
    $("sectionTitle").textContent = "Todas as imagens";
  }

  if (view === "folders") {
    $("sectionTitle").textContent = "Pastas";
  }
}