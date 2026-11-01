(function () {
  "use strict";
  var L = window.LiteLLMStudioLogic;
  var $ = function (id) { return document.getElementById(id); };
  var config = window.__WEBAPP_CONFIG__ || {};
  var baseKey = "litellm.studio@" + location.origin + location.pathname;
  var apiBase = L.normalizeBase(config.apiBase || "");
  var apiConfigured = Object.prototype.hasOwnProperty.call(config, "apiBase");
  var models = [];
  var messages = [];
  var providerInfo = { provider: "unknown", name: "Provider", available: false, virtualKeys: false };
  var currentUserKey = "";
  var currentAdminToken = "";
  var busy = false;
  var toastTimer = 0;

  function safeStorage(kind, key, value) {
    try {
      var storage = kind === "local" ? window.localStorage : window.sessionStorage;
      if (arguments.length < 3) return storage.getItem(key);
      if (value == null) storage.removeItem(key);
      else storage.setItem(key, value);
    } catch (e) {
      return null;
    }
    return value;
  }
  function userToken() {
    return currentUserKey || safeStorage("session", baseKey + ".user-key") ||
      safeStorage("local", baseKey + ".user-key") || "";
  }
  function adminToken() { return currentAdminToken || safeStorage("session", baseKey + ".admin-session") || ""; }
  function toast(text) {
    var el = $("toast");
    el.textContent = text;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("show"); }, 2400);
  }
  function showStatus(text, connected) {
    $("status-text").textContent = text;
    $("top-status").classList.toggle("connected", !!connected);
  }
  function apiUrl(path) { return L.apiPath(apiBase, path); }
  function request(path, options) {
    var opts = options || {};
    opts.headers = Object.assign({ "Accept": "application/json" }, opts.headers || {});
    opts.cache = "no-store";
    opts.credentials = "same-origin";
    return fetch(apiUrl(path), opts).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (body) {
        if (!response.ok) {
          var error = new Error(body.message || (body.data && body.data.message) || "Lỗi máy chủ (" + response.status + ")");
          error.code = (body.data && body.data.code) || body.code || "";
          error.status = response.status;
          throw error;
        }
        return body;
      });
    });
  }
  function userHeaders() {
    return { "Authorization": "Bearer " + userToken() };
  }
  function setApiBase(value) {
    apiBase = L.normalizeBase(value);
    apiConfigured = apiConfigured || !!apiBase;
    safeStorage("session", baseKey + ".api-base", apiBase);
    refreshMcpConfig();
  }
  function applyProviderInfo(info) {
    providerInfo = info;
    $("provider-callout").hidden = false;
    $("provider-mode-title").textContent = info.provider === "hive" ?
      "Hive trực tiếp · không cần LiteLLM Proxy" : info.name;
    $("provider-mode-description").textContent = info.credentialHelp;
    $("connection-subtitle").textContent = info.provider === "hive" ?
      "FastAPI chuyển tiếp đến Hive; khóa Hive luôn ở máy chủ." :
      "Xác thực theo chế độ provider đang chạy trên máy chủ.";
    $("user-key-label").textContent = info.credentialLabel;
    $("user-key").placeholder = info.credentialPlaceholder;
    $("user-key-help").textContent = info.credentialHelp;
    $("key-proxy-notice").hidden = !!info.virtualKeys;
    $("admin-login").hidden = !info.virtualKeys;
    $("key-manager").hidden = true;
    $("nav-keys").disabled = false;
    $("nav-keys").title = info.virtualKeys ? "" : "Cấp virtual key cần LiteLLM Proxy";
    $("provider-callout").classList.toggle("provider-callout-unavailable", !info.available);
    refreshMcpConfig();
  }
  function loadProviderInfo() {
    if (!apiConfigured) return Promise.reject(new Error("Nhập địa chỉ backend FastAPI để tải cấu hình provider."));
    return request("litellm/provider").then(function (info) {
      applyProviderInfo(info);
      return info;
    });
  }
  function setConnected(connected) {
    $("send-button").disabled = !connected || busy;
    $("prompt").disabled = !connected || busy;
    $("model-select").disabled = !connected || models.length === 0;
    $("clear-chat").disabled = busy;
  }
  function renderModels(items) {
    models = items.filter(function (item) {
      return item && typeof item.id === "string" && item.id.length <= 128;
    });
    var select = $("model-select");
    var previousModel = select.value || safeStorage("session", baseKey + ".model");
    select.replaceChildren();
    if (!models.length) {
      select.add(new Option("Không có model được cấp quyền", ""));
      $("provider-pill").textContent = "Không có model";
      $("model-count").hidden = true;
      setConnected(false);
      return;
    }
    models.forEach(function (model) {
      select.add(new Option(model.label && model.label !== model.id ? model.label + " · " + model.id : model.id, model.id));
    });
    select.value = models.some(function (model) { return model.id === previousModel; }) ? previousModel : models[0].id;
    updateSelectedModel();
    $("model-count").textContent = models.length + (models.length === 1 ? " model" : " models");
    $("model-count").hidden = false;
    select.onchange = updateSelectedModel;
    setConnected(true);
  }
  function updateSelectedModel() {
    var model = $("model-select").value;
    $("provider-pill").textContent = model ? L.providerName(model) : "Chưa chọn model";
    if (model) safeStorage("session", baseKey + ".model", model);
  }
  function setNote(text, kind) {
    var el = $("connection-note");
    el.textContent = text;
    el.className = "connection-note" + (kind ? " " + kind : "");
  }
  function connect() {
    var base = L.normalizeBase($("api-base").value);
    var key = $("user-key").value.trim();
    if (!base) { setNote("Nhập địa chỉ API của backend trước.", "error"); return; }
    if (!L.isSecureBase(base, location.href)) {
      setNote("Dùng HTTPS cho API; HTTP chỉ được phép với localhost. Không gửi virtual key qua kết nối không an toàn.", "error");
      return;
    }
    if (!key) { setNote("Nhập " + (providerInfo.credentialLabel || "provider key") + " để tiếp tục.", "error"); return; }
    setApiBase(base);
    currentUserKey = "";
    safeStorage("session", baseKey + ".user-key", null);
    safeStorage("local", baseKey + ".user-key", null);
    models = [];
    setConnected(false);
    $("connect-button").disabled = true;
    $("connect-button").textContent = "Đang kiểm tra…";
    showStatus("Đang xác thực…", false);
    setNote("Đang kiểm tra cấu hình provider và tải model…", "");
    loadProviderInfo()
      .then(function (info) {
        if (!info.available) throw new Error("Provider " + info.name + " chưa được cấu hình đầy đủ trên backend.");
        return request("litellm/models", { headers: { "Authorization": "Bearer " + key } });
      })
      .then(function (body) {
        if (!Array.isArray(body.models)) throw new Error("Máy chủ trả danh sách model không hợp lệ.");
        currentUserKey = key;
        safeStorage("session", baseKey + ".user-key", null);
        safeStorage("local", baseKey + ".user-key", null);
        var storage = $("remember-key").checked ? "local" : "session";
        var saved = safeStorage(storage, baseKey + ".user-key", key);
        $("user-key").value = key;
        renderModels(body.models);
        showStatus("Đã kết nối · " + body.models.length + " model", true);
        setNote(saved === null ? "Đã kết nối; trình duyệt chặn lưu trữ nên token chỉ giữ trong bộ nhớ tab này." :
          "Đã kết nối an toàn. Token được giữ " + ($("remember-key").checked ? "trên thiết bị này." : "trong phiên tab này."), "success");
        toast("Đã tải " + body.models.length + " model");
      })
      .catch(function (error) {
        models = [];
        currentUserKey = "";
        setConnected(false);
        showStatus("Kết nối thất bại", false);
        var message = error.message || "Không thể kết nối đến provider.";
        if (error.code === "litellm_key_rejected" && providerInfo.provider === "hive") {
          message = "Master key không khớp LITELLM_MASTER_KEY của FastAPI. Không dùng HIVE_API_KEY ở đây.";
        } else if (error.code === "litellm_key_rejected") {
          message = "Virtual key LiteLLM không hợp lệ hoặc không có quyền truy cập.";
        }
        setNote(message, "error");
      })
      .finally(function () {
        $("connect-button").disabled = false;
        $("connect-button").textContent = "Kết nối & tải model";
      });
  }
  function renderMessages() {
    var box = $("messages");
    box.replaceChildren();
    if (!messages.length) {
      var welcome = document.createElement("div");
      welcome.className = "welcome";
      welcome.id = "welcome";
      var mark = document.createElement("span");
      mark.className = "welcome-mark";
      mark.textContent = "✳";
      var title = document.createElement("h2");
      title.textContent = "Một không gian cho mọi model";
      var description = document.createElement("p");
      description.textContent = "Kết nối gateway của bạn để trò chuyện với model được cấp quyền.";
      welcome.append(mark, title, description);
      box.appendChild(welcome);
      return;
    }
    messages.forEach(function (item) {
      var bubble = document.createElement("div");
      bubble.className = "bubble " + (item.role === "user" ? "user" : "assistant") + (item.error ? " error" : "");
      bubble.textContent = item.content;
      box.appendChild(bubble);
    });
    box.scrollTop = box.scrollHeight;
  }
  function sendMessage(event) {
    event.preventDefault();
    var prompt = $("prompt").value.trim();
    var model = $("model-select").value;
    if (!prompt || !model || busy) return;
    messages.push({ role: "user", content: prompt });
    renderMessages();
    $("prompt").value = "";
    $("char-count").textContent = "0 / 12.000";
    busy = true;
    setConnected(true);
    $("send-button").disabled = true;
    $("send-button").textContent = "Đang trả lời…";
    var turns = messages.slice(-20).map(function (item) { return { role: item.role, content: item.content }; });
    request("litellm/chat", {
      method: "POST",
      headers: Object.assign({ "Content-Type": "application/json" }, userHeaders()),
      body: JSON.stringify({ model: model, messages: turns })
    })
      .then(function (body) {
        if (typeof body.text !== "string" || !body.text.trim()) {
          throw new Error("Model trả về câu trả lời rỗng. Hãy thử lại hoặc chọn model khác.");
        }
        messages.push({ role: "assistant", content: body.text });
      })
      .catch(function (error) {
        messages.push({ role: "assistant", content: error.message || "Không thể gọi model.", error: true });
        $("prompt").value = prompt;
        $("char-count").textContent = prompt.length.toLocaleString("vi-VN") + " / 12.000";
        if (error.code === "litellm_key_rejected" || error.code === "hive_key_rejected") {
          showStatus("Key không hợp lệ", false);
          setNote(providerInfo.provider === "hive" ?
            "Master key không đúng với LITELLM_MASTER_KEY của FastAPI." :
            "Virtual key không hợp lệ hoặc không có quyền dùng provider.", "error");
        }
      })
      .finally(function () {
        busy = false;
        $("send-button").innerHTML = "Gửi <span>↗</span>";
        setConnected(models.length > 0);
        renderMessages();
        $("prompt").focus();
      });
  }
  function refreshMcpConfig() {
    var url = "";
    try { url = new URL(apiUrl("mcp"), location.href).href; } catch (e) { url = apiUrl("mcp"); }
    $("mcp-url").textContent = url || "Nhập địa chỉ API để hiển thị endpoint";
    var keyName = providerInfo.provider === "hive" ? "YOUR_LITELLM_MASTER_KEY" : "YOUR_LITELLM_VIRTUAL_KEY";
    $("mcp-config").textContent = JSON.stringify(L.mcpConfig(url, keyName), null, 2);
    $("mcp-key-hint").textContent = providerInfo.provider === "hive" ?
      "Dùng LITELLM_MASTER_KEY của FastAPI; tuyệt đối không dùng Hive API key." :
      "Thay placeholder bằng LiteLLM virtual key của bạn.";
    $("mcp-security-hint").textContent = providerInfo.provider === "hive" ?
      "Hive API key luôn ở backend. Bảo vệ master key và chỉ kết nối qua HTTPS khi dùng từ xa." :
      "Không đưa master key của proxy vào client. Kết nối yêu cầu HTTPS khi dùng từ xa.";
  }
  function copyText(text, label) {
    if (!navigator.clipboard || !navigator.clipboard.writeText) { toast("Trình duyệt không hỗ trợ sao chép tự động"); return; }
    navigator.clipboard.writeText(text).then(function () { toast(label + " đã sao chép"); }, function () { toast("Không thể sao chép — hãy chọn và sao chép thủ công"); });
  }
  function switchPage(name) {
    document.querySelectorAll(".nav-item").forEach(function (button) {
      button.classList.toggle("active", button.dataset.page === name);
    });
    document.querySelectorAll(".page").forEach(function (page) {
      var active = page.id === "page-" + name;
      page.classList.toggle("active", active);
      page.hidden = !active;
    });
    var titles = { chat: "Chat playground", mcp: "MCP server", keys: "Quản lý API key" };
    $("page-title").textContent = titles[name] || titles.chat;
    if (name === "keys" && providerInfo.virtualKeys && adminToken()) showKeyManager();
  }
  function showKeyManager() {
    $("admin-login").hidden = true;
    $("key-manager").hidden = false;
    loadAdminModels();
  }
  function loadAdminModels() {
    $("admin-model-count").textContent = "Đang tải…";
    request("litellm/admin/models", { headers: { "X-Admin-Session": adminToken() } })
      .then(function (body) { renderAdminModels(body.models || []); })
      .catch(function (error) {
        $("admin-model-count").textContent = error.message || "Không tải được model.";
        if (error.status === 403) {
          currentAdminToken = "";
          safeStorage("session", baseKey + ".admin-session", null);
          $("admin-login").hidden = false;
          $("key-manager").hidden = true;
        }
      });
  }
  function renderAdminModels(items) {
    var box = $("admin-models");
    box.replaceChildren();
    items.forEach(function (model) {
      if (!model || typeof model.id !== "string" || !model.id) return;
      var label = document.createElement("label");
      label.className = "model-option";
      var check = document.createElement("input");
      check.type = "checkbox";
      check.name = "allowed-model";
      check.value = model.id;
      var title = document.createElement("span");
      title.textContent = model.label && model.label !== model.id ? model.label + " · " + model.id : model.id;
      label.append(check, title);
      box.appendChild(label);
    });
    $("admin-model-count").textContent = items.length ? items.length + " model trên proxy" : "Proxy chưa cấu hình model.";
  }
  function adminLogin() {
    var key = $("admin-key").value.trim();
    if (!key) { $("admin-message").textContent = "Nhập khóa quản trị."; return; }
    $("admin-login-button").disabled = true;
    $("admin-message").textContent = "Đang xác thực…";
    fetch(apiUrl("courses/admin/verify"), {
      method: "POST",
      headers: { "X-Admin-Key": key, "Accept": "application/json" },
      cache: "no-store"
    }).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (body) {
        if (!response.ok) throw new Error(body.message || "Không xác thực được khóa quản trị.");
        return body;
      });
    }).then(function (body) {
      if (!body.session) throw new Error("Máy chủ không cấp phiên quản trị.");
      currentAdminToken = body.session;
      var saved = safeStorage("session", baseKey + ".admin-session", body.session);
      $("admin-key").value = "";
      $("admin-message").textContent = saved === null ?
        "Đã mở khóa; trình duyệt chặn lưu trữ nên phiên chỉ giữ trong bộ nhớ tab này." :
        "Đã mở khóa quản trị trong phiên tab này.";
      showKeyManager();
    }).catch(function (error) {
      $("admin-message").textContent = error.message;
    }).finally(function () { $("admin-login-button").disabled = false; });
  }
  function createKey(event) {
    event.preventDefault();
    var selected = Array.prototype.slice.call(document.querySelectorAll('input[name="allowed-model"]:checked'))
      .map(function (item) { return item.value; });
    if (!selected.length) { $("key-message").textContent = "Chọn ít nhất một model."; return; }
    var body = { alias: $("key-alias").value.trim(), models: selected, duration: $("key-duration").value };
    var budget = $("key-budget").value.trim();
    if (budget) body.maxBudget = Number(budget);
    $("create-key-button").disabled = true;
    $("key-message").textContent = "Đang tạo token…";
    $("issued-key").hidden = true;
    request("litellm/admin/keys", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Admin-Session": adminToken() },
      body: JSON.stringify(body)
    }).then(function (result) {
      $("issued-key-value").textContent = result.key;
      $("issued-key").hidden = false;
      $("key-message").textContent = "Đã tạo key " + result.alias + " cho " + result.models.length + " model.";
      $("key-alias").value = "";
      $("key-budget").value = "";
      document.querySelectorAll('input[name="allowed-model"]:checked').forEach(function (item) { item.checked = false; });
      $("issued-key").scrollIntoView({ behavior: "smooth", block: "nearest" });
    }).catch(function (error) {
      $("key-message").textContent = error.message;
      if (error.status === 403) {
        currentAdminToken = "";
        safeStorage("session", baseKey + ".admin-session", null);
        $("admin-login").hidden = false;
        $("key-manager").hidden = true;
      }
    }).finally(function () { $("create-key-button").disabled = false; });
  }
  function start() {
    var savedBase = safeStorage("session", baseKey + ".api-base");
    if (savedBase) {
      apiBase = L.normalizeBase(savedBase);
      apiConfigured = true;
    }
    $("api-base").value = apiBase;
    refreshMcpConfig();
    document.querySelectorAll(".nav-item").forEach(function (button) {
      button.addEventListener("click", function () { switchPage(button.dataset.page); });
    });
    $("api-base").addEventListener("change", function () { setApiBase($("api-base").value); });
    $("user-key").addEventListener("keydown", function (event) {
      if (event.key === "Enter") { event.preventDefault(); connect(); }
    });
    $("toggle-key").addEventListener("click", function () {
      $("user-key").type = $("user-key").type === "password" ? "text" : "password";
      var isVisible = $("user-key").type === "text";
      $("toggle-key").setAttribute("aria-pressed", String(isVisible));
      $("toggle-key").setAttribute("aria-label", isVisible ? "Ẩn khóa" : "Hiện khóa");
    });
    $("clear-credential").addEventListener("click", function () {
      currentUserKey = "";
      models = [];
      $("user-key").value = "";
      safeStorage("session", baseKey + ".user-key", null);
      safeStorage("local", baseKey + ".user-key", null);
      safeStorage("session", baseKey + ".model", null);
      renderModels([]);
      showStatus("Đã ngắt kết nối", false);
      setNote("Đã xóa khóa khỏi bộ nhớ tab và thiết bị.", "success");
      $("user-key").focus();
    });
    $("connect-button").addEventListener("click", connect);
    $("chat-form").addEventListener("submit", sendMessage);
    $("prompt").addEventListener("input", function () {
      $("char-count").textContent = $("prompt").value.length.toLocaleString("vi-VN") + " / 12.000";
    });
    $("prompt").addEventListener("keydown", function (event) {
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") sendMessage(event);
    });
    $("clear-chat").addEventListener("click", function () {
      messages = [];
      renderMessages();
    });
    $("copy-url").addEventListener("click", function () { copyText($("mcp-url").textContent, "Endpoint"); });
    $("copy-config").addEventListener("click", function () { copyText($("mcp-config").textContent, "Cấu hình MCP"); });
    $("admin-login-button").addEventListener("click", adminLogin);
    $("admin-key").addEventListener("keydown", function (event) { if (event.key === "Enter") adminLogin(); });
    $("reload-admin-models").addEventListener("click", loadAdminModels);
    $("admin-logout").addEventListener("click", function () {
      currentAdminToken = "";
      safeStorage("session", baseKey + ".admin-session", null);
      $("admin-login").hidden = false;
      $("key-manager").hidden = true;
      $("admin-message").textContent = "Đã khóa lại.";
    });
    $("key-form").addEventListener("submit", createKey);
    $("copy-issued-key").addEventListener("click", function () { copyText($("issued-key-value").textContent, "Virtual key"); });
    var savedKey = userToken();
    loadProviderInfo().then(function () {
      if (savedKey) {
        $("user-key").value = savedKey;
        $("remember-key").checked = !!safeStorage("local", baseKey + ".user-key");
        connect();
      }
    }).catch(function () {
      showStatus("Không tải được cấu hình", false);
      setNote("Không tải được cấu hình provider. Kiểm tra địa chỉ API rồi thử kết nối lại.", "error");
      if (!apiConfigured) {
        applyProviderInfo({
          provider: "unknown",
          name: "Chưa kết nối backend",
          credentialLabel: "Provider key",
          credentialPlaceholder: "Nhập địa chỉ API trước",
          credentialHelp: "Nhập URL backend FastAPI ở trên để nhận đúng hướng dẫn khóa cho provider.",
          virtualKeys: false,
          available: false
        });
        $("key-proxy-title").textContent = "Kết nối backend để quản lý key";
        $("key-proxy-description").textContent = "Studio cần biết provider đang chạy trước khi hiển thị lựa chọn xác thực và khả năng cấp virtual key.";
      }
    });
  }
  start();
})();
