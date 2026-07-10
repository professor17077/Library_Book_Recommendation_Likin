const store = {
  books: [],
  byId: new Map(),
  searchIndex: new Map(),
  recCache: new Map(),
  favorites: new Set(JSON.parse(localStorage.getItem("favorites") || "[]")),
  likes: new Set(JSON.parse(localStorage.getItem("likes") || "[]")),
  ratings: JSON.parse(localStorage.getItem("ratings") || "{}"),
  profile: JSON.parse(localStorage.getItem("profile") || "null"),
  theme: localStorage.getItem("theme") || "light"
};

const $ = (selector) => document.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const coverPalettes = [
  ["#2f7d6f", "#406fae"], ["#d85f4b", "#d99f26"], ["#5a4fcf", "#2f7d6f"],
  ["#1f2937", "#8e5b38"], ["#406fae", "#d85f4b"], ["#6a994e", "#bc4749"],
  ["#005f73", "#ee9b00"], ["#9b5de5", "#00bbf9"], ["#264653", "#e76f51"]
];

document.addEventListener("DOMContentLoaded", init);

async function init() {
  applyTheme();
  bindGlobalEvents();
  await loadBooks();
  buildIndexes();
  updateStats();
  renderSharedControls();

  const page = document.body.dataset.page || "home";
  if (page === "home") renderHomePage();
  if (page === "search") renderSearchPage();
  if (page === "details") renderDetailsPage();
  if (page === "recommendations") renderRecommendationsPage();
}

async function loadBooks() {
  try {
    const response = await fetch("data/books.json");
    store.books = await response.json();
  } catch (error) {
    showLoadError();
    store.books = [];
  }
}

function buildIndexes() {
  store.byId = new Map(store.books.map((book) => [book.id, book]));
  store.searchIndex = new Map(store.books.map((book) => [
    book.id,
    `${book.title} ${book.author} ${book.genre} ${book.description} ${book.tags.join(" ")}`.toLowerCase()
  ]));
  store.recCache.clear();
}

function bindGlobalEvents() {
  $("#themeToggle")?.addEventListener("click", () => {
    store.theme = store.theme === "dark" ? "light" : "dark";
    localStorage.setItem("theme", store.theme);
    applyTheme();
  });

  $("#loginButton")?.addEventListener("click", () => {
    $("#nameInput").value = store.profile?.name || "";
    $("#emailInput").value = store.profile?.email || "";
    $("#authDialog")?.showModal();
  });

  $("#saveProfile")?.addEventListener("click", (event) => {
    event.preventDefault();
    store.profile = {
      name: $("#nameInput").value.trim() || "Reader",
      email: $("#emailInput").value.trim()
    };
    localStorage.setItem("profile", JSON.stringify(store.profile));
    updateProfileButton();
    $("#authDialog")?.close();
  });
}

function renderSharedControls() {
  updateProfileButton();
  populateSelect($("#genreFilter"), ["All", ...unique(store.books.map((book) => book.genre))]);
  populateSelect($("#authorFilter"), ["All", ...unique(store.books.map((book) => book.author))]);
}

function renderHomePage() {
  renderShelf();
  renderGrid("#featuredBooks", rankByPopularity(store.books).slice(0, 8));
  renderRecommendationRail("#homeRecommendations", recommendBooks({ limit: 5 }));

  $("#heroSearchButton")?.addEventListener("click", () => {
    const query = encodeURIComponent($("#heroSearchInput")?.value.trim() || "");
    window.location.href = `search.html?q=${query}`;
  });
  $("#heroSearchInput")?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") $("#heroSearchButton").click();
  });
}

