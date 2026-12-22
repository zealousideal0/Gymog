const gymData = { dates: {} };
let searchQuery = "";
let selectedDate = dateKey(new Date());
let calendarMonth = new Date();
let editingTarget = null;
let dragged = false;
let hasLoadedWorkouts = false;

const byId = (id) => document.getElementById(id);
const workoutList = byId("workoutList");
const searchInput = byId("searchInput");
const calendarGrid = byId("calendarGrid");
const statusMessage = byId("appStatus");

function dateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function setStatus(message, isError = false) {
  if (!statusMessage) return;
  statusMessage.textContent = message;
  statusMessage.classList.toggle("hidden", !message);
  statusMessage.classList.toggle("error-text", isError);
  statusMessage.classList.toggle("info-text", !isError);
}

async function request(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || `HTTP ${response.status}`);
  }
  return response;
}

function allWorkouts() {
  const sessions = [];
  for (const [date, byTime] of Object.entries(gymData.dates || {})) {
    if (Array.isArray(byTime?.exercises)) {
      sessions.push({ date, time: byTime.time || "—", exercises: byTime.exercises });
      continue;
    }
    for (const [time, session] of Object.entries(byTime || {})) {
      if (Array.isArray(session?.exercises)) {
        sessions.push({ date, time, exercises: session.exercises });
      }
    }
  }
  return sessions
    .filter((session) => session.exercises.length > 0)
    .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
}

function groupRepeatedSets(sets) {
  const groups = [];
  for (const set of sets) {
    const weight = String(set.weight ?? "").trim();
    const reps = String(set.reps ?? "").trim();
    const previous = groups[groups.length - 1];
    if (previous && previous.weight === weight && previous.reps === reps) {
      previous.count += 1;
    } else {
      groups.push({ weight, reps, count: 1 });
    }
  }
  return groups;
}

async function loadWorkouts() {
  try {
    const response = await request(`/gymog.json?t=${Date.now()}`);
    const text = await response.text();
    const data = text.trim() ? JSON.parse(text) : { dates: {} };
    gymData.dates = data && typeof data.dates === "object" && data.dates ? data.dates : {};
    const greeting = byId("userGreeting");
    if (greeting) greeting.textContent = data?.user?.name ? `Welcome, ${data.user.name}` : "";
    renderCalendar();
    renderWorkouts();
    hasLoadedWorkouts = true;
    byId("app").classList.remove("hidden");
    byId("app").setAttribute("aria-busy", "false");
    byId("loadingScreen").classList.add("hidden");
    setStatus("");
  } catch (error) {
    if (!hasLoadedWorkouts) {
      byId("loadingTitle").textContent = "Couldn’t load your workouts";
      byId("loadingMessage").textContent = error.message;
      byId("loadingScreen").querySelector(".loading-spinner").classList.add("hidden");
      byId("loadingScreen").querySelector(".loading-dots").classList.add("hidden");
      byId("retryLoadBtn").classList.remove("hidden");
    }
    throw error;
  }
}

function renderCalendar() {
  const monthLabel = byId("calendarMonthLabel");
  if (!calendarGrid || !monthLabel) return;

  const year = calendarMonth.getFullYear();
  const month = calendarMonth.getMonth();
  monthLabel.textContent = calendarMonth.toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });

  const firstWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const datesWithWorkouts = new Set(allWorkouts().map((session) => session.date));
  const cells = [];

  for (let i = 0; i < firstWeekday; i += 1) {
    cells.push('<span class="cal-day empty" aria-hidden="true"></span>');
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = dateKey(new Date(year, month, day));
    const classes = ["cal-day"];
    if (date === selectedDate) classes.push("selected");
    if (datesWithWorkouts.has(date)) classes.push("has-workout");
    cells.push(
      `<button class="${classes.join(" ")}" data-date="${date}" aria-label="${date}">${day}</button>`
    );
  }
  calendarGrid.innerHTML = cells.join("");
}

