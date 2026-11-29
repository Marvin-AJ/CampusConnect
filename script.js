import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://tolzdunswenmxfhhzvyx.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_Y42wXz9rQpHzhL6RxnzlMw_ijmgTW-m";
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

const STORAGE_EVENTS = "campusverse_events_v1";
const STORAGE_REGS = "campusverse_regs_v1";

const dateOffset = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

const seedEvents = [
  { id: "e1", name: "Ignite '26", category: "Cultural", date: dateOffset(4), time: "17:30", venue: "Open Air Theatre", price: 0, seats: 250, description: "An electric evening of music, dance and the kind of campus energy you don't want to miss.", accent: "violet", popularity: 96 },
  { id: "e2", name: "Future Founders Lab", category: "Technology", date: dateOffset(7), time: "10:00", venue: "Innovation Studio · Block 32", price: 149, seats: 80, description: "Build bold ideas, meet ambitious minds and turn your next big thought into a prototype.", accent: "blue", popularity: 91 },
  { id: "e3", name: "The Creative Edit", category: "Workshop", date: dateOffset(9), time: "14:00", venue: "Design Hub", price: 0, seats: 45, description: "A hands-on creative workshop exploring visual storytelling, design systems and fresh perspectives.", accent: "pink", popularity: 84 },
  { id: "e4", name: "Campus League Finals", category: "Sports", date: dateOffset(12), time: "16:00", venue: "University Sports Ground", price: 99, seats: 180, description: "The season comes down to this. Bring your energy and cheer your team to the finish line.", accent: "gold", popularity: 88 },
  { id: "e5", name: "AI After Hours", category: "Technology", date: dateOffset(15), time: "18:00", venue: "Auditorium 2", price: 0, seats: 120, description: "A relaxed evening of demos, conversations and real-world ideas from the world of AI.", accent: "blue", popularity: 79 },
  { id: "e6", name: "Satrangi — Cultural Night", category: "Cultural", date: dateOffset(19), time: "19:00", venue: "Main Lawns", price: 199, seats: 300, description: "A celebration of music, colour and culture. Come for the performances, stay for the memories.", accent: "pink", popularity: 93 }
];

let events = load(STORAGE_EVENTS, seedEvents);
let registrations = load(STORAGE_REGS, []);
let activeCategory = "All";
let selectedEvent = null;
let lastReceipt = null;
let currentUser = null;
let currentProfile = null;

const isSuperAdmin = () => currentProfile?.role === "super_admin";
const canOrganize = () => isSuperAdmin() || currentProfile?.role === "organizer";

async function refreshSession() {
  const { data: { session } } = await supabase.auth.getSession();
  currentUser = session?.user || null;
  currentProfile = null;
  if (currentUser) {
    const { data, error } = await supabase
      .from("profiles")
      .select("id,email,full_name,role")
      .eq("id", currentUser.id)
      .maybeSingle();
    if (error) console.error(error);
    else currentProfile = data;
  }
  updateRoleUI();
}

function updateRoleUI() {
  const signed = !!currentUser;
  const role = currentProfile?.role || "student";
  $("profileBtn").textContent = signed ? (currentProfile?.full_name?.[0] || currentUser.email?.[0] || "U").toUpperCase() : "S";
  $("roleHeading").textContent = !signed ? "Sign in required" : role.replace("_", " ").toUpperCase();
  $("roleDescription").textContent = !signed
    ? "Sign in to request organizer access."
    : isSuperAdmin()
    ? "You are the only Super Admin. Review requests and manage all events."
    : canOrganize()
    ? "Organizer approved. You can manage your own events."
    : role === "pending_organizer"
    ? "Your request is pending Super Admin approval."
    : "You are signed in as a student.";
  $("requestAccessBtn").classList.toggle("hidden", !signed || canOrganize() || role === "pending_organizer");
  $("roleSignInBtn").classList.toggle("hidden", signed);
  $("roleSignOutBtn").classList.toggle("hidden", !signed);
  $("approvalPanel").classList.toggle("hidden", !isSuperAdmin());
  $("organizerTools").classList.toggle("hidden", !canOrganize());
}

