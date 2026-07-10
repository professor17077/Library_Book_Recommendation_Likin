const state = {
  books: [],
  filtered: [],
  selectedBookId: null,
  favorites: new Set(JSON.parse(localStorage.getItem("favorites") || "[]")),
  likes: new Set(JSON.parse(localStorage.getItem("likes") || "[]")),
  ratings: JSON.parse(localStorage.getItem("ratings") || "{}"),
  profile: JSON.parse(localStorage.getItem("profile") || "null"),
  theme: localStorage.getItem("theme") || "light"
};

const els = {
  searchInput: document.querySelector("#searchInput"),
  searchButton: document.querySelector("#searchButton"),
  genreFilter: document.querySelector("#genreFilter"),
  authorFilter: document.querySelector("#authorFilter"),
  ratingFilter: document.querySelector("#ratingFilter"),
  resetFilters: document.querySelector("#resetFilters"),
  featuredBooks: document.querySelector("#featuredBooks"),
  bookResults: document.querySelector("#bookResults"),
  resultCount: document.querySelector("#resultCount"),
  bookDetails: document.querySelector("#bookDetails"),
  recommendationList: document.querySelector("#recommendationList"),
  shelf3d: document.querySelector("#shelf3d"),
  bookCount: document.querySelector("#bookCount"),
  genreCount: document.querySelector("#genreCount"),
  favoriteCount: document.querySelector("#favoriteCount"),
  themeToggle: document.querySelector("#themeToggle"),
  loginButton: document.querySelector("#loginButton"),
  authDialog: document.querySelector("#authDialog"),
  nameInput: document.querySelector("#nameInput"),
  emailInput: document.querySelector("#emailInput"),
  saveProfile: document.querySelector("#saveProfile")
};

const coverPalettes = [
  ["#2f7d6f", "#406fae"], ["#d85f4b", "#d99f26"], ["#5a4fcf", "#2f7d6f"],
  ["#1f2937", "#8e5b38"], ["#406fae", "#d85f4b"], ["#6a994e", "#bc4749"],
  ["#005f73", "#ee9b00"], ["#9b5de5", "#00bbf9"], ["#264653", "#e76f51"]
];

async function init() {
  applyTheme();
  await loadBooks();
  populateFilters();
  renderShelf();
  applyFilters();
  renderFeatured();
  renderDetails(state.books[0]);
  updateProfileButton();
  bindEvents();
}

async function loadBooks() {
  try {
    const response = await fetch("data/books.json");
    state.books = await response.json();
  } catch (error) {
    document.body.insertAdjacentHTML("afterbegin", "<p class='load-error'>Could not load book data. Please run with a local server.</p>");
    state.books = [];
  }
}

function bindEvents() {
  [els.searchInput, els.genreFilter, els.authorFilter, els.ratingFilter].forEach((el) => {
    el.addEventListener("input", applyFilters);
  });
  els.searchButton.addEventListener("click", () => {
    applyFilters();
    document.querySelector("#results").scrollIntoView({ behavior: "smooth" });
  });
  els.resetFilters.addEventListener("click", () => {
    els.searchInput.value = "";
    els.genreFilter.value = "All";
    els.authorFilter.value = "All";
    els.ratingFilter.value = "0";
    applyFilters();
  });
  els.themeToggle.addEventListener("click", toggleTheme);
  els.loginButton.addEventListener("click", openAuth);
  els.saveProfile.addEventListener("click", saveProfile);
}

function populateFilters() {
  fillSelect(els.genreFilter, ["All", ...unique(state.books.map((book) => book.genre))]);
  fillSelect(els.authorFilter, ["All", ...unique(state.books.map((book) => book.author))]);
}

function fillSelect(select, values) {
  select.innerHTML = values.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join("");
}

function applyFilters() {
  const query = els.searchInput.value.trim().toLowerCase();
  const genre = els.genreFilter.value;
  const author = els.authorFilter.value;
  const minRating = Number(els.ratingFilter.value);

  state.filtered = state.books.filter((book) => {
    const searchable = `${book.title} ${book.author} ${book.genre} ${book.tags.join(" ")}`.toLowerCase();
    return (!query || searchable.includes(query))
      && (genre === "All" || book.genre === genre)
      && (author === "All" || book.author === author)
      && book.rating >= minRating;
  });

  renderResults();
  renderRecommendations();
  updateStats();
}

