// Online Voting App - frontend connected to the Express + JSON file backend.
const API_BASE = "/api";
const $ = (selector) => document.querySelector(selector);

let candidates = [];
let election = null;
let isAdminUnlocked = false;
let adminPin = sessionStorage.getItem("votenowAdminPin") || "";
let selectedCandidateId = null;
let toastTimer = null;

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  })[char]);
}
function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2800);
}
async function api(path, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (adminPin) headers["x-admin-pin"] = adminPin;
  const response = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.message || `Request failed (${response.status})`);
  return payload;
}
function statusNow() {
  if (!election) return "loading";
  const now = Date.now();
  const start = new Date(election.startAt).getTime();
  const end = new Date(election.endAt).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return "invalid";
  if (now < start) return "upcoming";
  if (now > end) return "ended";
  return "open";
}
function toDateTimeLocal(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
function renderStatus() {
  const status = statusNow();
  const content = {
    open: ["Voting is open", "Voting is currently open. Cast your vote before the deadline.", "TIME REMAINING"],
    upcoming: ["Voting has not started", "Voting will open at the scheduled start time.", "TIME UNTIL VOTING"],
    ended: ["Voting has ended", "The voting period has ended. Final results are now available.", "VOTING CLOSED"],
    invalid: ["Schedule not set", "The admin must set a valid voting period.", "VOTING SCHEDULE"],
    loading: ["Connecting…", "Loading election details…", "ELECTION STATUS"]
  }[status];
  $("#headerStatus").textContent = content[0];
  $("#headerStatus").className = "status-pill" + (["ended", "invalid"].includes(status) ? " closed" : "");
  $("#periodMessage").textContent = content[1];
  $("#countdownLabel").textContent = content[2];
  $("#voterNotice").textContent = content[1];
  $("#voterNotice").className = "notice " + (status === "open" ? "success" : "warning");
  $("#adminStatus").textContent = isAdminUnlocked ? "Admin unlocked" : "Admin locked";
}
function renderCountdown() {
  if (!election) { $("#countdown").textContent = "--:--:--"; return; }
  const status = statusNow();
  if (status === "ended" || status === "invalid") {
    $("#countdown").textContent = status === "ended" ? "00:00:00" : "--:--:--";
    return;
  }
  const target = new Date(status === "upcoming" ? election.startAt : election.endAt).getTime();
  const remaining = Math.max(0, target - Date.now());
  const days = Math.floor(remaining / 86400000);
  const hours = Math.floor((remaining % 86400000) / 3600000);
  const minutes = Math.floor((remaining % 3600000) / 60000);
  const seconds = Math.floor((remaining % 60000) / 1000);
  $("#countdown").textContent = (days ? `${days}d ` : "") +
    [hours, minutes, seconds].map(n => String(n).padStart(2, "0")).join(":");
}
function renderCandidates() {
  const grid = $("#candidateGrid");
  $("#candidateCount").textContent = `${candidates.length} candidate${candidates.length === 1 ? "" : "s"}`;
  if (!candidates.length) {
    grid.innerHTML = '<div class="panel"><p class="muted">No candidates have been added yet.</p></div>';
    return;
  }
  const status = statusNow();
  grid.innerHTML = candidates.map(candidate => {
    const initials = candidate.name.trim().split(/\s+/).slice(0, 2).map(p => p[0]).join("").toUpperCase();
    const disabled = status !== "open";
    return `<article class="candidate-card">
      <div class="avatar">${escapeHTML(initials)}</div>
      <h3>${escapeHTML(candidate.name)}</h3>
      <p>${escapeHTML(candidate.description)}</p>
      <button class="button primary" data-action="vote" data-id="${escapeHTML(candidate._id)}" ${disabled ? "disabled" : ""}>
        ${status === "open" ? "Vote for this candidate" : status === "upcoming" ? "Voting not started" : "Voting closed"}
      </button>
    </article>`;
  }).join("");
}
function renderResultRows(targetSelector, rows, total) {
  const target = $(targetSelector);
  if (!rows || !rows.length) {
    target.innerHTML = '<p class="muted">No candidates to display.</p>';
    return;
  }
  const max = Math.max(1, ...rows.map(row => row.voteCount));
  target.innerHTML = rows.map(row => `
    <div class="result-row">
      <strong>${escapeHTML(row.name)}</strong>
      <div class="bar-track"><div class="bar-fill" style="width:${(row.voteCount / max) * 100}%"></div></div>
      <strong>${row.voteCount}</strong>
    </div>`).join("") + `<p class="muted small">Total votes: ${total}</p>`;
}
async function loadVoterResults() {
  const panel = $("#resultsPanel");
  if (statusNow() !== "ended") { panel.classList.add("hidden"); return; }
  panel.classList.remove("hidden");
  try {
    const result = await api("/results");
    renderResultRows("#finalResults", result.results, result.totalVotes);
  } catch (error) {
    $("#finalResults").textContent = error.message;
  }
}
async function renderAdmin() {
  $("#adminLogin").classList.toggle("hidden", isAdminUnlocked);
  $("#adminDashboard").classList.toggle("hidden", !isAdminUnlocked);
  if (!isAdminUnlocked) return;
  try {
    const [adminData, result] = await Promise.all([
      api("/admin/dashboard"),
      api("/admin/results")
    ]);
    $("#statCandidates").textContent = adminData.candidateCount;
    $("#statVotes").textContent = adminData.totalVotes;
    $("#statStatus").textContent = statusNow() === "open" ? "Open" : statusNow();
    $("#adminCandidateList").innerHTML = adminData.candidates.map(candidate => `
      <div class="admin-item">
        <div><strong>${escapeHTML(candidate.name)}</strong><small>${candidate.voteCount} vote(s)</small></div>
        <button class="remove-button" data-action="delete" data-id="${escapeHTML(candidate._id)}" type="button">Delete</button>
      </div>`).join("") || '<p class="muted small">No candidates added.</p>';
    renderResultRows("#adminResults", result.results, result.totalVotes);
    $("#startDate").value = toDateTimeLocal(adminData.election.startAt);
    $("#endDate").value = toDateTimeLocal(adminData.election.endAt);
  } catch (error) {
    if (error.message.toLowerCase().includes("admin")) {
      isAdminUnlocked = false;
      sessionStorage.removeItem("votenowAdminPin");
      adminPin = "";
      renderAdmin();
    } else {
      showToast(error.message);
    }
  }
}
async function refreshApp() {
  try {
    const [candidateData, electionData] = await Promise.all([
      api("/candidates"),
      api("/election")
    ]);
    candidates = candidateData.candidates;
    election = electionData.election;
    renderStatus();
    renderCountdown();
    renderCandidates();
    await loadVoterResults();
    await renderAdmin();
  } catch (error) {
    $("#voterNotice").textContent = `Cannot connect to backend: ${error.message}. Make sure the backend is running.`;
    $("#voterNotice").className = "notice warning";
    $("#headerStatus").textContent = "Backend unavailable";
    $("#countdown").textContent = "--:--:--";
  }
}
function openVoteModal(candidateId) {
  if (statusNow() !== "open") { showToast("Voting is not open right now."); return; }
  const candidate = candidates.find(item => item._id === candidateId);
  if (!candidate) return;
  selectedCandidateId = candidateId;
  $("#modalCandidate").textContent = `You selected: ${candidate.name}`;
  $("#voterId").value = "";
  $("#voteError").textContent = "";
  $("#voteModal").classList.remove("hidden");
  $("#voterId").focus();
}
function closeVoteModal() {
  $("#voteModal").classList.add("hidden");
  selectedCandidateId = null;
}

document.querySelectorAll("[data-view]").forEach(button => {
  button.addEventListener("click", () => {
    document.querySelectorAll("[data-view]").forEach(item => item.classList.remove("active"));
    button.classList.add("active");
    document.querySelectorAll(".view").forEach(view => view.classList.add("hidden"));
    $("#" + button.dataset.view).classList.remove("hidden");
    refreshApp();
  });
});
document.addEventListener("click", async event => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const { action, id } = button.dataset;
  if (action === "vote") openVoteModal(id);
  if (action === "delete") {
    const candidate = candidates.find(item => item._id === id);
    if (!candidate || !confirm(`Delete ${candidate.name}?`)) return;
    try {
      await api(`/admin/candidates/${id}`, { method: "DELETE" });
      showToast("Candidate deleted.");
      await refreshApp();
    } catch (error) { showToast(error.message); }
  }
});
$("#closeModal").addEventListener("click", closeVoteModal);
$("#voteModal").addEventListener("click", event => {
  if (event.target.id === "voteModal") closeVoteModal();
});
$("#voteForm").addEventListener("submit", async event => {
  event.preventDefault();
  const voterId = $("#voterId").value.trim();
  if (!voterId) { $("#voteError").textContent = "Please enter your voter ID."; return; }
  try {
    await api("/votes", {
      method: "POST",
      body: JSON.stringify({ voterId, candidateId: selectedCandidateId })
    });
    closeVoteModal();
    showToast("Your vote has been recorded. Thank you!");
    await refreshApp();
  } catch (error) { $("#voteError").textContent = error.message; }
});
$("#loginForm").addEventListener("submit", async event => {
  event.preventDefault();
  const pin = $("#adminPin").value;
  try {
    await api("/admin/login", { method: "POST", headers: { "x-admin-pin": pin }, body: JSON.stringify({}) });
    adminPin = pin;
    sessionStorage.setItem("votenowAdminPin", pin);
    isAdminUnlocked = true;
    $("#adminPin").value = "";
    $("#loginError").textContent = "";
    await refreshApp();
    showToast("Admin dashboard unlocked.");
  } catch (error) { $("#loginError").textContent = error.message; }
});
$("#lockAdmin").addEventListener("click", () => {
  isAdminUnlocked = false;
  adminPin = "";
  sessionStorage.removeItem("votenowAdminPin");
  renderAdmin();
  showToast("Admin dashboard locked.");
});
$("#candidateForm").addEventListener("submit", async event => {
  event.preventDefault();
  const name = $("#candidateName").value.trim();
  const description = $("#candidateDescription").value.trim();
  if (!name || !description) return;
  try {
    await api("/admin/candidates", { method: "POST", body: JSON.stringify({ name, description }) });
    $("#candidateForm").reset();
    showToast("Candidate added successfully.");
    await refreshApp();
  } catch (error) { showToast(error.message); }
});
$("#periodForm").addEventListener("submit", async event => {
  event.preventDefault();
  const startAt = new Date($("#startDate").value);
  const endAt = new Date($("#endDate").value);
  if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime()) || endAt <= startAt) {
    $("#periodError").textContent = "Please enter valid dates. End date must be later than start date.";
    return;
  }
  try {
    await api("/admin/election", {
      method: "PUT",
      body: JSON.stringify({ startAt: startAt.toISOString(), endAt: endAt.toISOString() })
    });
    $("#periodError").textContent = "";
    showToast("Voting period saved.");
    await refreshApp();
  } catch (error) { $("#periodError").textContent = error.message; }
});
$("#resetElection").addEventListener("click", async () => {
  if (!confirm("Delete all votes and candidates and restore the demo election? This cannot be undone.")) return;
  try {
    await api("/admin/reset", { method: "POST", body: JSON.stringify({}) });
    showToast("Demo election reset.");
    await refreshApp();
  } catch (error) { showToast(error.message); }
});

refreshApp();
setInterval(() => {
  renderStatus();
  renderCountdown();
  renderCandidates();
  if (statusNow() === "ended") loadVoterResults();
}, 1000);
setInterval(() => { if (isAdminUnlocked) renderAdmin(); }, 15000);