async function loadLiveEvents() {
  const { data, error } = await supabase
    .from("events")
    .select("*")
    .eq("status", "published")
    .order("start_at", { ascending: true });
  if (error) {
    console.error(error);
    showToast("Could not load live events.");
    return;
  }
  events = (data || []).map(r => {
    const d = new Date(r.start_at);
    return {
      id: r.id,
      name: r.title,
      category: r.category,
      date: d.toISOString().slice(0, 10),
      time: d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false }),
      venue: r.venue || "",
      price: Number(r.price || 0),
      seats: Number(r.capacity || 0),
      description: r.description || "",
      accent: "violet",
      popularity: 50,
      organizerId: r.organizer_id
    };
  });
  localStorage.setItem(STORAGE_EVENTS, JSON.stringify(events));
  renderEvents();
  renderAdmin();
}

async function loadMyRegistrations() {
  if (!currentUser) {
    registrations = [];
    renderRegistrations();
    return;
  }
  const { data, error } = await supabase
    .from("registrations")
    .select("*,events(title,start_at,venue,price)")
    .eq("user_id", currentUser.id)
    .order("created_at", { ascending: false });
  if (error) {
    console.error(error);
    return;
  }
  registrations = (data || []).map(r => ({
    id: r.ticket_code,
    eventId: r.event_id,
    eventName: r.events?.title || "Campus event",
    date: r.events?.start_at ? new Date(r.events.start_at).toISOString().slice(0, 10) : "",
    time: r.events?.start_at ? new Date(r.events.start_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false }) : "00:00",
    venue: r.events?.venue || "",
    price: Number(r.events?.price || 0),
    name: r.student_name,
    email: r.email,
    studentId: r.student_id,
    phone: r.phone,
    createdAt: r.created_at,
    status: "Confirmed"
  }));
  localStorage.setItem(STORAGE_REGS, JSON.stringify(registrations));
  renderRegistrations();
}

async function loadApprovalRequests() {
  if (!isSuperAdmin()) return;
  const { data, error } = await supabase
    .from("organizer_requests")
    .select("*")
    .eq("status", "pending")
    .order("created_at");
  if (error) {
    console.error(error);
    $("approvalList").textContent = "Could not load requests.";
    return;
  }
  $("approvalList").innerHTML = data.length
    ? data.map(r => `<div class="manage-item"><div class="manage-info"><h3>${escapeHTML(r.full_name)} · ${escapeHTML(r.organization)}</h3><p>${escapeHTML(r.student_id)} · ${escapeHTML(r.reason || "")}</p></div><div class="item-actions"><button class="small-btn" data-approve="${r.id}">Approve</button><button class="small-btn danger" data-reject="${r.id}">Reject</button></div></div>`).join("")
    : "<p class='muted'>No pending requests.</p>";
}

function load(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback.map(x => ({ ...x }));
  } catch {
    return fallback.map(x => ({ ...x }));
  }
}

const $ = id => document.getElementById(id);
const money = n => Number(n) === 0 ? "FREE" : `₹${Number(n).toLocaleString("en-IN")}`;
const prettyDate = s => new Date(s + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const escapeHTML = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function showToast(message) {
  const t = $("toast");
  t.textContent = message;
  t.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => t.classList.remove("show"), 2800);
}

function setView(name) {
  document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
  $(name + "View").classList.add("active");
  document.querySelectorAll(".nav-link").forEach(b => b.classList.toggle("active", b.dataset.view === name));
  $("desktopNav").classList.remove("open");
  window.scrollTo({ top: 0, behavior: "smooth" });
  if (name === "registrations") renderRegistrations();
  if (name === "admin") renderAdmin();
}

function openModal(id) {
  $(id).classList.add("open");
  document.body.style.overflow = "hidden";
}

function closeModals() {
  document.querySelectorAll(".modal-backdrop").forEach(m => m.classList.remove("open"));
  document.body.style.overflow = "";
}

function formatTime(t) {
  const [h, m] = t.split(":");
  return new Date(2000, 0, 1, +h, +m).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}