function renderSearchPage() {
  const params = new URLSearchParams(window.location.search);
  const queryInput = $("#searchInput");
  if (queryInput) queryInput.value = params.get("q") || "";

  const run = () => {
    const books = filterBooks();
    renderGrid("#bookResults", books);
    setText("#resultCount", `${books.length} result${books.length === 1 ? "" : "s"}`);
    renderRecommendationRail("#searchRecommendations", recommendBooks({ seedBooks: books.slice(0, 3), limit: 5 }));
  };

  ["#searchInput", "#genreFilter", "#authorFilter", "#ratingFilter"].forEach((selector) => {
    $(selector)?.addEventListener("input", run);
  });
  $("#searchButton")?.addEventListener("click", run);
  $("#resetFilters")?.addEventListener("click", () => {
    $("#searchInput").value = "";
    $("#genreFilter").value = "All";
    $("#authorFilter").value = "All";
    $("#ratingFilter").value = "0";
    run();
  });
  run();
}

function renderDetailsPage() {
  const id = Number(new URLSearchParams(window.location.search).get("id")) || store.books[0]?.id;
  const book = store.byId.get(id) || store.books[0];
  renderBookDetails(book);
  renderRecommendationRail("#detailsRecommendations", recommendBooks({ selectedBook: book, limit: 6 }));
}

function renderRecommendationsPage() {
  const recommendations = recommendBooks({ limit: 12 });
  renderGrid("#recommendationGrid", recommendations);
  renderPreferenceSummary();
}

function filterBooks() {
  const query = ($("#searchInput")?.value || "").trim().toLowerCase();
  const genre = $("#genreFilter")?.value || "All";
  const author = $("#authorFilter")?.value || "All";
  const minRating = Number($("#ratingFilter")?.value || 0);

  return store.books
    .filter((book) => {
      const searchable = store.searchIndex.get(book.id);
      return (!query || searchable.includes(query))
        && (genre === "All" || book.genre === genre)
        && (author === "All" || book.author === author)
        && book.rating >= minRating;
    })
    .sort((a, b) => scoreSearchMatch(b, query) - scoreSearchMatch(a, query));
}

function scoreSearchMatch(book, query) {
  if (!query) return book.popularity + book.rating * 8;
  let score = book.popularity * 0.4 + book.rating * 10;
  if (book.title.toLowerCase().includes(query)) score += 90;
  if (book.author.toLowerCase().includes(query)) score += 60;
  if (book.genre.toLowerCase().includes(query)) score += 50;
  if (book.tags.some((tag) => tag.toLowerCase().includes(query))) score += 35;
  return score;
}

function recommendBooks({ selectedBook = null, seedBooks = [], limit = 6 } = {}) {
  const context = getPreferenceContext(seedBooks, selectedBook);
  const cacheKey = JSON.stringify({
    selected: selectedBook?.id || 0,
    seeds: seedBooks.map((book) => book.id).join(","),
    favorites: [...store.favorites].join(","),
    likes: [...store.likes].join(","),
    ratings: store.ratings,
    limit
  });
  if (store.recCache.has(cacheKey)) return store.recCache.get(cacheKey);

  const scored = store.books
    .filter((book) => book.id !== selectedBook?.id)
    .map((book) => ({ book, score: scoreRecommendation(book, context, selectedBook) }))
    .sort((a, b) => b.score - a.score || b.book.rating - a.book.rating)
    .slice(0, limit)
    .map((item) => item.book);

  store.recCache.set(cacheKey, scored);
  return scored;
}

function getPreferenceContext(seedBooks = [], selectedBook = null) {
  const genreWeights = {};
  const authorWeights = {};
  const tagWeights = {};
  const add = (book, weight) => {
    if (!book) return;
    genreWeights[book.genre] = (genreWeights[book.genre] || 0) + weight;
    authorWeights[book.author] = (authorWeights[book.author] || 0) + weight;
    book.tags.forEach((tag) => {
      tagWeights[tag] = (tagWeights[tag] || 0) + weight;
    });
  };

  add(selectedBook, 5);
  seedBooks.forEach((book) => add(book, 2.5));
  [...store.favorites].forEach((id) => add(store.byId.get(id), 4));
  [...store.likes].forEach((id) => add(store.byId.get(id), 3));
  Object.entries(store.ratings).forEach(([id, rating]) => add(store.byId.get(Number(id)), Math.max(0, Number(rating) - 2)));

  return { genreWeights, authorWeights, tagWeights };
}