function renderFeatured() {
  const featured = [...state.books].sort((a, b) => b.popularity - a.popularity).slice(0, 4);
  els.featuredBooks.innerHTML = featured.map(renderBookCard).join("");
  bindBookButtons(els.featuredBooks);
}

function renderResults() {
  els.resultCount.textContent = `${state.filtered.length} result${state.filtered.length === 1 ? "" : "s"}`;
  els.bookResults.innerHTML = state.filtered.length
    ? state.filtered.map(renderBookCard).join("")
    : "<p class='muted'>No books match your search. Try a broader genre or lower rating.</p>";
  bindBookButtons(els.bookResults);
}

function renderBookCard(book) {
  const userRating = state.ratings[book.id];
  return `
    <article class="book-card">
      <img class="book-cover" src="${makeCover(book)}" alt="${escapeHtml(book.title)} cover">
      <div class="book-body">
        <div>
          <h3>${escapeHtml(book.title)}</h3>
          <p class="meta">${escapeHtml(book.author)} · ${escapeHtml(book.genre)}</p>
        </div>
        <div class="tag-row">
          <span class="tag">★ ${book.rating}</span>
          <span class="tag">${book.popularity}% popular</span>
          ${userRating ? `<span class="tag">You: ${userRating}★</span>` : ""}
        </div>
        <button class="book-button" type="button" data-book-id="${book.id}">View details</button>
      </div>
    </article>
  `;
}

function bindBookButtons(container) {
  container.querySelectorAll("[data-book-id]").forEach((button) => {
    button.addEventListener("click", () => {
      const book = state.books.find((item) => item.id === Number(button.dataset.bookId));
      renderDetails(book);
      document.querySelector("#details").scrollIntoView({ behavior: "smooth" });
    });
  });
}

function renderDetails(book) {
  if (!book) return;
  state.selectedBookId = book.id;
  const isFavorite = state.favorites.has(book.id);
  const isLiked = state.likes.has(book.id);
  const userRating = Number(state.ratings[book.id] || 0);

  els.bookDetails.innerHTML = `
    <div class="details-content">
      <img class="details-cover" src="${makeCover(book)}" alt="${escapeHtml(book.title)} cover">
      <div>
        <p class="eyebrow">${escapeHtml(book.genre)}</p>
        <h2>${escapeHtml(book.title)}</h2>
        <p class="meta">by ${escapeHtml(book.author)} · ★ ${book.rating} · ${book.popularity}% popularity</p>
        <p>${escapeHtml(book.description)}</p>
        <div class="tag-row">${book.tags.map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join("")}</div>
        <div class="details-actions">
          <button class="ghost-button" id="favoriteButton" type="button">${isFavorite ? "Saved" : "Save favorite"}</button>
          <button class="ghost-button" id="likeButton" type="button">${isLiked ? "Liked" : "Like"}</button>
        </div>
        <div class="rating-row" aria-label="Rate this book">
          <span class="meta">Your rating</span>
          ${[1, 2, 3, 4, 5].map((value) => `<button class="star-button ${value <= userRating ? "active" : ""}" data-rating="${value}" type="button">★</button>`).join("")}
        </div>
      </div>
    </div>
  `;

  document.querySelector("#favoriteButton").addEventListener("click", () => toggleSet(state.favorites, book.id, "favorites"));
  document.querySelector("#likeButton").addEventListener("click", () => toggleSet(state.likes, book.id, "likes"));
  document.querySelectorAll("[data-rating]").forEach((button) => {
    button.addEventListener("click", () => {
      state.ratings[book.id] = Number(button.dataset.rating);
      localStorage.setItem("ratings", JSON.stringify(state.ratings));
      renderDetails(book);
      applyFilters();
    });
  });

  renderRecommendations();
  updateStats();
}