function renderEvents() {
  const q = $("searchInput").value.trim().toLowerCase();
  const sort = $("sortSelect").value;
  let list = events.filter(e =>
    (activeCategory === "All" || e.category === activeCategory) &&
    [e.name, e.category, e.venue, e.description].join(" ").toLowerCase().includes(q)
  );
  if (sort === "popular") list.sort((a, b) => (b.popularity || 0) - (a.popularity || 0));
  else if (sort === "free") list.sort((a, b) => a.price - b.price);
  else list.sort((a, b) => a.date.localeCompare(b.date));

  $("eventGrid").innerHTML = list.length
    ? list.map(e => `<article class="event-card"><div class="event-art ${escapeHTML(e.accent)}"><span class="event-category">${escapeHTML(e.category.toUpperCase())}</span><span class="art-label">${escapeHTML(e.name)}</span></div><div class="event-body"><div class="event-meta"><span class="date">${prettyDate(e.date)} · ${formatTime(e.time)}</span><span>${Math.max(0, e.seats - registrations.filter(r => r.eventId === e.id).length)} seats left</span></div><h3>${escapeHTML(e.name)}</h3><p>${escapeHTML(e.description)}</p><div class="event-bottom"><span class="event-price">${money(e.price)} <small>${e.price ? "· entry" : "· no entry fee"}</small></span><button class="card-link" data-open-event="${e.id}">Explore event ↗</button></div></div></article>`).join("")
    : `<div class="empty-state"><div style="font-size:28px;margin-bottom:10px">✦</div><b>No events found</b><p>Try another search or category.</p></div>`;

  $("heroEventCount").textContent = String(events.length).padStart(2, "0");
  $("statEvents").textContent = String(events.length).padStart(2, "0");
  $("statUpcoming").textContent = String(events.filter(e => e.date >= dateOffset(0)).length).padStart(2, "0");
  $("statRegistered").textContent = String(registrations.length).padStart(2, "0");
}

function showEvent(id) {
  selectedEvent = events.find(e => e.id === id);
  if (!selectedEvent) return;
  $("modalEventTitle").textContent = selectedEvent.name;
  $("modalDescription").textContent = selectedEvent.description;
  $("modalCategory").textContent = selectedEvent.category.toUpperCase();
  $("modalPrice").textContent = money(selectedEvent.price);
  $("modalVisual").style.background =
    selectedEvent.accent === "gold"
      ? "linear-gradient(120deg,#57412e,#a17a48 55%,#353047)"
      : selectedEvent.accent === "blue"
      ? "linear-gradient(120deg,#1b3e5b,#176e85 70%,#28234b)"
      : selectedEvent.accent === "pink"
      ? "linear-gradient(120deg,#5b315b,#9d5d81 55%,#263c5b)"
      : "linear-gradient(120deg,#352052,#58418d 55%,#164a72)";
  $("modalDetails").innerHTML = [
    ["DATE", prettyDate(selectedEvent.date)],
    ["TIME", formatTime(selectedEvent.time)],
    ["VENUE", selectedEvent.venue],
    ["AVAILABLE SEATS", Math.max(0, selectedEvent.seats - registrations.filter(r => r.eventId === id).length)]
  ].map(([a, b]) => `<div class="detail-cell"><small>${a}</small><b>${escapeHTML(String(b))}</b></div>`).join("");

  const full = selectedEvent.seats <= registrations.filter(r => r.eventId === id).length;
  $("registerBtn").disabled = full;
  $("registerBtn").textContent = full ? "Event full" : "Register now ↗";
  $("registerBtn").style.opacity = full ? ".5" : "1";
  openModal("eventModal");
}

function startRegistration() {
  if (!selectedEvent) return;
  $("registerEventName").textContent = selectedEvent.name + " · " + prettyDate(selectedEvent.date);
  closeModals();
  $("registrationForm").reset();
  openModal("registerModal");
}

async function createRegistration(e) {
  e.preventDefault();
  if (!selectedEvent) return;
  if (!currentUser) {
    showToast("Sign in before registering.");
    openModal("authModal");
    return;
  }
  const submit = $("registrationForm").querySelector('button[type="submit"]');
  submit.disabled = true;
  submit.textContent = "Saving...";
  try {
    const { data, error } = await supabase.rpc("register_for_event", {
      p_event_id: selectedEvent.id,
      p_student_name: $("studentName").value.trim(),
      p_student_id: $("studentId").value.trim(),
      p_email: $("studentEmail").value.trim(),
      p_phone: $("studentPhone").value.trim()
    });
    if (error) throw error;
    const code = Array.isArray(data) ? data[0]?.ticket_code : data?.ticket_code;
    await loadMyRegistrations();
    await loadLiveEvents();
    lastReceipt = registrations.find(r => r.id === code);
    closeModals();
    if (lastReceipt) showReceipt(lastReceipt);
    showToast("Registration saved to CampusConnect!");
  } catch (err) {
    console.error(err);
    const m = (err.message || "").toLowerCase();
    showToast(
      m.includes("already registered")
        ? "Already registered for this event."
        : m.includes("event is full")
        ? "This event is full."
        : err.message || "Registration failed."
    );
  } finally {
    submit.disabled = false;
    submit.innerHTML = 'Confirm registration <span>↗</span>';
  }
}