function scoreRecommendation(book, context, selectedBook) {
  let score = book.rating * 18 + book.popularity * 0.9;
  score += (context.genreWeights[book.genre] || 0) * 22;
  score += (context.authorWeights[book.author] || 0) * 12;
  score += book.tags.reduce((sum, tag) => sum + (context.tagWeights[tag] || 0) * 9, 0);
  score += Number(store.ratings[book.id] || 0) * 8;
  if (store.likes.has(book.id)) score += 18;
  if (store.favorites.has(book.id)) score += 24;
  if (selectedBook) score += tagSimilarity(book, selectedBook) * 30;
  return score;
}

function tagSimilarity(a, b) {
  const aTags = new Set([a.genre, ...a.tags]);
  const bTags = new Set([b.genre, ...b.tags]);
  const overlap = [...aTags].filter((tag) => bTags.has(tag)).length;
  return overlap / new Set([...aTags, ...bTags]).size;
}

function renderGrid(selector, books) {
  const container = $(selector);
  if (!container) return;
  container.innerHTML = books.length
    ? books.map(renderBookCard).join("")
    : "<p class='muted'>No books found. Try a broader search or lower rating filter.</p>";
  bindBookButtons(container);
}

function renderBookCard(book) {
  const userRating = store.ratings[book.id];
  return `
    <article class="book-card">
      <img class="book-cover" src="${makeCover(book)}" alt="${escapeHtml(book.title)} cover">
      <div class="book-body">
        <div>
          <h3>${escapeHtml(book.title)}</h3>
          <p class="meta">${escapeHtml(book.author)} - ${escapeHtml(book.genre)}</p>
        </div>
        <div class="tag-row">
          <span class="tag">Star ${book.rating}</span>
          <span class="tag">${book.popularity}% popular</span>
          ${userRating ? `<span class="tag">You: ${userRating}/5</span>` : ""}
        </div>
        <button class="book-button" type="button" data-book-id="${book.id}">View details</button>
      </div>
    </article>
  `;
}

function renderBookDetails(book) {
  const container = $("#bookDetails");
  if (!container || !book) return;
  const isFavorite = store.favorites.has(book.id);
  const isLiked = store.likes.has(book.id);
  const userRating = Number(store.ratings[book.id] || 0);

  container.innerHTML = `
    <div class="details-content">
      <img class="details-cover" src="${makeCover(book)}" alt="${escapeHtml(book.title)} cover">
      <div>
        <p class="eyebrow">${escapeHtml(book.genre)}</p>
        <h1 class="details-title">${escapeHtml(book.title)}</h1>
        <p class="meta">by ${escapeHtml(book.author)} - Star ${book.rating} - ${book.popularity}% popularity</p>
        <p>${escapeHtml(book.description)}</p>
        <div class="tag-row">${book.tags.map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join("")}</div>
        <div class="details-actions">
          <button class="ghost-button" id="favoriteButton" type="button">${isFavorite ? "Saved" : "Save favorite"}</button>
          <button class="ghost-button" id="likeButton" type="button">${isLiked ? "Liked" : "Like"}</button>
        </div>
        <div class="rating-row" aria-label="Rate this book">
          <span class="meta">Your rating</span>
          ${[1, 2, 3, 4, 5].map((value) => `<button class="star-button ${value <= userRating ? "active" : ""}" data-rating="${value}" type="button">*</button>`).join("")}
        </div>
      </div>
    </div>
  `;

  $("#favoriteButton")?.addEventListener("click", () => toggleSet(store.favorites, book.id, "favorites"));
  $("#likeButton")?.addEventListener("click", () => toggleSet(store.likes, book.id, "likes"));
  $$("[data-rating]").forEach((button) => {
    button.addEventListener("click", () => {
      store.ratings[book.id] = Number(button.dataset.rating);
      localStorage.setItem("ratings", JSON.stringify(store.ratings));
      store.recCache.clear();
      renderBookDetails(book);
      renderRecommendationRail("#detailsRecommendations", recommendBooks({ selectedBook: book, limit: 6 }));
    });
  });
}