function renderWorkouts() {
  if (!workoutList) return;

  const feedTitle = byId("feedTitle");
  const clearFilter = byId("clearDateFilterBtn");
  if (feedTitle) {
    feedTitle.textContent = selectedDate
      ? selectedDate === dateKey(new Date())
        ? "Today's Log"
        : `Log for ${selectedDate}`
      : "All Workouts";
  }
  clearFilter?.classList.toggle("hidden", !selectedDate);

  const query = searchQuery.toLowerCase();
  const sessions = allWorkouts().filter((session) => {
    if (selectedDate && session.date !== selectedDate) return false;
    return (
      !query ||
      session.date.includes(query) ||
      session.exercises.some((exercise) =>
        `${exercise.name || ""} ${exercise.notes || ""}`.toLowerCase().includes(query)
      )
    );
  });

  if (sessions.length === 0) {
    workoutList.innerHTML = `<div class="empty-state">${
      query ? "No matching workouts found." : "No workouts logged for this day."
    }</div>`;
    return;
  }

  const sessionsByDate = new Map();
  for (const session of sessions) {
    if (!sessionsByDate.has(session.date)) sessionsByDate.set(session.date, []);
    sessionsByDate.get(session.date).push(session);
  }

  workoutList.innerHTML = [...sessionsByDate.entries()]
    .map(([date, dateSessions]) => {
      const sessionCards = dateSessions
        .map((session) => {
          const exercises = session.exercises
            .map((exercise, index) => {
              const exerciseSets = exercise.sets || [];
              const setGroups = groupRepeatedSets(exerciseSets);
              const oneRepeatedSet = setGroups.length === 1 && setGroups[0].count === exerciseSets.length;
              const sets = setGroups
                .map((set) => {
                  const details = set.weight || set.reps
                    ? `${set.count > 1 && !oneRepeatedSet ? `${set.count} <b>×</b> ` : ""}${escapeHtml(set.weight || "—")} <b>×</b> ${escapeHtml(set.reps || "—")} reps`
                    : "Add details";
                  return `<span class="set-chip">${details}</span>`;
                })
                .join('<span class="set-divider" aria-hidden="true">·</span>');
              const notes = exercise.notes
                ? `<span class="exercise-notes">${escapeHtml(exercise.notes)}</span>`
                : "";
              const tags = exercise.extra?.has_extra
                ? Object.entries(exercise.extra.params || {})
                    .map(
                      ([key, value]) =>
                        `<span class="tag">${escapeHtml(key.replaceAll("_", " "))}: ${escapeHtml(value)}</span>`
                    )
                    .join("")
                : "";
              return `
                <button class="exercise-row" data-action="edit-exercise" data-date="${escapeHtml(session.date)}" data-time="${escapeHtml(session.time)}" data-index="${index}">
                  <span class="exercise-header">
                    <span class="exercise-name">${escapeHtml(exercise.name || "Exercise")}</span>
                    <span class="exercise-badges">
                      <span class="sets-count">${exerciseSets.length} ${exerciseSets.length === 1 ? "set" : "sets"}</span>
                      ${tags ? `<span class="extra-tags">${tags}</span>` : ""}
                    </span>
                  </span>
                  <span class="exercise-sets">${sets || '<span class="no-sets">No sets recorded</span>'}</span>
                  ${notes}
                </button>`;
            })
            .join("");

          return `
            <section class="workout-session">
              <div class="session-header">
                <span class="card-time">${escapeHtml(session.time)}</span>
                <button class="btn-ghost" data-action="delete-workout" data-date="${escapeHtml(session.date)}" data-time="${escapeHtml(session.time)}">Delete workout</button>
              </div>
              <div class="card-exercises">${exercises}</div>
            </section>`;
        })
        .join("");

      return `
        <article class="workout-card">
          <div class="card-header">
            <div class="card-timestamp">
              <span class="card-date">${escapeHtml(date)}</span>
              <span class="day-session-count">${dateSessions.length} ${dateSessions.length === 1 ? "exercise" : "exercises"}</span>
            </div>
          </div>
          <div class="day-sessions">${sessionCards}</div>
        </article>`;
    })
    .join("");
}

function showModal(id) {
  byId(id)?.classList.remove("hidden");
}

function hideModal(id) {
  byId(id)?.classList.add("hidden");
}

async function parseAndSaveLog() {
  const input = byId("aiInput");
  const button = byId("aiSubmitBtn");
  const submitLabel = byId("aiSubmitLabel");
  const submitSpinner = button.querySelector(".ai-submit-spinner");
  const errorBox = byId("aiError");
  const log = input?.value.trim();
  if (!log) {
    if (errorBox) {
      errorBox.textContent = "Describe your workout first.";
      errorBox.classList.remove("hidden");
    }
    return;
  }

  button.disabled = true;
  button.setAttribute("aria-busy", "true");
  submitLabel.textContent = "Parsing…";
  submitSpinner.classList.remove("hidden");
  errorBox?.classList.add("hidden");
  try {
    const response = await request("/add-exercises-details", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ log }),
    });
    const workout = await response.json();
    await loadWorkouts();
    if (workout.date) {
      selectedDate = workout.date;
      calendarMonth = new Date(`${workout.date}T12:00:00`);
      renderCalendar();
      renderWorkouts();
    }
    input.value = "";
    hideModal("aiModal");
    setStatus("Workout saved.");
  } catch (error) {
    if (errorBox) {
      errorBox.textContent = error.message;
      errorBox.classList.remove("hidden");
    }
  } finally {
    button.disabled = false;
    button.removeAttribute("aria-busy");
    submitLabel.textContent = "Parse & Save";
    submitSpinner.classList.add("hidden");
  }
}