function showReceipt(r) {
  $("receiptContent").innerHTML = `<div class="receipt-row"><span>Event</span><b>${escapeHTML(r.eventName)}</b></div><div class="receipt-row"><span>Name</span><b>${escapeHTML(r.name)}</b></div><div class="receipt-row"><span>Date & time</span><b>${prettyDate(r.date)} · ${formatTime(r.time)}</b></div><div class="receipt-row"><span>Venue</span><b>${escapeHTML(r.venue)}</b></div><div class="receipt-row"><span>Entry fee</span><b>${money(r.price)}</b></div><div class="receipt-row"><span>Status</span><b style="color:#86efac">Confirmed</b></div><div class="receipt-code">${r.id}</div>`;
  openModal("receiptModal");
}

function renderRegistrations() {
  const upcoming = registrations.filter(r => r.date >= dateOffset(0)).length;
  $("registrationSummary").innerHTML = `<div class="summary-card"><span>Total registrations</span><b>${registrations.length.toString().padStart(2, "0")}</b></div><div class="summary-card"><span>Upcoming experiences</span><b>${upcoming.toString().padStart(2, "0")}</b></div><div class="summary-card"><span>Confirmed passes</span><b>${registrations.filter(r => r.status === "Confirmed").length.toString().padStart(2, "0")}</b></div>`;
  $("registrationCount").textContent = `${registrations.length} registration${registrations.length === 1 ? "" : "s"}`;
  $("registrationList").innerHTML = registrations.length
    ? registrations.map(r => `<div class="registration-item"><div class="mini-art">${escapeHTML(r.eventName.slice(0, 2).toUpperCase())}</div><div class="registration-info"><h3>${escapeHTML(r.eventName)}</h3><p>${prettyDate(r.date)} · ${formatTime(r.time)} · ${escapeHTML(r.venue)}<br>Pass ID: ${r.id}</p></div><span class="status-pill">${escapeHTML(r.status)}</span><div class="item-actions"><button class="small-btn" data-receipt="${r.id}">View receipt</button></div></div>`).join("")
    : `<div class="empty-state"><div style="font-size:28px">🎟</div><b>Your next story starts here.</b><p>You haven't registered for any events yet. Explore what's happening on campus.</p><button class="btn btn-primary" data-view="home">Explore events ↗</button></div>`;
}

function renderAdmin() {
  if (!canOrganize()) {
    updateRoleUI();
    return;
  }
  if (isSuperAdmin()) loadApprovalRequests();
  const visibleEvents = isSuperAdmin() ? events : events.filter(e => e.organizerId === currentUser.id);
  $("adminEvents").textContent = visibleEvents.length;
  $("adminRegistrations").textContent = registrations.length;
  $("adminSeats").textContent = registrations.length;
  $("manageList").innerHTML = visibleEvents.length
    ? visibleEvents.map(e => `<div class="manage-item"><div class="mini-art">${escapeHTML(e.name.slice(0, 2).toUpperCase())}</div><div class="manage-info"><h3>${escapeHTML(e.name)}</h3><p>${escapeHTML(e.category)} · ${prettyDate(e.date)} · ${registrations.filter(r => r.eventId === e.id).length}/${e.seats} registered</p></div><div class="item-actions"><button class="small-btn" data-edit="${e.id}">Edit</button><button class="small-btn danger" data-delete="${e.id}">Delete</button></div></div>`).join("")
    : `<div class="empty-state">No events yet. Create your first event above.</div>`;
}