function renderRecommendationRail(selector, books) {
  const container = $(selector);
  if (!container) return;
  container.innerHTML = books.map((book) => `
    <button class="recommend-item" type="button" data-book-id="${book.id}">
      <img src="${makeCover(book)}" alt="${escapeHtml(book.title)} cover">
      <span>
        <strong>${escapeHtml(book.title)}</strong><br>
        <span class="meta">${escapeHtml(book.genre)} - ${book.rating}/5</span>
      </span>
    </button>
  `).join("");
  bindBookButtons(container);
}

function bindBookButtons(container) {
  $$("[data-book-id]", container).forEach((button) => {
    button.addEventListener("click", () => {
      window.location.href = `details.html?id=${button.dataset.bookId}`;
    });
  });
}

function renderShelf() {
  const shelf = $("#shelf3d");
  if (!shelf) return;
  shelf.innerHTML = store.books.slice(0, 14).map((book, index) => {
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

function renderPreferenceSummary() {
  const summary = $("#preferenceSummary");
  if (!summary) return;
  const rated = Object.values(store.ratings).filter(Boolean).length;
  summary.innerHTML = `
    <span><strong>${store.favorites.size}</strong> favorites</span>
    <span><strong>${store.likes.size}</strong> liked</span>
    <span><strong>${rated}</strong> rated</span>
  `;
}

function toggleSet(set, id, key) {
  if (set.has(id)) set.delete(id);
  else set.add(id);
  localStorage.setItem(key, JSON.stringify([...set]));
  store.recCache.clear();
  updateStats();
  renderDetailsPage();
}

function updateStats() {
  setText("#bookCount", store.books.length);
  setText("#genreCount", unique(store.books.map((book) => book.genre)).length);
  setText("#favoriteCount", store.favorites.size);
}

function updateProfileButton() {
  setText("#loginButton", store.profile?.name ? `Hi, ${store.profile.name.split(" ")[0]}` : "Login");
}

function populateSelect(select, values) {
  if (!select) return;
  const current = select.value || "All";
  select.innerHTML = values.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join("");
  select.value = values.includes(current) ? current : "All";
}

function applyTheme() {
  document.body.classList.toggle("dark", store.theme === "dark");
}

function rankByPopularity(books) {
  return [...books].sort((a, b) => b.popularity - a.popularity || b.rating - a.rating);
}

function makeCover(book) {
  const palette = coverPalettes[book.id % coverPalettes.length];
  const titleLines = splitTitle(book.title, 15).slice(0, 3);
  const titleSvg = titleLines
    .map((line, index) => `<text x="186" y="${150 + index * 42}" fill="white" font-family="Arial, sans-serif" font-size="32" font-weight="800">${escapeHtml(line)}</text>`)
    .join("");
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="480" height="640" viewBox="0 0 480 640">
      <defs><linearGradient id="g" x1="0" x2="1" y1="0" y2="1"><stop stop-color="${palette[0]}" offset="0"/><stop stop-color="${palette[1]}" offset="1"/></linearGradient></defs>
      <rect width="480" height="640" fill="url(#g)"/>
      <rect x="42" y="48" width="396" height="544" rx="18" fill="rgba(255,255,255,.12)" stroke="rgba(255,255,255,.28)" stroke-width="2"/>
      <rect x="74" y="94" width="78" height="410" rx="8" fill="rgba(255,255,255,.22)"/>
      ${titleSvg}
      <text x="186" y="292" fill="rgba(255,255,255,.82)" font-family="Arial, sans-serif" font-size="20">${escapeHtml(book.author)}</text>
      <text x="186" y="502" fill="rgba(255,255,255,.88)" font-family="Arial, sans-serif" font-size="22" font-weight="700">${escapeHtml(book.genre)}</text>
      <text x="74" y="558" fill="rgba(255,255,255,.82)" font-family="Arial, sans-serif" font-size="24">${book.rating}/5</text>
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

function setText(selector, value) {
  const el = $(selector);
  if (el) el.textContent = value;
}

function showLoadError() {
  document.body.insertAdjacentHTML("afterbegin", "<p class='load-error'>Could not load book data. Please run the app with a local server.</p>");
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