async function saveWorkout(date, time, exercises) {
  await request(
    `/update-exercises-details/${encodeURIComponent(date)}/${encodeURIComponent(time)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ exercises }),
    }
  );
  await loadWorkouts();
}

async function deleteWorkout(date, time) {
  if (!window.confirm(`Delete the workout on ${date} at ${time}?`)) return;
  try {
    await saveWorkout(date, time, []);
    setStatus("Workout deleted.");
  } catch (error) {
    setStatus(`Failed to delete workout: ${error.message}`, true);
  }
}

function openExerciseEditor(date, time, index) {
  const exercise = gymData.dates?.[date]?.[time]?.exercises?.[index];
  if (!exercise) return;
  editingTarget = { date, time, index };
  byId("exerciseModalTitle").textContent = exercise.name || "Exercise";
  byId("editExerciseName").value = exercise.name || "";
  byId("editExerciseNotes").value = exercise.notes || "";
  renderSets(exercise.sets || []);
  byId("editSetCount").value = (exercise.sets || []).length;
  renderExerciseProgress(exercise.name || "");
  showExercisePane("edit");
  showModal("exerciseModal");
}

function renderExerciseProgress(exerciseName) {
  const chart = byId("exerciseProgressChart");
  if (!chart) return;

  const normalizedName = exerciseName.trim().toLowerCase();
  const points = allWorkouts()
    .flatMap((session) => {
      const matchingExercises = session.exercises.filter(
        (exercise) => exercise.name?.trim().toLowerCase() === normalizedName
      );
      let heaviestSet = null;
      for (const exercise of matchingExercises) {
        for (const set of exercise.sets || []) {
          const value = Number.parseFloat(String(set.weight ?? "").replace(",", "."));
          if (Number.isFinite(value) && (!heaviestSet || value > heaviestSet.value)) {
            heaviestSet = { value, label: String(set.weight) };
          }
        }
      }
      return heaviestSet ? [{ ...session, ...heaviestSet }] : [];
    })
    .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));

  if (points.length === 0) {
    chart.innerHTML = '<div class="progress-empty">Add numeric weights to see your progress graph.</div>';
    return;
  }

  const width = 360;
  const height = 190;
  const left = 42;
  const right = 12;
  const top = 14;
  const bottom = 40;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const values = points.map((point) => point.value);
  const minValue = Math.min(...values);
  const maxValue = Math.max(...values);
  const padding = maxValue === minValue ? Math.max(Math.abs(maxValue) * 0.1, 1) : (maxValue - minValue) * 0.1;
  const min = minValue - padding;
  const max = maxValue + padding;
  const y = (value) => top + ((max - value) / (max - min)) * plotHeight;
  const x = (index) => left + (points.length === 1 ? plotWidth / 2 : (index / (points.length - 1)) * plotWidth);
  const dateCounts = new Map();
  for (const point of points) {
    dateCounts.set(point.date, (dateCounts.get(point.date) || 0) + 1);
  }

  const chartLines = [0, 0.5, 1]
    .map((fraction) => {
      const value = max - (max - min) * fraction;
      const yPosition = top + plotHeight * fraction;
      return `
        <line x1="${left}" y1="${yPosition}" x2="${width - right}" y2="${yPosition}" class="progress-gridline" />
        <text x="${left - 7}" y="${yPosition + 4}" text-anchor="end" class="progress-axis-label">${escapeHtml(value.toFixed(value % 1 === 0 ? 0 : 1))}</text>`;
    })
    .join("");
  const linePoints = points.map((point, index) => `${x(index)},${y(point.value)}`).join(" ");
  const labelCount = Math.min(points.length, 4);
  const labelIndexes = new Set(
    Array.from({ length: labelCount }, (_, index) =>
      labelCount === 1 ? 0 : Math.round((index * (points.length - 1)) / (labelCount - 1))
    )
  );
  const pointMarks = points
    .map((point, index) => {
      const dateLabel = point.date.slice(5);
      return `
        <circle cx="${x(index)}" cy="${y(point.value)}" r="4" class="progress-point">
          <title>${escapeHtml(`${point.date} ${point.time}: ${point.label}`)}</title>
        </circle>
        ${labelIndexes.has(index) ? `<text x="${x(index)}" y="${height - 12}" text-anchor="middle" class="progress-axis-label">${escapeHtml(dateCounts.get(point.date) > 1 ? point.time : dateLabel)}</text>` : ""}`;
    })
    .join("");

  chart.innerHTML = `
    <svg class="progress-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Heaviest recorded weight for ${escapeHtml(exerciseName)} over time">
      ${chartLines}
      ${points.length > 1 ? `<polyline points="${linePoints}" class="progress-line" />` : ""}
      ${pointMarks}
    </svg>`;
}

function renderSets(sets) {
  const list = byId("editSetsList");
  if (!list) return;
  const countInput = byId("editSetCount");
  if (countInput) countInput.value = sets.length;
  list.innerHTML = sets
    .map(
      (set) => `
        <div class="set-edit-row">
          <input class="input set-weight" aria-label="Weight" value="${escapeHtml(set.weight)}" placeholder="Weight" />
          <input class="input set-reps" aria-label="Reps" value="${escapeHtml(set.reps)}" placeholder="Reps" />
          <button class="btn-ghost" data-action="remove-set" aria-label="Remove set">×</button>
        </div>`
    )
    .join("");
}

function showExercisePane(pane) {
  byId("exerciseEditPane")?.classList.toggle("hidden", pane !== "edit");
  byId("exerciseHistoryPane")?.classList.toggle("hidden", pane !== "history");
  byId("tabEditBtn")?.classList.toggle("active", pane === "edit");
  byId("tabHistoryBtn")?.classList.toggle("active", pane === "history");
}

function renderExerciseHistory() {
  if (!editingTarget) return;
  const current = gymData.dates[editingTarget.date][editingTarget.time].exercises[editingTarget.index];
  const history = allWorkouts()
    .filter((session) => session.date !== editingTarget.date || session.time !== editingTarget.time)
    .flatMap((session) =>
      session.exercises
        .filter((exercise) => exercise.name?.toLowerCase() === current.name?.toLowerCase())
        .map((exercise) => ({ ...session, exercise }))
    );
  const list = byId("exerciseHistoryList");
  if (!list) return;
  list.innerHTML = history.length
    ? history
        .map(
          ({ date, time, exercise }) => `
            <div class="history-item">
              <strong>${escapeHtml(date)} ${escapeHtml(time)}</strong>
              <div>${(exercise.sets || [])
                .map((set) => `${escapeHtml(set.weight)} × ${escapeHtml(set.reps)}`)
                .join(" · ")}</div>
              ${exercise.notes ? `<div>${escapeHtml(exercise.notes)}</div>` : ""}
            </div>`
        )
        .join("")
    : '<div class="empty-state">No previous entries for this exercise.</div>';
}

async function saveExerciseEdit() {
  if (!editingTarget) return;
  const { date, time, index } = editingTarget;
  const session = gymData.dates[date][time];
  const exercises = session.exercises.slice();
  exercises[index] = {
    ...exercises[index],
    name: byId("editExerciseName").value.trim(),
    notes: byId("editExerciseNotes").value.trim(),
    sets: [...byId("editSetsList").querySelectorAll(".set-edit-row")].map((row) => ({
      weight: row.querySelector(".set-weight").value.trim(),
      reps: row.querySelector(".set-reps").value.trim(),
    })),
  };
  try {
    await saveWorkout(date, time, exercises);
    hideModal("exerciseModal");
    setStatus("Exercise updated.");
  } catch (error) {
    setStatus(`Failed to update exercise: ${error.message}`, true);
  }
}

async function deleteCurrentExercise() {
  if (!editingTarget) return;
  const { date, time, index } = editingTarget;
  const exercises = gymData.dates[date][time].exercises.slice();
  exercises.splice(index, 1);
  try {
    await saveWorkout(date, time, exercises);
    hideModal("exerciseModal");
    setStatus("Exercise deleted.");
  } catch (error) {
    setStatus(`Failed to delete exercise: ${error.message}`, true);
  }
}

async function loadConfig() {
  const response = await fetch("/api-key-status");
  const hasKey = response.ok;
  const badge = byId("apiKeyStatusBadge");
  if (badge) {
    badge.textContent = hasKey ? "API key saved" : "Not Set";
    badge.classList.toggle("ok", hasKey);
  }
  if (hasKey) hideModal("onboardingModal");
  else showModal("onboardingModal");
}

async function saveUserDetails(name, key, errorId) {
  const errorBox = byId(errorId);
  if (errorBox) errorBox.classList.add("hidden");
  try {
    await request("/user-details", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name.trim(), api_key: key.trim() }),
    });
    await loadWorkouts();
    await loadConfig();
    hideModal("onboardingModal");
    hideModal("apiKeyModal");
    hideModal("settingsModal");
    setStatus("Settings saved.");
  } catch (error) {
    if (errorBox) {
      errorBox.textContent = error.message;
      errorBox.classList.remove("hidden");
    }
  }
}

async function importWorkouts(file) {
  if (!file) return;
  const formData = new FormData();
  formData.append("file", file);
  try {
    await request("/import-data", { method: "POST", body: formData });
    await loadWorkouts();
    setStatus("Import complete.");
  } catch (error) {
    setStatus(`Import failed: ${error.message}`, true);
  } finally {
    byId("importFileInput").value = "";
  }
}

async function clearWorkouts() {
  const emptyFile = new Blob([JSON.stringify({ dates: {} }, null, 2)], {
    type: "application/json",
  });
  const formData = new FormData();
  formData.append("file", emptyFile, "gymog.json");
  await request("/import-data", { method: "POST", body: formData });
  await loadWorkouts();
}

function bindEvents() {
  byId("openSettingsBtn")?.addEventListener("click", () => {
    loadConfig().catch((error) => setStatus(`Failed to load settings: ${error.message}`, true));
    showModal("settingsModal");
  });
  byId("closeSettingsBtn")?.addEventListener("click", () => hideModal("settingsModal"));
  byId("openApiKeyDialogBtn")?.addEventListener("click", () => showModal("apiKeyModal"));
  byId("closeApiKeyModalBtn")?.addEventListener("click", () => hideModal("apiKeyModal"));
  byId("cancelApiKeyBtn")?.addEventListener("click", () => hideModal("apiKeyModal"));
  byId("saveApiKeyBtn")?.addEventListener("click", () =>
    saveUserDetails(byId("configNameInput").value, byId("configKeyInput").value, "apiKeyError")
  );
  byId("onboardSaveBtn")?.addEventListener("click", () =>
    saveUserDetails(byId("onboardName").value, byId("onboardKey").value, "onboardError")
  );

  byId("aiFab")?.addEventListener("click", () => {
    if (!dragged) showModal("aiModal");
    dragged = false;
  });
  byId("closeAiModalBtn")?.addEventListener("click", () => hideModal("aiModal"));
  byId("aiCancelBtn")?.addEventListener("click", () => hideModal("aiModal"));
  byId("aiSubmitBtn")?.addEventListener("click", parseAndSaveLog);

  byId("calendarToggleBtn")?.addEventListener("click", () => {
    const body = byId("calendarBody");
    const expanded = byId("calendarToggleBtn").getAttribute("aria-expanded") === "true";
    byId("calendarToggleBtn").setAttribute("aria-expanded", String(!expanded));
    body.classList.toggle("hidden", expanded);
    byId("calendarChevron").textContent = expanded ? "▼" : "▲";
  });
  byId("prevMonthBtn")?.addEventListener("click", () => {
    calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1);
    renderCalendar();
  });
  byId("nextMonthBtn")?.addEventListener("click", () => {
    calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1);
    renderCalendar();
  });
  byId("retryLoadBtn")?.addEventListener("click", () => {
    byId("loadingTitle").textContent = "Loading your workouts";
    byId("loadingMessage").textContent = "Reading your training log…";
    byId("loadingScreen").querySelector(".loading-spinner").classList.remove("hidden");
    byId("loadingScreen").querySelector(".loading-dots").classList.remove("hidden");
    byId("retryLoadBtn").classList.add("hidden");
    loadWorkouts().catch(() => {});
  });
  calendarGrid?.addEventListener("click", (event) => {
    const day = event.target.closest("[data-date]");
    if (!day) return;
    selectedDate = day.dataset.date;
    renderCalendar();
    renderWorkouts();
  });
  byId("clearDateFilterBtn")?.addEventListener("click", () => {
    selectedDate = "";
    renderCalendar();
    renderWorkouts();
  });
  searchInput?.addEventListener("input", () => {
    searchQuery = searchInput.value.trim();
    renderWorkouts();
  });

  workoutList?.addEventListener("click", (event) => {
    const target = event.target.closest("[data-action]");
    if (!target) return;
    if (target.dataset.action === "edit-exercise") {
      openExerciseEditor(target.dataset.date, target.dataset.time, Number(target.dataset.index));
    } else if (target.dataset.action === "delete-workout") {
      deleteWorkout(target.dataset.date, target.dataset.time);
    }
  });
  byId("tabEditBtn")?.addEventListener("click", () => showExercisePane("edit"));
  byId("tabHistoryBtn")?.addEventListener("click", () => {
    renderExerciseHistory();
    showExercisePane("history");
  });
  byId("closeExerciseModalBtn")?.addEventListener("click", () => hideModal("exerciseModal"));
  byId("cancelExerciseEditBtn")?.addEventListener("click", () => hideModal("exerciseModal"));
  byId("saveExerciseEditBtn")?.addEventListener("click", saveExerciseEdit);
  byId("deleteExerciseBtn")?.addEventListener("click", deleteCurrentExercise);
  byId("addSetBtn")?.addEventListener("click", () => {
    const sets = [...byId("editSetsList").querySelectorAll(".set-edit-row")].map((row) => ({
      weight: row.querySelector(".set-weight").value,
      reps: row.querySelector(".set-reps").value,
    }));
    sets.push({ weight: "", reps: "" });
    renderSets(sets);
  });
  byId("editSetCount")?.addEventListener("change", (event) => {
    const requestedCount = Math.max(0, Math.min(100, Number.parseInt(event.target.value, 10) || 0));
    const sets = [...byId("editSetsList").querySelectorAll(".set-edit-row")].map((row) => ({
      weight: row.querySelector(".set-weight").value,
      reps: row.querySelector(".set-reps").value,
    }));
    while (sets.length > requestedCount) sets.pop();
    while (sets.length < requestedCount) sets.push({ weight: "", reps: "" });
    renderSets(sets);
  });
  byId("editSetsList")?.addEventListener("click", (event) => {
    const removeButton = event.target.closest('[data-action="remove-set"]');
    if (!removeButton) return;
    const rows = [...byId("editSetsList").querySelectorAll(".set-edit-row")];
    rows.splice(rows.indexOf(removeButton.closest(".set-edit-row")), 1);
    renderSets(rows.map((row) => ({
      weight: row.querySelector(".set-weight").value,
      reps: row.querySelector(".set-reps").value,
    })));
  });

  byId("exportDataBtn")?.addEventListener("click", () => {
    window.location.href = "/export-data";
  });
  byId("importFileInput")?.addEventListener("change", (event) =>
    importWorkouts(event.target.files?.[0])
  );
  byId("clearDataBtn")?.addEventListener("click", () => {
    byId("clearConfirmBox").classList.remove("hidden");
  });
  byId("cancelClearBtn")?.addEventListener("click", () => {
    byId("clearConfirmBox").classList.add("hidden");
  });
  byId("confirmClearBtn")?.addEventListener("click", async () => {
    try {
      await clearWorkouts();
      byId("clearConfirmBox").classList.add("hidden");
      setStatus("All workout data cleared.");
    } catch (error) {
      setStatus(`Failed to clear data: ${error.message}`, true);
    }
  });

  const fab = byId("aiFab");
  let startX = 0;
  let startY = 0;
  fab?.addEventListener("pointerdown", (event) => {
    dragged = false;
    startX = event.clientX - fab.offsetLeft;
    startY = event.clientY - fab.offsetTop;
    fab.setPointerCapture(event.pointerId);
  });
  fab?.addEventListener("pointermove", (event) => {
    if (!fab.hasPointerCapture(event.pointerId)) return;
    if (Math.abs(event.movementX) + Math.abs(event.movementY) > 2) dragged = true;
    if (!dragged) return;
    fab.style.left = `${Math.max(0, Math.min(window.innerWidth - fab.offsetWidth, event.clientX - startX))}px`;
    fab.style.top = `${Math.max(0, Math.min(window.innerHeight - fab.offsetHeight, event.clientY - startY))}px`;
    fab.style.right = "auto";
    fab.style.bottom = "auto";
  });
}

bindEvents();
renderCalendar();
loadWorkouts().catch((error) => setStatus(`Failed to load workouts: ${error.message}`, true));
loadConfig().catch((error) => setStatus(`Failed to load settings: ${error.message}`, true));