function resetEventForm() {
  $("eventForm").reset();
  $("editEventId").value = "";
  $("eventDate").min = dateOffset(0);
  $("formTitle").textContent = "Create an event";
  $("saveEventBtn").innerHTML = 'Publish event <span>↗</span>';
  $("cancelEditBtn").classList.add("hidden");
  $("eventPrice").value = 0;
  $("eventSeats").value = 100;
}

async function saveEvent(e) {
  e.preventDefault();
  if (!canOrganize() || !currentUser) {
    showToast("Approved organizer access required.");
    return;
  }
  const id = $("editEventId").value;
  const payload = {
    title: $("eventName").value.trim(),
    category: $("eventCategory").value,
    description: $("eventDescription").value.trim(),
    venue: $("eventVenue").value.trim(),
    start_at: new Date($("eventDate").value + "T" + $("eventTime").value + ":00+05:30").toISOString(),
    capacity: Number($("eventSeats").value),
    price: Number($("eventPrice").value),
    status: "published"
  };
  const result = id
    ? await supabase.from("events").update(payload).eq("id", id)
    : await supabase.from("events").insert({ ...payload, organizer_id: currentUser.id });
  if (result.error) {
    showToast(result.error.message);
    return;
  }
  resetEventForm();
  await loadLiveEvents();
  showToast(id ? "Event updated." : "Event published!");
}

function editEvent(id) {
  if (!canOrganize()) return;
  const e = events.find(x => x.id === id);
  if (!e) return;
  if (!isSuperAdmin() && e.organizerId !== currentUser.id) {
    showToast("You can only edit your own events.");
    return;
  }
  $("editEventId").value = e.id;
  $("eventName").value = e.name;
  $("eventCategory").value = e.category;
  $("eventDate").value = e.date;
  $("eventTime").value = e.time;
  $("eventVenue").value = e.venue;
  $("eventPrice").value = e.price;
  $("eventSeats").value = e.seats;
  $("eventDescription").value = e.description;
  $("eventAccent").value = e.accent;
  $("formTitle").textContent = "Edit event";
  $("saveEventBtn").innerHTML = 'Save changes <span>↗</span>';
  $("cancelEditBtn").classList.remove("hidden");
  $("eventForm").scrollIntoView({ behavior: "smooth", block: "center" });
}

async function deleteEvent(id) {
  if (!canOrganize()) return;
  const e = events.find(x => x.id === id);
  if (!e || (!isSuperAdmin() && e.organizerId !== currentUser.id)) return;
  if (!confirm(`Delete "${e.name}"?`)) return;
  const { error } = await supabase.from("events").delete().eq("id", id);
  if (error) {
    showToast(error.message);
    return;
  }
  await loadLiveEvents();
  showToast("Event deleted.");
}

async function submitOrganizerRequest(e) {
  e.preventDefault();
  if (!currentUser) {
    openModal("authModal");
    return;
  }
  const { error } = await supabase.from("organizer_requests").insert({
    user_id: currentUser.id,
    full_name: $("requestName").value.trim(),
    student_id: $("requestStudentId").value.trim(),
    organization: $("requestOrganization").value.trim(),
    reason: $("requestReason").value.trim()
  });
  if (error) {
    showToast(error.message);
    return;
  }
  await refreshSession();
  closeModals();
  showToast("Request sent to the Super Admin.");
}

async function reviewRequest(id, approve) {
  const { error } = await supabase.rpc("review_organizer_request", {
    p_request_id: id,
    p_approve: approve
  });
  if (error) {
    showToast(error.message);
    return;
  }
  await loadApprovalRequests();
  showToast(approve ? "Organizer approved." : "Request rejected.");
}