function renderRecommendations() {
  const selected = state.books.find((book) => book.id === state.selectedBookId);
  const searchGenre = els.genreFilter.value !== "All" ? els.genreFilter.value : selected?.genre;
  const likedGenres = [...state.likes, ...state.favorites]
    .map((id) => state.books.find((book) => book.id === id)?.genre)
    .filter(Boolean);

  const recommendations = state.books
    .filter((book) => book.id !== state.selectedBookId)
    .map((book) => {
      let score = book.popularity + book.rating * 10;
      if (book.genre === searchGenre) score += 35;
      if (likedGenres.includes(book.genre)) score += 24;
      if (Number(state.ratings[book.id] || 0) >= 4) score += 18;
      return { book, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map(({ book }) => book);

  els.recommendationList.innerHTML = recommendations.map((book) => `
    <button class="recommend-item" type="button" data-book-id="${book.id}">
      <img src="${makeCover(book)}" alt="${escapeHtml(book.title)} cover">
      <span>
        <strong>${escapeHtml(book.title)}</strong><br>
        <span class="meta">${escapeHtml(book.genre)} · ★ ${book.rating}</span>
      </span>
    </button>
  `).join("");
  bindBookButtons(els.recommendationList);
}

function renderShelf() {
  const books = state.books.slice(0, 14);
  els.shelf3d.innerHTML = books.map((book, index) => {
    const palette = coverPalettes[index % coverPalettes.length];
    const row = index < 7 ? 25 : 62;
    const column = (index % 7) * 12 + 5;
    return `
      <div class="floating-book" style="--x:${column}%; --y:${row}%; --z:${(index % 4) * 18}px; --r:${-8 + (index % 5) * 4}deg; --delay:${index * -0.24}s; --cover-a:${palette[0]}; --cover-b:${palette[1]};">
        <span>${escapeHtml(book.title.split(" ").slice(0, 2).join(" "))}</span>
      </div>
    `;
  }).join("");
}

function toggleSet(set, id, key) {
  if (set.has(id)) set.delete(id);
  else set.add(id);
  localStorage.setItem(key, JSON.stringify([...set]));
  const book = state.books.find((item) => item.id === id);
  renderDetails(book);
  applyFilters();
}

function updateStats() {
  els.bookCount.textContent = state.books.length;
  els.genreCount.textContent = unique(state.books.map((book) => book.genre)).length;
  els.favoriteCount.textContent = state.favorites.size;
}

function toggleTheme() {
  state.theme = state.theme === "dark" ? "light" : "dark";
  localStorage.setItem("theme", state.theme);
  applyTheme();
}

function applyTheme() {
  document.body.classList.toggle("dark", state.theme === "dark");
}

function openAuth() {
  els.nameInput.value = state.profile?.name || "";
  els.emailInput.value = state.profile?.email || "";
  els.authDialog.showModal();
}

function saveProfile(event) {
  event.preventDefault();
  state.profile = {
    name: els.nameInput.value.trim() || "Reader",
    email: els.emailInput.value.trim()
  };
  localStorage.setItem("profile", JSON.stringify(state.profile));
  updateProfileButton();
  els.authDialog.close();
}

function updateProfileButton() {
  els.loginButton.textContent = state.profile?.name ? `Hi, ${state.profile.name.split(" ")[0]}` : "Login";
}

function makeCover(book) {
  const palette = coverPalettes[book.id % coverPalettes.length];
  const titleLines = splitTitle(book.title, 15).slice(0, 3);
  const author = escapeHtml(book.author);
  const genre = escapeHtml(book.genre);
  const titleSvg = titleLines
    .map((line, index) => `<text x="186" y="${150 + index * 42}" fill="white" font-family="Arial, sans-serif" font-size="32" font-weight="800">${escapeHtml(line)}</text>`)
    .join("");
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="480" height="640" viewBox="0 0 480 640">
      <defs>
        <linearGradient id="g" x1="0" x2="1" y1="0" y2="1">
          <stop stop-color="${palette[0]}" offset="0"/>
          <stop stop-color="${palette[1]}" offset="1"/>
        </linearGradient>
      </defs>
      <rect width="480" height="640" fill="url(#g)"/>
      <rect x="42" y="48" width="396" height="544" rx="18" fill="rgba(255,255,255,.12)" stroke="rgba(255,255,255,.28)" stroke-width="2"/>
      <rect x="74" y="94" width="78" height="410" rx="8" fill="rgba(255,255,255,.22)"/>
      ${titleSvg}
      <text x="186" y="292" fill="rgba(255,255,255,.82)" font-family="Arial, sans-serif" font-size="20">${author}</text>
      <text x="186" y="502" fill="rgba(255,255,255,.88)" font-family="Arial, sans-serif" font-size="22" font-weight="700">${genre}</text>
      <text x="74" y="558" fill="rgba(255,255,255,.82)" font-family="Arial, sans-serif" font-size="24">★ ${book.rating}</text>
    </svg>
  `;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

function splitTitle(title, maxLength) {
  const lines = [];
  let line = "";
  title.split(" ").forEach((word) => {
    const next = line ? `${line} ${word}` : word;
    if (next.length > maxLength && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  });
  if (line) lines.push(line);
  return lines;
}

function unique(values) {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b));
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

init();