function downloadReceipt() {
  if (!lastReceipt) return;
  const r = lastReceipt;
  const content = `CAMPUSCONNECT — REGISTRATION RECEIPT\n\nRegistration ID: ${r.id}\nEvent: ${r.eventName}\nName: ${r.name}\nStudent ID: ${r.studentId}\nEmail: ${r.email}\nDate: ${prettyDate(r.date)}\nTime: ${formatTime(r.time)}\nVenue: ${r.venue}\nEntry fee: ${money(r.price)}\nStatus: ${r.status}\n\nThank you for choosing CampusConnect.`;
  const blob = new Blob([content], { type: "text/plain" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `CampusConnect-${r.id}.txt`;
  a.click();
  URL.revokeObjectURL(url);
}

document.addEventListener("click", e => {
  const view = e.target.closest("[data-view]");
  if (view) { setView(view.dataset.view); return; }
  const open = e.target.closest("[data-open-event]");
  if (open) { showEvent(open.dataset.openEvent); return; }
  const receipt = e.target.closest("[data-receipt]");
  if (receipt) {
    const r = registrations.find(x => x.id === receipt.dataset.receipt);
    if (r) { lastReceipt = r; showReceipt(r); }
    return;
  }
  const edit = e.target.closest("[data-edit]");
  if (edit) { editEvent(edit.dataset.edit); return; }
  const del = e.target.closest("[data-delete]");
  if (del) { deleteEvent(del.dataset.delete); return; }
  const ap = e.target.closest("[data-approve]");
  if (ap) { reviewRequest(ap.dataset.approve, true); return; }
  const rj = e.target.closest("[data-reject]");
  if (rj) { reviewRequest(rj.dataset.reject, false); return; }
  if (e.target.closest("[data-close-modal]")) closeModals();
});

document.querySelectorAll(".nav-link").forEach(b => b.addEventListener("click", () => setView(b.dataset.view)));
$("exploreBtn").addEventListener("click", () => $("eventsSection").scrollIntoView({ behavior: "smooth" }));
$("categoryFilters").addEventListener("click", e => {
  const b = e.target.closest("[data-category]");
  if (!b) return;
  activeCategory = b.dataset.category;
  document.querySelectorAll(".filter-chip").forEach(x => x.classList.toggle("selected", x === b));
  renderEvents();
});
$("searchInput").addEventListener("input", renderEvents);
$("sortSelect").addEventListener("change", renderEvents);
$("clearFilters").addEventListener("click", () => {
  $("searchInput").value = "";
  $("sortSelect").value = "soon";
  activeCategory = "All";
  document.querySelectorAll(".filter-chip").forEach(b => b.classList.toggle("selected", b.dataset.category === "All"));
  renderEvents();
});
$("registerBtn").addEventListener("click", startRegistration);
$("registrationForm").addEventListener("submit", createRegistration);
$("eventForm").addEventListener("submit", saveEvent);
$("cancelEditBtn").addEventListener("click", resetEventForm);
$("downloadReceipt").addEventListener("click", downloadReceipt);
$("menuToggle").addEventListener("click", () => $("desktopNav").classList.toggle("open"));

document.querySelectorAll(".modal-backdrop").forEach(m => m.addEventListener("click", e => { if (e.target === m) closeModals(); }));
document.addEventListener("keydown", e => {
  if (e.key === "Escape") closeModals();
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    $("searchInput").focus();
  }
});

$("profileBtn").addEventListener("click", () => currentUser ? setView("admin") : openModal("authModal"));
$("roleSignInBtn").addEventListener("click", () => openModal("authModal"));
$("requestAccessBtn").addEventListener("click", () => openModal("organizerRequestModal"));
$("roleSignOutBtn").addEventListener("click", async () => {
  await supabase.auth.signOut();
  currentUser = null;
  currentProfile = null;
  registrations = [];
  updateRoleUI();
  renderRegistrations();
  showToast("Signed out.");
});
$("authForm").addEventListener("submit", async e => {
  e.preventDefault();
  const { error } = await supabase.auth.signInWithPassword({
    email: $("authEmail").value.trim(),
    password: $("authPassword").value
  });
  if (error) { showToast(error.message); return; }
  await refreshSession();
  closeModals();
  await loadMyRegistrations();
  showToast("Signed in.");
});
$("signupBtn").addEventListener("click", async () => {
  const email = $("authEmail").value.trim();
  const password = $("authPassword").value;
  if (!email || password.length < 8) {
    showToast("Enter an email and password of at least 8 characters.");
    return;
  }
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: window.location.origin + "/" }
  });
  if (error) { showToast(error.message); return; }
  showToast("Account created. Confirm your email, then sign in.");
});
$("organizerRequestForm").addEventListener("submit", submitOrganizerRequest);

$("eventDate").min = dateOffset(0);
resetEventForm();
renderEvents();
renderRegistrations();
renderAdmin();
await refreshSession();
await loadLiveEvents();
await loadMyRegistrations();
supabase.auth.onAuthStateChange(async () => {
  await refreshSession();
  await loadMyRegistrations();
});
